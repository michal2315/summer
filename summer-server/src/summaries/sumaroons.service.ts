import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '../auth/identity-provider';
import { ApiSumaroon } from '../common/api-types';
import { htmlToText, sanitizeQuill } from '../common/html';
import { parse } from '../common/validation';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SumaroonsRepository, SumaroonValues } from './sumaroons.repository';
import { SummariesRepository, SummaryRow } from './summaries.repository';
import { SummariesService } from './summaries.service';
import { toApiSumaroon } from './summary.mapper';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const bodySchema = z.object({
  /** yyyy-MM-dd, inside the running summary's range */
  date: z.string().regex(DAY_RE, 'date must be yyyy-MM-dd'),
  link: z
    .string()
    .trim()
    .max(2000)
    .refine((v) => v === '' || /^https?:\/\//i.test(v), 'link must start with http:// or https://')
    .default(''),
  /** Quill HTML */
  content: z.string().default(''),
});

const listSchema = z.object({
  /** words that must all appear in the content or the link */
  text: z.string().max(500).optional(),
  order: z.enum(['asc', 'desc']).default('asc'),
});

/**
 * A running summary's sumaroons. They have no access rules of their own: whoever can see the running summary sees all
 * of them (else 404), and only its editors add, edit or delete them (else 403).
 */
@Injectable()
export class SumaroonsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly repo: SumaroonsRepository,
    private readonly summariesRepo: SummariesRepository,
    private readonly summaries: SummariesService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(me: CurrentUser, runningId: string, query: unknown): Promise<ApiSumaroon[]> {
    const q = parse(listSchema, query);
    await this.runningVisible(me, runningId);
    return (await this.repo.list(runningId, q)).map(toApiSumaroon);
  }

  async create(me: CurrentUser, runningId: string, body: unknown): Promise<ApiSumaroon> {
    const input = parse(bodySchema, body);
    const id = await this.database.transaction(async () => {
      const running = await this.lockEditableRunning(me, runningId);
      const id = await this.repo.insert(runningId, me.id, this.values(input, running));
      if (!running.isDraft) await this.notifyAdded(me, running, htmlToText(sanitizeQuill(input.content)));
      return id;
    });
    return toApiSumaroon((await this.repo.find(runningId, id))!);
  }

  async update(me: CurrentUser, runningId: string, id: string, body: unknown): Promise<ApiSumaroon> {
    const input = parse(bodySchema, body);
    await this.database.transaction(async () => {
      const running = await this.lockEditableRunning(me, runningId);
      if (!(await this.repo.update(runningId, id, this.values(input, running)))) throw new NotFoundException();
    });
    return toApiSumaroon((await this.repo.find(runningId, id))!);
  }

  async delete(me: CurrentUser, runningId: string, id: string): Promise<void> {
    await this.database.transaction(async () => {
      await this.lockEditableRunning(me, runningId);
      if (!(await this.repo.delete(runningId, id))) throw new NotFoundException();
    });
  }

  // ---------------------------------------------------------------- helpers

  /** Visible running summary, else 404 (a regular summary has no sumaroons). */
  private async runningVisible(me: CurrentUser, runningId: string): Promise<void> {
    await this.summaries.assertVisible(me, runningId);
    if ((await this.summariesRepo.findById(runningId))?.kind !== 'running') throw new NotFoundException();
  }

  /** Locks the running summary (serializing with edits of its range) and checks the caller is one of its editors. */
  private async lockEditableRunning(me: CurrentUser, runningId: string): Promise<SummaryRow> {
    const running = await this.summariesRepo.lockForUpdate(runningId);
    if (!running) throw new NotFoundException();
    await this.summaries.assertEditable(me, runningId);
    if (running.kind !== 'running') throw new NotFoundException();
    return running;
  }

  private values(input: z.output<typeof bodySchema>, running: SummaryRow): SumaroonValues {
    if (input.date < running.rangeStart! || input.date > running.rangeEnd!) throw new BadRequestException("a sumaroon's date must be inside its running summary's range");
    const contentHtml = sanitizeQuill(input.content);
    const contentText = htmlToText(contentHtml);
    if (!contentText.trim() && !/<img\b/i.test(contentHtml)) throw new BadRequestException('a sumaroon needs content');
    return { date: input.date, link: input.link, contentHtml, contentText };
  }

  /** The author's followers, and alerts the running summary now matches (its sumaroons count as its content). */
  private async notifyAdded(me: CurrentUser, running: SummaryRow, content: string): Promise<void> {
    const labels = (await this.summariesRepo.labelNames([running.id])).get(running.id) ?? [];
    await this.notifications.onSumaroonAdded(
      { id: running.id, title: running.title, text: { title: running.title, content, labels }, matchesSearch: this.summaries.matcher(running.id) },
      me,
    );
  }
}
