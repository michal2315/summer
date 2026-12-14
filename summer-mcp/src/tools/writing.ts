import { z } from 'zod';
import { ApiBulkResult, ApiQuery, ApiSumaroon, ApiSummary, UserRef } from '../api-types';
import { localDay, localTime, summaryBrief, sumaroonOut, toHtml } from '../format';
import { bulkResult, day, id, query, saveStatus, sumaroon as sumaroonSchema, summaryBrief as summaryBriefSchema, time } from '../schemas';
import { queryFiltersShape, sortSchema, toSummerSearch } from '../search';
import { SummerApi } from '../summer-api';
import { defineTool, Tool, ToolInputError } from '../tool';
import { queryOut } from './watching';

const fieldValues = z
  .array(z.object({ fieldId: id, value: z.union([z.string(), z.number()]) }))
  .max(200)
  .describe("Values for the content type's fields (field ids from get_catalog).");

/** The SummaryPayload summer-server takes on POST / PUT /summary. */
interface SummaryPayload {
  id?: string;
  title: string;
  contentHtml: string;
  notesHtml: string;
  contentType: string;
  eventDate?: string | null;
  eventSecTime?: string | null;
  department: string;
  labels: string[];
  folderIds?: string[];
  permissions: string[];
  taggedUsers: string[];
  taggedPermissions: string[];
  summaryFields: { field: string; value: string }[];
  files: string[];
  isDraft: boolean;
  kind: ApiSummary['kind'];
  rangeStart?: string | null;
  rangeEnd?: string | null;
}

/** An existing summary as the payload that would save it unchanged (folders left as they are). */
function payloadOf(s: ApiSummary): SummaryPayload {
  return {
    id: s._id,
    title: s.title,
    contentHtml: s.content,
    notesHtml: s.notes,
    contentType: s.contentType._id,
    eventDate: s.eventDate ? localDay(s.eventDate) : null,
    eventSecTime: s.eventDate && s.eventSecTime ? localTime(s.eventDate) : null,
    department: s.department,
    labels: s.labels.map((l) => l.name),
    permissions: s.permissions.map((p) => p._id),
    taggedUsers: s.taggedUsers.map((u) => u._id),
    taggedPermissions: s.taggedPermissions.map((p) => p._id),
    summaryFields: s.summaryFields.map((f) => ({ field: f.field._id, value: f.value })),
    files: s.files,
    isDraft: s.isDraft,
    kind: s.kind,
    rangeStart: s.rangeStart ?? null,
    rangeEnd: s.rangeEnd ?? null,
  };
}

const getSummary = (api: SummerApi, summaryId: string) => api.get<ApiSummary>(`/summary/${summaryId}/false`);
const statusOf = (s: ApiSummary): 'draft' | 'published' => (s.isDraft ? 'draft' : 'published');

