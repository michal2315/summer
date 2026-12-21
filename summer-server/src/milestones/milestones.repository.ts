import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { DatabaseService } from '../database/database.service';

/** The client's summary palette (summer-client shared/models/colors.ts) — "every color" means every one of these. */
const SUMMARY_COLORS = ['#fe9eae', '#ff0000', '#ffa500', '#008000', '#00b2b2', '#0000c9', '#800080', '#808080'];

/** Milestone id (shared with the client's milestones.ts) → whether the author has earned it. */
export type MilestoneFlags = Record<string, boolean>;

/**
 * Profile milestones, judged over the author's published, non-deleted summaries (drafts and deleted ones never count),
 * regardless of who is looking — only yes/no flags leave the server, never the summaries behind them. Times are local
 * (APP_TIMEZONE); a summary's time is when it was created.
 */
@Injectable()
export class MilestonesRepository {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  async flags(authorId: string): Promise<MilestoneFlags> {
    const colors = sql.join(
      SUMMARY_COLORS.map((c) => sql`${c}`),
      sql`, `,
    );
    const [row] = await this.database.db
      .execute<MilestoneFlags>(
        sql`
      with mine as (
        select s.id, s.kind, s.color, s.content_type_id,
               s.created_at at time zone ${this.config.timezone} as created
        from summaries s
        where s.created_by = ${authorId} and not s.is_draft and s.deleted_at is null
      ),
      per_day as (select created::date as d, count(*) as n from mine group by 1),
      -- consecutive days share d - row_number()
      day_runs as (select count(*) as len from (select d, d - (row_number() over (order by d))::int as grp from per_day) x group by grp),
      -- Sunday–Saturday weeks (date_trunc's weeks start on Monday, so shift by a day), counted per calendar year
      year_weeks as (select count(distinct date_trunc('week', d + 1)) as n from per_day group by extract(year from d)),
      -- months numbered in a row (year * 12 + month); consecutive months share m - row_number()
      months as (select distinct (extract(year from created) * 12 + extract(month from created))::int as m from mine),
      month_runs as (select count(*) as len from (select m, m - (row_number() over (order by m))::int as grp from months) x group by grp),
      sumaroon_counts as (
        select m.id, (select count(*) from sumaroons c where c.running_summary_id = m.id) as n
        from mine m where m.kind = 'running'
      )
      select
        (select count(*) from mine) >= 500 as "m2-five-hundred",
        coalesce((select max(len) from day_runs), 0) >= 30 as "m2-month-streak",
        coalesce((select max(n) from year_weeks), 0) >= 40 as "m2-forty-weeks",
        coalesce((select max(n) from per_day), 0) >= 15 as "m2-busy-day",
        coalesce((select max(len) from month_runs), 0) >= 12 as "m2-year-streak",
        (select count(*) from mine where extract(hour from created) = 0) >= 5 as "m2-night-shift",

        exists (select 1 from content_types)
          and not exists (select 1 from content_types ct where (select count(*) from mine where content_type_id = ct.id) < 10) as "m2-every-type",
        (select count(distinct lower(color)) from mine where lower(color) in (${colors})) = ${SUMMARY_COLORS.length} as "m2-every-color",
        (select count(*) from mine m where exists (select 1 from summary_files f where f.summary_id = m.id)) >= 20 as "m2-attached",
        exists (select 1 from sumaroon_counts where n >= 100) as "m2-hundred-run",
        (select count(*) from sumaroon_counts where n >= 20) >= 10 as "m2-ten-runs",

        exists (select 1 from mine m where (select count(distinct f.user_id) from user_fav_summaries f where f.summary_id = m.id) >= 50) as "m2-crowd-favorite",
        (select count(*) from user_follows f where f.followed_id = ${authorId}) >= 25 as "m2-followers",
        exists (
          select 1 from mine m
          where (select count(*) from comments c where c.summary_id = m.id) >= 30
            and (select count(distinct c.created_by) from comments c where c.summary_id = m.id) >= 10
        ) as "m2-discussion",
        (
          select count(distinct s.created_by)
          from summary_tagged_users t
          join summaries s on s.id = t.summary_id
          where t.user_id = ${authorId} and s.created_by <> ${authorId} and not s.is_draft and s.deleted_at is null
        ) >= 30 as "m2-tagged"
    `,
      )
      .then((r) => r.rows);
    return row;
  }
}
