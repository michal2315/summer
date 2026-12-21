import { SQL, sql } from 'drizzle-orm';
import { CurrentUser } from '../auth/identity-provider';
import { uuidArray } from '../common/sql';

/**
 * Who may see/edit a summary (handoff §3–4), as SQL predicates over `summaries` (unaliased in the FROM clause).
 * Plain functions rather than a provider so any module can use them without Nest import cycles.
 *
 *  - view: the caller holds EVERY permission the summary requires; drafts only by their creator.
 *    A running summary's sumaroons (sumaroons.service.ts) are visible exactly when it is, and editable by its editors.
 *  - edit: view AND listed as an editor (creator is added on create). Editing never bypasses viewing.
 *  - A summary in the trash (deleted_at set) is neither: it shows only in the trash of its creator and editors.
 *
 * Column references are fully qualified on purpose: drizzle renders `${summaries.id}` as a bare "id" inside select
 * lists, which a subquery would silently bind to its own table's id column.
 */
export function summaryVisible(me: CurrentUser): SQL {
  return ownVisible(me, sql`"summaries"`);
}

export function summaryEditable(me: CurrentUser): SQL {
  return sql`(${summaryVisible(me)} and exists (select 1 from summary_editors se where se.summary_id = "summaries"."id" and se.user_id = ${me.id}))`;
}

/** Days a deleted summary stays in the trash before it is deleted for good. */
export const TRASH_DAYS = 30;

/**
 * In the trash, deleted less than TRASH_DAYS ago, and the caller wrote it or could edit it before it was deleted.
 * These are the summaries the caller's trash lists and may restore.
 */
export function summaryRestorable(me: CurrentUser): SQL {
  const editor = sql`exists (select 1 from summary_editors se where se.summary_id = "summaries"."id" and se.user_id = ${me.id})`;
  return sql`("summaries"."deleted_at" > now() - make_interval(days => ${TRASH_DAYS})
    and ("summaries"."created_by" = ${me.id} or (${ownRules(me, sql`"summaries"`)} and ${editor})))`;
}

/** One summary row's own rules (not in the trash, draft owner, own permissions), for the row referenced by `s`. */
function ownVisible(me: CurrentUser, s: SQL): SQL {
  return sql`(${s}."deleted_at" is null and ${ownRules(me, s)})`;
}

function ownRules(me: CurrentUser, s: SQL): SQL {
  const mine = uuidArray(me.permissionIds);
  const own = sql`not exists (select 1 from summary_permissions sp where sp.summary_id = ${s}."id" and sp.permission_id <> all(${mine}))`;
  return sql`((${s}."is_draft" = false or ${s}."created_by" = ${me.id}) and ${own})`;
}
