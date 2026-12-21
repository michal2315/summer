import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import { CurrentUser } from '../auth/identity-provider';
import { ApiSumaroon, ApiSummary } from '../common/api-types';
import { escapeHtml, htmlToText } from '../common/html';
import { zonedDate } from '../common/time';
import { parse, unique, zId } from '../common/validation';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { SummariesRepository } from './summaries.repository';
import { SummariesService } from './summaries.service';
import { summarySearchSchema } from './summary-search';

const templateBody = z.object({ fieldNames: z.array(z.string().max(200)).max(200).default([]) });

export const exportBody = z.object({
  summariesId: z.array(zId).max(10_000).default([]),
  all: z.boolean().default(false),
  search: summarySearchSchema.optional(),
});
type ExportRequest = z.infer<typeof exportBody>;

/** headersMap: Excel column header → target key (title/content/labels/eventDate/notes/department or a field id). */
const importFields = z.object({
  type: zId,
  /** every imported summary goes into this folder (the importer must manage it) */
  folder: z.preprocess((v) => v || null, zId.nullable()).default(null),
  permissions: z.array(zId).default([]),
  headersMap: z.record(z.string(), z.string()),
});

const EXPORT_CHUNK = 200;
/** A Pouch export fills an editable preview in the browser, so it takes fewer summaries than Excel. */
const POUCH_MAX = 500;
const BASE_KEYS = new Set(['title', 'content', 'labels', 'eventDate', 'notes', 'department']);