export const writingTools: Tool[] = [
  defineTool({
    name: 'create_summary',
    title: 'Create summary',
    description:
      'Writes a new summary. It is saved as a draft unless `publish` is true. ' +
      'Kinds: summary (regular) and running (a running summary over a date range: needs rangeStart and rangeEnd). ' +
      'To add an entry to a running summary, use add_sumaroon instead. ' +
      'Every summary needs at least one permission group, and only groups you belong to ' +
      "(get_catalog → myPermissionGroups). Publishing needs the content type's required fields (get_catalog: required) filled in. " +
      'Drafts cannot be put in folders. ' +
      'Example, a draft: {"title": "Weekly sync", "content": "First point\\nSecond point", "contentTypeId": "<from get_catalog>", ' +
      '"permissionIds": ["<one of myPermissionGroups>"], "eventDate": "2026-11-18", "labels": ["sync"]}.',
    input: {
      title: z.string().min(1).max(300),
      content: z.string().describe('The body. Plain text (one paragraph per line) or HTML.'),
      notes: z.string().optional().describe('Notes, plain text or HTML.'),
      kind: z.enum(['summary', 'running']).optional().describe('Default: summary.'),
      contentTypeId: id.describe('Content type id (get_catalog).'),
      eventDate: day.optional().describe('When it happened (yyyy-MM-dd).'),
      eventTime: time.optional().describe('Time of the event (HH:mm), with eventDate.'),
      rangeStart: day.optional().describe('running only: first day of the range.'),
      rangeEnd: day.optional().describe('running only: last day of the range.'),
      department: z.string().max(200).optional(),
      labels: z.array(z.string()).max(50).optional().describe('Label names. New names create new labels.'),
      permissionIds: z.array(id).max(100).optional().describe('Permission groups that may see it. At least one.'),
      taggedUserIds: z.array(id).max(200).optional().describe('Users to tag (they get notified when it is published).'),
      taggedPermissionIds: z.array(id).max(100).optional().describe('Permission groups whose members count as tagged.'),
      fields: fieldValues.optional(),
      folderIds: z.array(id).max(50).optional().describe('Folders to place it in (published regular / running summaries only; you must manage the folder).'),
      publish: z.boolean().optional().describe('true publishes it right away. Default: false (saved as a draft).'),
    },
    output: { created: summaryBriefSchema, status: saveStatus },
    write: { destructive: false },
    run: async (a, api) => {
      const kind = a.kind ?? 'summary';
      if (!a.permissionIds?.length)
        throw new ToolInputError('A summary needs at least one permission group (permissionIds). Ask the user which groups may see it; get_catalog lists myPermissionGroups.');

      const payload: SummaryPayload = {
        title: a.title,
        contentHtml: toHtml(a.content),
        notesHtml: a.notes ? toHtml(a.notes) : '',
        contentType: a.contentTypeId,
        eventDate: a.eventDate ?? null,
        eventSecTime: a.eventDate && a.eventTime ? a.eventTime : null,
        department: a.department ?? '',
        labels: a.labels ?? [],
        folderIds: a.folderIds,
        permissions: a.permissionIds ?? [],
        taggedUsers: a.taggedUserIds ?? [],
        taggedPermissions: a.taggedPermissionIds ?? [],
        summaryFields: (a.fields ?? []).map((f) => ({ field: f.fieldId, value: String(f.value) })),
        files: [],
        isDraft: !a.publish,
        kind,
        rangeStart: a.rangeStart ?? null,
        rangeEnd: a.rangeEnd ?? null,
      };
      const created = await api.summary<ApiSummary>('POST', payload);
      return { created: summaryBrief(created), status: statusOf(created) };
    },
  }),

  defineTool({
    name: 'update_summary',
    title: 'Update summary',
    description:
      'Changes some fields of a summary you can edit; everything you leave out stays as it is. ' +
      'List fields you pass (labels, permissionIds, taggedUserIds, folderIds…) replace the current list, so include the ones to keep. ' +
      "`fields` only sets the fields you pass. `publish: true` publishes a draft; the content type's required fields must be filled by then. " +
      'Example, tag one more user on a summary already tagging A and B: first get_summary, then {"id": "<id>", "taggedUserIds": ["<A>", "<B>", "<new>"]}; ' +
      'passing only ["<new>"] would untag A and B.',
    input: {
      id: id.describe('The summary to change.'),
      title: z.string().min(1).max(300).optional(),
      content: z.string().optional().describe('New body, plain text or HTML. Replaces the whole body.'),
      notes: z.string().optional().describe('New notes, plain text or HTML. Replaces the notes.'),
      contentTypeId: id.optional(),
      eventDate: day.nullable().optional().describe('yyyy-MM-dd, or null to clear.'),
      eventTime: time.nullable().optional().describe('HH:mm, or null for no time.'),
      rangeStart: day.optional().describe('running only.'),
      rangeEnd: day.optional().describe('running only.'),
      department: z.string().max(200).optional(),
      labels: z.array(z.string()).max(50).optional().describe('Replaces the labels. For adding or removing a few, bulk_labels is simpler.'),
      permissionIds: z.array(id).max(100).optional().describe('Replaces the permission groups.'),
      taggedUserIds: z.array(id).max(200).optional().describe('Replaces the tagged users.'),
      taggedPermissionIds: z.array(id).max(100).optional().describe('Replaces the tagged groups.'),
      fields: fieldValues.optional().describe('Sets these field values; other fields keep theirs. An empty value clears a field.'),
      folderIds: z.array(id).max(50).optional().describe('Replaces the folders it is in ([] takes it out of all of them).'),
      publish: z.boolean().optional().describe('true publishes a draft.'),
    },
    output: { updated: summaryBriefSchema, status: saveStatus },
    write: { destructive: true, idempotent: true },
    run: async (a, api) => {
      const current = await getSummary(api, a.id);
      if (!current.canEdit) throw new ToolInputError('You cannot edit this summary.');
      const p = payloadOf(current);

      if (a.title !== undefined) p.title = a.title;
      if (a.content !== undefined) p.contentHtml = toHtml(a.content);
      if (a.notes !== undefined) p.notesHtml = toHtml(a.notes);
      if (a.contentTypeId !== undefined) p.contentType = a.contentTypeId;
      if (a.eventDate !== undefined) p.eventDate = a.eventDate;
      if (a.eventTime !== undefined) p.eventSecTime = a.eventTime;
      if (!p.eventDate) p.eventSecTime = null;
      if (a.rangeStart !== undefined) p.rangeStart = a.rangeStart;
      if (a.rangeEnd !== undefined) p.rangeEnd = a.rangeEnd;
      if (a.department !== undefined) p.department = a.department;
      if (a.labels !== undefined) p.labels = a.labels;
      if (a.permissionIds !== undefined) p.permissions = a.permissionIds;
      if (a.taggedUserIds !== undefined) p.taggedUsers = a.taggedUserIds;
      if (a.taggedPermissionIds !== undefined) p.taggedPermissions = a.taggedPermissionIds;
      if (a.folderIds !== undefined) p.folderIds = a.folderIds;
      if (a.fields?.length) {
        const values = new Map(p.summaryFields.map((f) => [f.field, f.value]));
        for (const f of a.fields) values.set(f.fieldId, String(f.value));
        p.summaryFields = [...values].map(([field, value]) => ({ field, value }));
      }
      if (a.publish) p.isDraft = false;
      if (!p.permissions.length) throw new ToolInputError('A summary needs at least one permission group.');

      const updated = await api.summary<ApiSummary>('PUT', p);
      return { updated: summaryBrief(updated), status: statusOf(updated) };
    },
  }),

  defineTool({
    name: 'add_sumaroon',
    title: 'Add sumaroon',
    description:
      'Adds a sumaroon (a short dated entry) to a running summary. Only its editors can (get_summary: canEdit). ' +
      'The date must be inside the running summary\'s range; the sumaroon is seen by whoever sees the running summary. ' +
      'Example: {"runningSummaryId": "<id>", "date": "2026-11-18", "content": "What happened", "link": "https://..."}.',
    input: {
      runningSummaryId: id,
      date: day.describe('yyyy-MM-dd, inside the running summary\'s range.'),
      content: z.string().min(1).describe('Plain text (one paragraph per line) or HTML.'),
      link: z.string().url().optional().describe('Source link (http/https).'),
    },
    output: { created: sumaroonSchema },
    write: { destructive: false },
    run: async (a, api) => {
      const created = await api.post<ApiSumaroon>(`/summary/${a.runningSummaryId}/sumaroons`, {
        date: a.date,
        link: a.link ?? '',
        content: toHtml(a.content),
      });
      return { created: sumaroonOut(created) };
    },
  }),

  defineTool({
    name: 'update_sumaroon',
    title: 'Update sumaroon',
    description: 'Changes the date, content or link of a sumaroon; what you leave out stays. Only editors of its running summary can.',
    input: {
      runningSummaryId: id,
      sumaroonId: id,
      date: day.optional().describe('yyyy-MM-dd, inside the running summary\'s range.'),
      content: z.string().min(1).optional().describe('Replaces the whole content. Plain text or HTML.'),
      link: z.string().url().nullable().optional().describe('null removes the link.'),
    },
    output: { updated: sumaroonSchema },
    write: { destructive: true, idempotent: true },
    run: async (a, api) => {
      const all = await api.get<ApiSumaroon[]>(`/summary/${a.runningSummaryId}/sumaroons`);
      const current = all.find((m) => m._id === a.sumaroonId);
      if (!current) throw new ToolInputError('No such sumaroon in this running summary.');
      const updated = await api.put<ApiSumaroon>(`/summary/${a.runningSummaryId}/sumaroons/${a.sumaroonId}`, {
        date: a.date ?? current.date,
        link: a.link === undefined ? current.link : (a.link ?? ''),
        content: a.content !== undefined ? toHtml(a.content) : current.content,
      });
      return { updated: sumaroonOut(updated) };
    },
  }),

  defineTool({
    name: 'delete_sumaroon',
    title: 'Delete sumaroon',
    description: 'Deletes a sumaroon from its running summary. Only editors of the running summary can. It cannot be undone.',
    input: { runningSummaryId: id, sumaroonId: id },
    output: { deleted: z.string() },
    write: { destructive: true, idempotent: true },
    run: async ({ runningSummaryId, sumaroonId }, api) => {
      await api.delete(`/summary/${runningSummaryId}/sumaroons/${sumaroonId}`);
      return { deleted: sumaroonId };
    },
  }),

  defineTool({
    name: 'bulk_labels',
    title: 'Add or remove labels',
    description: 'Adds and/or removes labels on many summaries at once. Reports which summaries changed and which were skipped, and why.',
    input: {
      summaryIds: z.array(id).min(1).max(500),
      add: z.array(z.string()).max(50).optional().describe('Label names to add.'),
      remove: z.array(z.string()).max(50).optional().describe('Label names to remove.'),
    },
    output: bulkResult,
    write: { destructive: true, idempotent: true },
    run: async ({ summaryIds, add, remove }, api) => {
      if (!add?.length && !remove?.length) throw new ToolInputError('Pass labels to add or remove.');
      return api.post<ApiBulkResult>('/summary/bulk/labels', { summaryIds, add: add ?? [], remove: remove ?? [] });
    },
  }),

  defineTool({
    name: 'file_summaries',
    title: 'Put summaries in folders',
    description:
      'add: places summaries in a folder (they stay in their other folders). remove: takes them out of a folder. ' +
      'move: from one folder to another. You must manage the folders (list_folders: youManage) and be able to edit the summaries; ' +
      'drafts cannot be placed. ' +
      'Example, move two summaries from folder A to folder B: {"action": "move", "summaryIds": ["<id1>", "<id2>"], "fromFolderId": "<A>", "folderId": "<B>"}.',
    input: {
      action: z.enum(['add', 'remove', 'move']),
      summaryIds: z.array(id).min(1).max(500),
      folderId: id.describe('add / remove: the folder. move: the folder to move to.'),
      fromFolderId: id.optional().describe('move only: the folder to take them out of.'),
    },
    output: bulkResult,
    write: { destructive: true, idempotent: true },
    run: async ({ action, summaryIds, folderId, fromFolderId }, api) => {
      if (action === 'remove') {
        await api.post(`/folder/${folderId}/items/remove`, { summaryIds });
        return { applied: summaryIds, skipped: [] };
      }
      if (action === 'move' && !fromFolderId) throw new ToolInputError('move needs fromFolderId.');
      const added = await api.post<ApiBulkResult>(`/folder/${folderId}/items`, { summaryIds, partial: true });
      if (action === 'move' && added.applied.length) await api.post(`/folder/${fromFolderId}/items/remove`, { summaryIds: added.applied });
      return added;
    },
  }),

  defineTool({
    name: 'add_comment',
    title: 'Add comment',
    description: 'Adds a comment to a summary. Mentioned users are notified.',
    input: {
      summaryId: id,
      content: z.string().min(1).max(5000),
      mentionUserIds: z.array(id).max(50).optional().describe('Users to mention (ids from find_users).'),
    },
    output: { commentId: z.string(), mentioned: z.array(z.string()) },
    write: { destructive: false },
    run: async ({ summaryId, content, mentionUserIds }, api) => {
      const users = mentionUserIds?.length ? await api.get<UserRef[]>('/user/ids', { _ids: mentionUserIds.join(',') }) : [];
      const mentions = users.map((u) => ({ _id: u._id, type: 'user' as const, value: u.fullName }));
      const mentionText = mentions.filter((m) => !content.includes(`@${m.value}`)).map((m) => `@${m.value}`);
      const text = mentionText.length ? `${content} ${mentionText.join(' ')}` : content;
      const comment = await api.put<{ _id: string }>('/comment', { summaryId, content: text, mentions });
      return { commentId: comment._id, mentioned: mentions.map((m) => m.value) };
    },
  }),

  defineTool({
    name: 'save_query',
    title: 'Save query',
    description:
      'Saves a search as a query, optionally with an alert that notifies you about new summaries it finds. ' +
      'Filters are the same as search_summaries, minus department, unfiledOnly and kinds (queries do not keep those).',
    input: {
      name: z.string().min(1).max(120),
      ...queryFiltersShape,
      sort: sortSchema.optional(),
      isShared: z.boolean().optional().describe('Others can find, run, copy and alert on it. Default false.'),
      isFavorite: z.boolean().optional(),
      alert: z
        .object({
          mail: z.boolean().optional().describe('Also by e-mail.'),
          digest: z.boolean().optional().describe('One daily digest instead of one notification per summary.'),
        })
        .optional()
        .describe('Pass to alert on it right away.'),
    },
    output: query.shape,
    write: { destructive: false },
    run: async ({ name, sort, isShared, isFavorite, alert, ...filters }, api) => {
      const search: Record<string, unknown> = { ...toSummerSearch(filters), ...(sort ? { sort } : {}) };
      const saved = await api.post<ApiQuery>('/queries', {
        name,
        kind: search.query ? 'advanced' : 'simple',
        search,
        isShared: isShared ?? false,
        isFavorite: isFavorite ?? false,
        alert: alert ? { isActive: true, isMail: alert.mail ?? false, isDigest: alert.digest ?? false } : undefined,
      });
      return queryOut(saved);
    },
  }),

  defineTool({
    name: 'update_query',
    title: 'Update query',
    description: 'Renames one of your queries, shares / unshares it, (un)favourites it, or replaces its search. To replace the search, pass `replaceSearch` with the full new filters.',
    input: {
      queryId: id,
      name: z.string().min(1).max(120).optional(),
      isShared: z.boolean().optional(),
      isFavorite: z.boolean().optional(),
      replaceSearch: z.object({ ...queryFiltersShape, sort: sortSchema.optional() }).optional().describe('The full new search (replaces the old one).'),
    },
    output: query.shape,
    write: { destructive: true, idempotent: true },
    run: async ({ queryId, name, isShared, isFavorite, replaceSearch }, api) => {
      let search: Record<string, unknown> | undefined;
      if (replaceSearch) {
        const { sort, ...filters } = replaceSearch;
        search = { ...toSummerSearch(filters), ...(sort ? { sort } : {}) };
      }
      const updated = await api.put<ApiQuery>(`/queries/${queryId}`, {
        name,
        isShared,
        isFavorite,
        search,
        kind: search ? (search.query ? 'advanced' : 'simple') : undefined,
      });
      return queryOut(updated);
    },
  }),

  defineTool({
    name: 'set_alert',
    title: 'Set alert',
    description: 'Your alert on a query (yours or a shared one). on: alert (create or resume). pause: keep it but stop alerting. remove: delete your alert.',
    input: {
      queryId: id,
      action: z.enum(['on', 'pause', 'remove']),
      mail: z.boolean().optional().describe('on only: also by e-mail.'),
      digest: z.boolean().optional().describe('on only: one daily digest instead of one notification per summary.'),
    },
    output: query.shape,
    write: { destructive: true, idempotent: true },
    // The server checks the query is the caller's or shared (404 otherwise).
    run: async ({ queryId, action, mail, digest }, api) =>
      queryOut(
        action === 'remove'
          ? await api.delete<ApiQuery>(`/queries/${queryId}/alert`)
          : await api.put<ApiQuery>(`/queries/${queryId}/alert`, action === 'pause' ? { isActive: false } : { isActive: true, isMail: mail, isDigest: digest }),
      ),
  }),

  defineTool({
    name: 'mark_notifications_viewed',
    title: 'Mark notifications viewed',
    description: 'Marks one notification as viewed, or all of them when no id is given.',
    input: { notificationId: id.optional() },
    output: { marked: z.string().describe('The notification id, or "all".') },
    write: { destructive: false, idempotent: true },
    run: async ({ notificationId }, api) => {
      await api.put(notificationId ? `/notifications/viewed/${notificationId}` : '/notifications/all-viewed');
      return { marked: notificationId ?? 'all' };
    },
  }),
];
