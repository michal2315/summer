import { Injectable } from '@nestjs/common';
import { SQL, and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { textLike } from '../common/sql';
import { DatabaseService } from '../database/database.service';
import { sumaroons } from '../database/schema';

export type SumaroonRow = typeof sumaroons.$inferSelect;
export type SumaroonValues = Pick<typeof sumaroons.$inferInsert, 'link' | 'date' | 'contentHtml' | 'contentText'>;

const refColumns = { id: true, username: true, fullName: true, department: true, isSystem: true } as const;

/** Sumaroons carry no access rules of their own: callers check the running summary first (sumaroons.service.ts). */
@Injectable()
export class SumaroonsRepository {
  constructor(private readonly database: DatabaseService) {}

  private get db() {
    return this.database.db;
  }

  /** The running summary's sumaroons by date (then creation), with their authors; `text` keeps those whose content or link has it. */
  list(runningSummaryId: string, opts: { text?: string; order?: 'asc' | 'desc' } = {}) {
    const dir = opts.order === 'desc' ? desc : asc;
    const words = (opts.text ?? '').trim().split(/\s+/).filter(Boolean);
    const where: SQL[] = [eq(sumaroons.runningSummaryId, runningSummaryId), ...words.map((w) => or(textLike(sumaroons.contentText, w), textLike(sumaroons.link, w))!)];
    return this.db.query.sumaroons.findMany({
      where: and(...where),
      columns: { contentText: false },
      with: { author: { columns: refColumns } },
      orderBy: [dir(sumaroons.date), dir(sumaroons.createdAt), dir(sumaroons.id)],
    });
  }

  /** Every sumaroon of these running summaries (exports), by date. */
  async forRunning(runningSummaryIds: string[]): Promise<Map<string, FullSumaroon[]>> {
    const result = new Map<string, FullSumaroon[]>();
    if (!runningSummaryIds.length) return result;
    const rows = await this.db.query.sumaroons.findMany({
      where: inArray(sumaroons.runningSummaryId, runningSummaryIds),
      columns: { contentText: false },
      with: { author: { columns: refColumns } },
      orderBy: [asc(sumaroons.date), asc(sumaroons.createdAt), asc(sumaroons.id)],
    });
    for (const r of rows) result.set(r.runningSummaryId, [...(result.get(r.runningSummaryId) ?? []), r]);
    return result;
  }

  find(runningSummaryId: string, id: string) {
    return this.db.query.sumaroons.findFirst({
      where: and(eq(sumaroons.runningSummaryId, runningSummaryId), eq(sumaroons.id, id)),
      columns: { contentText: false },
      with: { author: { columns: refColumns } },
    });
  }

  /** running summary id → how many sumaroons it has. */
  async counts(runningSummaryIds: string[]): Promise<Map<string, number>> {
    if (!runningSummaryIds.length) return new Map();
    const rows = await this.db
      .select({ id: sumaroons.runningSummaryId, n: sql<number>`count(*)::int` })
      .from(sumaroons)
      .where(inArray(sumaroons.runningSummaryId, runningSummaryIds))
      .groupBy(sumaroons.runningSummaryId);
    return new Map(rows.map((r) => [r.id, r.n]));
  }

  /** running summary id → its first `n` sumaroons by date (card preview). */
  async previews(runningSummaryIds: string[], n: number): Promise<Map<string, SumaroonPreview[]>> {
    const result = new Map<string, SumaroonPreview[]>();
    if (!runningSummaryIds.length) return result;
    const rows = await this.database.db.execute<{ id: string; running_summary_id: string; date: string; text: string }>(
      sql`select id, running_summary_id, date::text as date, left(content_text, 300) as text from (
            select m.*, row_number() over (partition by m.running_summary_id order by m.date, m.created_at, m.id) as pos
            from ${sumaroons} m where m.running_summary_id in (${sql.join(
              runningSummaryIds.map((id) => sql`${id}::uuid`),
              sql`, `,
            )})) x
          where pos <= ${n} order by running_summary_id, pos`,
    );
    for (const r of rows.rows) result.set(r.running_summary_id, [...(result.get(r.running_summary_id) ?? []), { id: r.id, date: r.date, text: r.text }]);
    return result;
  }

  /** How many of the running summary's sumaroons are dated outside [from, to] (yyyy-MM-dd). */
  async countOutside(runningSummaryId: string, from: string, to: string): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(sumaroons)
      .where(and(eq(sumaroons.runningSummaryId, runningSummaryId), sql`(${sumaroons.date} < ${from} or ${sumaroons.date} > ${to})`));
    return row.n;
  }

  // ---------------------------------------------------------------- writes (call inside DatabaseService.transaction)

  async insert(runningSummaryId: string, createdBy: string, values: SumaroonValues): Promise<string> {
    const [row] = await this.db
      .insert(sumaroons)
      .values({ ...values, runningSummaryId, createdBy })
      .returning({ id: sumaroons.id });
    return row.id;
  }

  async update(runningSummaryId: string, id: string, values: SumaroonValues): Promise<boolean> {
    const rows = await this.db
      .update(sumaroons)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(sumaroons.runningSummaryId, runningSummaryId), eq(sumaroons.id, id)))
      .returning({ id: sumaroons.id });
    return rows.length > 0;
  }

  async delete(runningSummaryId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(sumaroons)
      .where(and(eq(sumaroons.runningSummaryId, runningSummaryId), eq(sumaroons.id, id)))
      .returning({ id: sumaroons.id });
    return rows.length > 0;
  }
}

export type FullSumaroon = Awaited<ReturnType<SumaroonsRepository['list']>>[number];
export interface SumaroonPreview {
  id: string;
  date: string;
  text: string;
}