@Injectable()
export class ExcelService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly summaries: SummariesService,
    private readonly repo: SummariesRepository,
  ) {}

  template(body: unknown): Buffer {
    const { fieldNames } = parse(templateBody, body);
    return this.workbook([fieldNames]);
  }

  async export(me: CurrentUser, body: unknown): Promise<Buffer> {
    return this.workbook(await this.rows(me, parse(exportBody, body)));
  }

  /** The requested summaries the caller may see, in order, at most `cap` (default: the export maximum). */
  async exportIds(me: CurrentUser, req: ExportRequest, cap = this.config.excel.exportMax): Promise<string[]> {
    if (req.all) return this.summaries.searchAllIds(me, req.search ?? parse(summarySearchSchema, {}), cap);
    const wanted = unique(req.summariesId).slice(0, cap);
    const visible = await this.repo.visibleIds(me, wanted);
    return wanted.filter((id) => visible.has(id));
  }

  /**
   * The requested summaries themselves, for the Pouch export (the client fills a format with them). At most
   * POUCH_MAX; `capped` says there were more.
   */
  async exportSummaries(me: CurrentUser, body: unknown): Promise<{ summaries: ApiSummary[]; capped: boolean }> {
    const ids = await this.exportIds(me, parse(exportBody, body), POUCH_MAX + 1);
    const summaries: ApiSummary[] = [];
    const wanted = ids.slice(0, POUCH_MAX);
    for (let i = 0; i < wanted.length; i += EXPORT_CHUNK) summaries.push(...(await this.summaries.hydrate(me, wanted.slice(i, i + EXPORT_CHUNK), { withSumaroons: true })));
    const order = new Map(wanted.map((id, i) => [id, i]));
    summaries.sort((x, y) => (order.get(x._id) ?? 0) - (order.get(y._id) ?? 0));
    return { summaries, capped: ids.length > POUCH_MAX };
  }

  /**
   * Header row + one row per requested visible summary (shared with the Word export). A running summary is exported
   * whole: a row of its own, then a row per sumaroon.
   */
  async rows(me: CurrentUser, req: ExportRequest): Promise<string[][]> {
    const ids = await this.exportIds(me, req);

    const rows: string[][] = [['כותרת', 'מחבר', 'סוג', 'תאריך האירוע', 'תגיות', 'תוכן']];
    for (let i = 0; i < ids.length; i += EXPORT_CHUNK) {
      for (const s of await this.summaries.hydrate(me, ids.slice(i, i + EXPORT_CHUNK), { withSumaroons: true })) {
        rows.push(this.exportRow(s));
        for (const m of s.sumaroons ?? []) rows.push(this.sumaroonRow(s, m));
      }
    }
    return rows;
  }

  async import(me: CurrentUser, file: { buffer: Buffer } | undefined, fields: Record<string, unknown>): Promise<{ created: number }> {
    if (!file) throw new BadRequestException('file is required');
    let headersMap: unknown;
    try {
      headersMap = JSON.parse(String(fields.headersMap ?? '{}'));
    } catch {
      throw new BadRequestException('headersMap must be JSON');
    }
    const req = parse(importFields, { ...fields, permissions: asList(fields.permissions), headersMap });

    let sheetRows: Record<string, unknown>[];
    try {
      const book = XLSX.read(file.buffer, { type: 'buffer', cellDates: true });
      const sheet = book.Sheets[book.SheetNames[0]];
      sheetRows = sheet ? XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '', raw: false, dateNF: 'yyyy-mm-dd' }) : [];
    } catch {
      throw new BadRequestException('could not read the spreadsheet');
    }
    if (sheetRows.length > this.config.excel.importMaxRows) throw new BadRequestException(`at most ${this.config.excel.importMaxRows} rows per import`);

    const payloads = sheetRows.flatMap((row) => {
      const v: Record<string, string> = {};
      for (const [header, key] of Object.entries(req.headersMap)) v[key] = String(row[header] ?? '').trim();
      if (!v.title) return [];
      return [
        {
          title: v.title,
          contentHtml: v.content ? `<p>${escapeHtml(v.content)}</p>` : '',
          notesHtml: v.notes ? `<p>${escapeHtml(v.notes)}</p>` : '',
          contentType: req.type,
          eventDate: this.toDay(v.eventDate),
          department: v.department || me.department,
          labels: (v.labels ?? '').split(/[,،]/).map((l) => l.trim()).filter(Boolean),
          folderIds: req.folder ? [req.folder] : [],
          permissions: req.permissions,
          taggedUsers: [],
          summaryFields: Object.entries(v)
            .filter(([k, value]) => value && !BASE_KEYS.has(k))
            .map(([field, value]) => ({ field, value })),
          files: [],
          isDraft: false,
        },
      ];
    });
    return { created: await this.summaries.importMany(me, payloads) };
  }

  private exportRow(s: ApiSummary): string[] {
    const date = s.eventDate ? zonedDate(new Date(s.eventDate), this.config.timezone) : null;
    return [
      s.title,
      s.user.fullName,
      s.contentType.displayName,
      date ? `${String(date[2]).padStart(2, '0')}/${String(date[1]).padStart(2, '0')}/${date[0]}` : '',
      s.labels.map((l) => l.name).join(', '),
      htmlToText(s.content),
    ];
  }

  private sumaroonRow(running: ApiSummary, m: ApiSumaroon): string[] {
    const [y, mo, d] = m.date.split('-');
    const text = htmlToText(m.content);
    return [`תמציתונית · ${running.title}`, m.user.fullName, running.contentType.displayName, `${d}/${mo}/${y}`, '', m.link ? `${text}
${m.link}` : text];
  }

  /** Spreadsheet date cell (formatted yyyy-mm-dd, or free text) → yyyy-MM-dd, or undefined. */
  private toDay(value: string | undefined): string | undefined {
    if (!value) return undefined;
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return undefined;
    const [y, m, day] = zonedDate(d, this.config.timezone);
    return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  private workbook(rows: unknown[][]): Buffer {
    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    sheet['!views'] = [{ RTL: true }];
    XLSX.utils.book_append_sheet(book, sheet, 'Summer');
    return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }
}

const asList = (v: unknown): string[] => (v === undefined ? [] : Array.isArray(v) ? v.map(String) : [String(v)]);
