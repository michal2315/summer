// Builds one diagram of the whole Summer v2 database: presentation/uml/summer-v2-db.svg
// Run: node presentation/uml/build.mjs
// Source of truth: summer-server/src/database/schema/*.ts (created_at / updated_at columns are left out).
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = dirname(fileURLToPath(import.meta.url));

// ---------- colour coding: one colour per area ----------
const DOMAINS = {
  summaries: { name: 'Summaries', head: '#B45309', tint: '#FFF7E6', line: '#E59A1A' },
  catalog: { name: 'Catalog (types, fields, labels)', head: '#0F766E', tint: '#EAFBF7', line: '#14A89A' },
  access: { name: 'Permissions', head: '#B91C1C', tint: '#FEF0F0', line: '#E04848' },
  folders: { name: 'Folders & legacy staging', head: '#15803D', tint: '#EEFBF2', line: '#2BB25C' },
  users: { name: 'Users & personal state', head: '#1D4ED8', tint: '#EEF4FF', line: '#3B78F0' },
  alerts: { name: 'Queries, alerts & notifications', head: '#6D28D9', tint: '#F4F0FF', line: '#8B5CF6' },
  pouch: { name: 'Pouch (Word export)', head: '#BE185D', tint: '#FDEFF6', line: '#E0478F' },
};

const FONT = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
const HEAD = 34;
const ROW = 22;
const PAD = 8;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---------- tables: [column, type, key] ----------
const pk = (n, t = 'uuid') => [n, t, 'PK'];
const fk = (n, t = 'uuid') => [n, t, 'FK'];
const pf = (n, t = 'uuid') => [n, t, 'PK FK'];
const c = (n, t) => [n, t, ''];

const TABLES = [
  // catalog
  { id: 'content_types', domain: 'catalog', cols: [pk('id'), c('name', 'text'), c('display_name', 'text'), c('icon', 'text'), c('color', 'text'), c('position', 'int')] },
  { id: 'content_type_fields', domain: 'catalog', cols: [pf('content_type_id'), pf('field_id'), c('required', 'bool'), c('position', 'int')] },
  { id: 'fields', domain: 'catalog', cols: [pk('id'), c('name', 'text'), c('type', 'field_type enum')] },
  { id: 'labels', domain: 'catalog', cols: [pk('id'), c('name', 'text')] },

  // summaries
  {
    id: 'summaries', domain: 'summaries', w: 340,
    cols: [
      pk('id'), c('kind', 'summary | running'), c('title', 'text'), c('content_html', 'text'), c('content_text', 'text'),
      c('notes_html', 'text'), c('notes_text', 'text'), c('department', 'text'), fk('content_type_id'), c('is_draft', 'bool'),
      c('event_date', 'timestamptz'), c('event_has_time', 'bool'), c('color', 'text'), c('timeline_title', 'text'),
      c('range_start', 'date'), c('range_end', 'date'), fk('created_by'), c('version', 'int'),
    ],
  },
  { id: 'sumaroons', domain: 'summaries', cols: [pk('id'), fk('running_summary_id'), c('link', 'text'), c('date', 'date'), c('content_html', 'text'), c('content_text', 'text'), fk('created_by')] },
  { id: 'summary_fields', domain: 'summaries', cols: [pf('summary_id'), pf('field_id'), c('value', 'text')] },
  { id: 'summary_labels', domain: 'summaries', cols: [pf('summary_id'), pf('label_id'), c('position', 'int')] },
  { id: 'summary_files', domain: 'summaries', cols: [pf('summary_id'), pk('file_name', 'text'), c('size', 'int'), c('mime_type', 'text')] },
  { id: 'summary_permissions', domain: 'summaries', cols: [pf('summary_id'), pf('permission_id')] },
  { id: 'summary_tagged_permissions', domain: 'summaries', w: 290, cols: [pf('summary_id'), pf('permission_id')] },
  { id: 'summary_editors', domain: 'summaries', cols: [pf('summary_id'), pf('user_id')] },
  { id: 'summary_tagged_users', domain: 'summaries', cols: [pf('summary_id'), pf('user_id')] },
  { id: 'summary_seen', domain: 'summaries', cols: [pf('summary_id'), pf('user_id'), c('seen_at', 'timestamptz')] },
  { id: 'comments', domain: 'summaries', cols: [pk('id'), fk('summary_id'), c('content', 'text'), c('mentions', 'jsonb'), fk('created_by')] },

  // folders
  { id: 'folders', domain: 'folders', cols: [pk('id'), c('name', 'text'), fk('parent_id'), fk('created_by'), c('is_legacy_root', 'bool'), c('version', 'int')] },
  { id: 'folder_summaries', domain: 'folders', cols: [pf('summary_id'), pf('folder_id')] },
  { id: 'folder_permissions', domain: 'folders', cols: [pf('folder_id'), pf('permission_id')] },
  { id: 'folder_editors', domain: 'folders', cols: [pf('folder_id'), pf('user_id')] },
  { id: 'legacy_releases', domain: 'folders', cols: [pf('folder_id'), pf('summary_id')] },
  { id: 'legacy_collections', domain: 'folders', cols: [pk('folder_id', 'uuid (no FK)'), c('name', 'text'), c('total', 'int'), c('managers', 'uuid[]'), c('deleted_at', 'timestamptz')] },

  // access
  { id: 'permissions', domain: 'access', cols: [pk('id'), c('name', 'text'), c('group_name', 'text (SSO group)'), c('color', 'text')] },

  // users & personal state
  {
    id: 'users', domain: 'users', w: 300,
    cols: [
      pk('id'), c('auth_issuer', 'text'), c('auth_subject', 'text'), c('username', 'text'), c('full_name', 'text'), c('department', 'text'),
      c('email', 'text'), c('is_system', 'bool'), c('is_active', 'bool'), c('mail_alerts', 'bool'), c('mail_activity', 'bool'),
      c('last_group_keys', 'text[]'), c('preferences', 'jsonb'),
    ],
  },
  { id: 'user_follows', domain: 'users', cols: [pf('follower_id'), pf('followed_id')] },
  { id: 'user_pinned_users', domain: 'users', cols: [pf('user_id'), pf('pinned_user_id')] },
  { id: 'user_fav_summaries', domain: 'users', cols: [pf('user_id'), pf('summary_id')] },
  { id: 'user_fav_labels', domain: 'users', cols: [pf('user_id'), pf('label_id')] },
  { id: 'user_pinned_labels', domain: 'users', cols: [pf('user_id'), pf('label_id')] },
  { id: 'user_pinned_permissions', domain: 'users', cols: [pf('user_id'), pf('permission_id')] },
  { id: 'summary_templates', domain: 'users', cols: [pk('id'), fk('user_id'), c('name', 'text'), c('data', 'jsonb')] },
  { id: 'whats_new_seen', domain: 'users', cols: [pf('user_id'), pk('version', 'text')] },
  { id: 'user_groups', domain: 'users', cols: [pk('id'), fk('owner_id'), c('name', 'text'), c('is_favorite', 'bool'), c('is_shared', 'bool')] },
  { id: 'user_group_users', domain: 'users', cols: [pf('group_id'), pf('user_id')] },
  { id: 'user_group_permissions', domain: 'users', cols: [pf('group_id'), pf('permission_id')] },

  // queries, alerts, notifications
  { id: 'queries', domain: 'alerts', cols: [pk('id'), fk('owner_id'), c('name', 'text'), c('kind', 'simple | advanced'), c('search', 'jsonb'), c('is_favorite', 'bool'), c('is_shared', 'bool')] },
  { id: 'query_alerts', domain: 'alerts', cols: [pk('id'), fk('query_id'), fk('user_id'), c('is_active', 'bool'), c('is_mail', 'bool'), c('is_digest', 'bool')] },
  { id: 'query_alert_hits', domain: 'alerts', cols: [pf('alert_id'), pf('summary_id')] },
  {
    id: 'notifications', domain: 'alerts', w: 290,
    cols: [
      pk('id'), fk('user_id'), c('kind', 'alert | comment | …'), c('text', 'text'), fk('summary_id'), fk('alert_id'), fk('comment_id'),
      fk('created_by'), c('viewed_at', 'timestamptz'), c('mail', 'bool'), c('digest', 'bool'), c('mail_attempts', 'smallint'),
    ],
  },

  // pouch
  { id: 'pouch_formats', domain: 'pouch', cols: [pk('id'), fk('owner_id'), c('name', 'text'), c('mode', 'perSummary | combined'), c('doc', 'jsonb'), c('page', 'jsonb'), c('is_favorite', 'bool'), c('is_shared', 'bool')] },
  { id: 'pouch_format_members', domain: 'pouch', cols: [pf('format_id'), pf('user_id'), c('role', 'viewer | editor')] },
];

// ---------- layout (x, y per table) ----------
const LAYOUT = {
  // column A: catalog
  content_types: [40, 140], content_type_fields: [40, 360], fields: [40, 540], labels: [40, 980],
  // column B: summary children that point left/down
  summary_files: [360, 140], sumaroons: [360, 300], summary_fields: [360, 540], summary_labels: [360, 980], summary_permissions: [360, 1140], summary_tagged_permissions: [360, 1270],
  // column C: summaries + folders
  summaries: [720, 140], folder_summaries: [720, 760], legacy_releases: [720, 890], folders: [720, 1050], folder_permissions: [720, 1270], legacy_collections: [1080, 1270],
  // column D: between summaries and users
  summary_editors: [1140, 140], summary_tagged_users: [1140, 270], summary_seen: [1140, 400], user_fav_summaries: [1140, 550], comments: [1140, 690], folder_editors: [1140, 880],
  // column E: users
  users: [1520, 140], notifications: [1520, 640], query_alert_hits: [1520, 1000], permissions: [1520, 1270],
  // column F: per-user lists, then alerts
  user_follows: [1910, 140], user_pinned_users: [1910, 255], whats_new_seen: [1910, 370], summary_templates: [1910, 485],
  user_fav_labels: [1910, 650], user_pinned_labels: [1910, 765], user_pinned_permissions: [1910, 880], query_alerts: [1910, 1010],
  // column G: shared things people own
  pouch_formats: [2250, 140], pouch_format_members: [2250, 400], user_groups: [2250, 550], user_group_users: [2250, 740], user_group_permissions: [2250, 870], queries: [2250, 1010],
};

// Shared lanes (x or y) the lines run along, so they never cross a table.
const L = {
  sumBus: 1100, // left of column D, into summaries
  userBusD: 1460, // between column D and users
  userBusF: 1865, // between users and column F
  catBus: 2200, // right of column F, down to labels / permissions
  topBus: 118, // above every table
  rightBus: 2545, // right of column G
  groupBus: 2525,
  permY: 1490,
  labelY: 1530,
};
const toUsersFromG = { via: ['x', L.rightBus, 'y', L.topBus, 'x', L.userBusF], fs: 'r', ts: 'r' };

// ---------- foreign keys: [child, column, parent, options] ----------
const FKS = [
  ['content_type_fields', 'content_type_id', 'content_types', { fs: 't', ts: 'b' }],
  ['content_type_fields', 'field_id', 'fields', { fs: 'b', ts: 't' }],
  ['summaries', 'content_type_id', 'content_types', { fs: 'l', ts: 'r', mid: 330 }],
  ['sumaroons', 'running_summary_id', 'summaries'],
  ['sumaroons', 'created_by', 'users', { fs: 'r', ts: 'l', via: ['x', 700, 'y', L.topBus, 'x', L.userBusD] }],
  ['summaries', 'created_by', 'users', { fs: 'r', ts: 'l', via: ['x', 1120, 'y', 665, 'x', L.userBusD] }],
  ['summary_fields', 'summary_id', 'summaries'],
  ['summary_fields', 'field_id', 'fields'],
  ['summary_labels', 'summary_id', 'summaries'],
  ['summary_labels', 'label_id', 'labels'],
  ['summary_files', 'summary_id', 'summaries'],
  ['summary_permissions', 'summary_id', 'summaries', { mid: 680 }],
  ['summary_permissions', 'permission_id', 'permissions', { route: 'below', y: L.permY }],
  ['summary_tagged_permissions', 'summary_id', 'summaries', { mid: 680 }],
  ['summary_tagged_permissions', 'permission_id', 'permissions', { route: 'below', y: L.permY }],
  ['summary_editors', 'summary_id', 'summaries'],
  ['summary_editors', 'user_id', 'users'],
  ['summary_tagged_users', 'summary_id', 'summaries'],
  ['summary_tagged_users', 'user_id', 'users'],
  ['summary_seen', 'summary_id', 'summaries'],
  ['summary_seen', 'user_id', 'users'],
  ['comments', 'summary_id', 'summaries'],
  ['comments', 'created_by', 'users'],
  ['folders', 'parent_id', 'folders', { self: 'l' }],
  ['folders', 'created_by', 'users', { fs: 'r', ts: 'l', via: ['x', L.userBusD] }],
  ['folder_summaries', 'summary_id', 'summaries', { fs: 't', ts: 'b', fa: 0.3, ta: 0.3 }],
  ['folder_summaries', 'folder_id', 'folders', { fs: 'r', ts: 'r', side: 1075 }],
  ['legacy_releases', 'summary_id', 'summaries', { fs: 'l', ts: 'l', side: 690 }],
  ['legacy_releases', 'folder_id', 'folders', { fs: 'b', ts: 't', fa: 0.5, ta: 0.5 }],
  ['folder_permissions', 'folder_id', 'folders', { fs: 't', ts: 'b', fa: 0.5, ta: 0.5 }],
  ['folder_permissions', 'permission_id', 'permissions', { route: 'below', y: L.permY }],
  ['folder_editors', 'folder_id', 'folders', { mid: 1060 }],
  ['folder_editors', 'user_id', 'users'],
  // per-user lists: user FKs join the bus left of column F
  ['user_follows', 'follower_id', 'users'],
  ['user_follows', 'followed_id', 'users'],
  ['user_pinned_users', 'user_id', 'users'],
  ['user_pinned_users', 'pinned_user_id', 'users'],
  ['whats_new_seen', 'user_id', 'users'],
  ['summary_templates', 'user_id', 'users'],
  ['user_fav_labels', 'user_id', 'users'],
  ['user_pinned_labels', 'user_id', 'users'],
  ['user_pinned_permissions', 'user_id', 'users'],
  ['user_fav_labels', 'label_id', 'labels', { fs: 'r', ts: 'b', via: ['x', L.catBus, 'y', L.labelY] }],
  ['user_pinned_labels', 'label_id', 'labels', { fs: 'r', ts: 'b', via: ['x', L.catBus, 'y', L.labelY] }],
  ['user_pinned_permissions', 'permission_id', 'permissions', { fs: 'r', ts: 'b', via: ['x', L.catBus, 'y', L.permY] }],
  ['user_fav_summaries', 'user_id', 'users'],
  ['user_fav_summaries', 'summary_id', 'summaries'],
  // column G: everything owned by a user goes over the top
  ['pouch_formats', 'owner_id', 'users', toUsersFromG],
  ['pouch_format_members', 'format_id', 'pouch_formats', { fs: 't', ts: 'b' }],
  ['pouch_format_members', 'user_id', 'users', toUsersFromG],
  ['user_groups', 'owner_id', 'users', toUsersFromG],
  ['user_group_users', 'group_id', 'user_groups', { fs: 't', ts: 'b' }],
  ['user_group_users', 'user_id', 'users', toUsersFromG],
  ['user_group_permissions', 'group_id', 'user_groups', { fs: 'r', ts: 'r', side: L.groupBus }],
  ['user_group_permissions', 'permission_id', 'permissions', { fs: 'l', ts: 'b', via: ['x', L.catBus + 15, 'y', L.permY] }],
  ['queries', 'owner_id', 'users', toUsersFromG],
  // alerts
  ['query_alerts', 'query_id', 'queries', { mid: 2235 }],
  ['query_alerts', 'user_id', 'users', { fs: 'l', ts: 'r', via: ['x', L.userBusF] }],
  ['query_alert_hits', 'alert_id', 'query_alerts', { mid: 1840 }],
  ['query_alert_hits', 'summary_id', 'summaries', { fs: 'l', ts: 'r', via: ['x', L.sumBus] }],
  ['notifications', 'user_id', 'users', { fs: 't', ts: 'b', fa: 0.3, ta: 0.3 }],
  ['notifications', 'created_by', 'users', { fs: 't', ts: 'b', fa: 0.6, ta: 0.6 }],
  ['notifications', 'summary_id', 'summaries', { fs: 'l', ts: 'r', via: ['x', 1495, 'y', 650, 'x', L.sumBus] }],
  ['notifications', 'alert_id', 'query_alerts', { mid: 1840 }],
  ['notifications', 'comment_id', 'comments', { mid: 1440 }],
];

// ---------- geometry ----------
const T = Object.fromEntries(TABLES.map((t) => [t.id, t]));
for (const t of TABLES) {
  const at = LAYOUT[t.id];
  if (!at) throw new Error(`no layout for ${t.id}`);
  [t.x, t.y] = at;
  t.w ??= 260;
  t.h = HEAD + PAD / 2 + t.cols.length * ROW + PAD;
}
const rowY = (t, col) => {
  const i = t.cols.findIndex((r) => r[0] === col);
  if (i < 0) throw new Error(`${t.id} has no column ${col}`);
  return t.y + HEAD + PAD / 2 + i * ROW + 11;
};

function anchor(t, side, { col, at } = {}) {
  if (side === 'l') return { x: t.x, y: col ? rowY(t, col) : t.y + t.h * (at ?? 0.5), h: true };
  if (side === 'r') return { x: t.x + t.w, y: col ? rowY(t, col) : t.y + t.h * (at ?? 0.5), h: true };
  if (side === 't') return { x: t.x + t.w * (at ?? 0.5), y: t.y, h: false };
  return { x: t.x + t.w * (at ?? 0.5), y: t.y + t.h, h: false };
}

function edgePoints(child, col, parent, o = {}) {
  if (o.self) {
    const y1 = rowY(child, col);
    const y2 = rowY(child, 'id');
    const x = o.self === 'r' ? child.x + child.w : child.x;
    const dx = o.self === 'r' ? 20 : -30;
    return [[x, y1], [x + dx, y1], [x + dx, y2], [x, y2]];
  }
  if (o.route === 'below') {
    // leave the child at its bottom, run along a corridor under the tables, come up into the parent's bottom
    const a = anchor(child, 'b', { at: 0.5 });
    const b = anchor(parent, 'b', { at: o.ta ?? 0.5 });
    return [[a.x, a.y], [a.x, o.y], [b.x, o.y], [b.x, b.y]];
  }
  let fs = o.fs;
  let ts = o.ts;
  if (!fs) {
    if (child.x >= parent.x + parent.w) [fs, ts] = ['l', 'r'];
    else if (child.x + child.w <= parent.x) [fs, ts] = ['r', 'l'];
    else if (child.y > parent.y) [fs, ts] = ['t', 'b'];
    else [fs, ts] = ['b', 't'];
  }
  const a = anchor(child, fs, { col: fs === 'l' || fs === 'r' ? col : undefined, at: o.fa });
  const b = anchor(parent, ts, { col: ts === 'l' || ts === 'r' ? (o.pcol ?? 'id') : undefined, at: o.ta });
  if (o.via) {
    // walk the given lanes in order: ['x', 1100, 'y', 650, ...], then turn into the parent
    const pts = [[a.x, a.y]];
    let [x, y] = [a.x, a.y];
    for (let i = 0; i < o.via.length; i += 2) {
      if (o.via[i] === 'x') x = o.via[i + 1];
      else y = o.via[i + 1];
      pts.push([x, y]);
    }
    if (b.h) pts.push([x, b.y]);
    else pts.push([b.x, y]);
    pts.push([b.x, b.y]);
    return pts;
  }
  if (o.side !== undefined) {
    // both ends on the same side: go out to a shared vertical corridor
    return [[a.x, a.y], [o.side, a.y], [o.side, b.y], [b.x, b.y]];
  }
  if (a.h && b.h) {
    const mx = o.mid ?? (a.x + b.x) / 2;
    return [[a.x, a.y], [mx, a.y], [mx, b.y], [b.x, b.y]];
  }
  if (!a.h && !b.h) {
    const my = o.mid ?? (a.y + b.y) / 2;
    return [[a.x, a.y], [a.x, my], [b.x, my], [b.x, b.y]];
  }
  return a.h ? [[a.x, a.y], [b.x, a.y], [b.x, b.y]] : [[a.x, a.y], [a.x, b.y], [b.x, b.y]];
}

function roundedPath(pts, r = 10) {
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1];
    const [cx, cy] = pts[i];
    const [nx, ny] = pts[i + 1];
    const l1 = Math.hypot(cx - px, cy - py);
    const l2 = Math.hypot(nx - cx, ny - cy);
    if (l1 < 1 || l2 < 1) continue;
    const rr = Math.min(r, l1 / 2, l2 / 2);
    d += ` L${cx - ((cx - px) / l1) * rr} ${cy - ((cy - py) / l1) * rr} Q${cx} ${cy} ${cx + ((nx - cx) / l2) * rr} ${cy + ((ny - cy) / l2) * rr}`;
  }
  const last = pts[pts.length - 1];
  return d + ` L${last[0]} ${last[1]}`;
}

// ---------- rendering ----------
function renderTable(t) {
  const d = DOMAINS[t.domain];
  const o = [];
  o.push(`<rect x="${t.x + 3}" y="${t.y + 4}" width="${t.w}" height="${t.h}" rx="10" fill="#0F172A" opacity="0.07"/>`);
  o.push(`<rect x="${t.x}" y="${t.y}" width="${t.w}" height="${t.h}" rx="10" fill="${d.tint}" stroke="${d.head}" stroke-width="1.6"/>`);
  o.push(`<path d="M${t.x} ${t.y + HEAD} V${t.y + 10} a10 10 0 0 1 10 -10 H${t.x + t.w - 10} a10 10 0 0 1 10 10 V${t.y + HEAD} Z" fill="${d.head}"/>`);
  o.push(`<text x="${t.x + t.w / 2}" y="${t.y + 23}" text-anchor="middle" font-size="16" font-weight="700" fill="#FFFFFF">${esc(t.id)}</text>`);
  t.cols.forEach(([name, type, key], i) => {
    const y = t.y + HEAD + PAD / 2 + i * ROW + 16;
    if (key) {
      const kw = key === 'PK FK' ? 38 : 24;
      const fill = key === 'PK' ? '#0F172A' : key === 'PK FK' ? '#475569' : '#FFFFFF';
      o.push(`<rect x="${t.x + 8}" y="${y - 12}" width="${kw}" height="15" rx="4" fill="${fill}" stroke="${key === 'FK' ? d.head : fill}"/>`);
      o.push(`<text x="${t.x + 8 + kw / 2}" y="${y - 1}" text-anchor="middle" font-size="10" font-weight="700" fill="${key === 'FK' ? d.head : '#FFFFFF'}">${key}</text>`);
    }
    o.push(`<text x="${t.x + 52}" y="${y}" font-size="13.5" fill="#0F172A"${key.startsWith('PK') ? ' font-weight="600"' : ''}>${esc(name)}</text>`);
    o.push(`<text x="${t.x + t.w - 10}" y="${y}" text-anchor="end" font-size="12" fill="#64748B">${esc(type)}</text>`);
  });
  return o.join('\n');
}

function markers(colors) {
  return [...colors]
    .map((col) => {
      const id = col.slice(1);
      return `<marker id="many-${id}" viewBox="0 0 16 16" refX="16" refY="8" markerWidth="16" markerHeight="16" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0 8 L16 1 M0 8 L16 8 M0 8 L16 15" stroke="${col}" stroke-width="2" fill="none"/></marker>
<marker id="one-${id}" viewBox="0 0 16 16" refX="16" refY="8" markerWidth="16" markerHeight="16" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M8 1 L8 15" stroke="${col}" stroke-width="2" fill="none"/></marker>`;
    })
    .join('\n');
}

const edges = FKS.map(([childId, col, parentId, o]) => {
  const child = T[childId];
  const parent = T[parentId];
  if (!child || !parent) throw new Error(`bad FK ${childId}.${col} -> ${parentId}`);
  // the line takes the colour of the table it points to (the "one" side)
  const color = DOMAINS[parent.domain].line;
  return { pts: edgePoints(child, col, parent, o ?? {}), color };
});

const maxX = Math.max(...TABLES.map((t) => t.x + t.w)) + 70;
const W = maxX;
const H = 1620;

function legend() {
  const o = [];
  let x = 40;
  const y = H - 40;
  for (const d of Object.values(DOMAINS)) {
    o.push(`<rect x="${x}" y="${y}" width="18" height="18" rx="4" fill="${d.head}"/>`);
    o.push(`<text x="${x + 26}" y="${y + 14}" font-size="15" fill="#334155">${esc(d.name)}</text>`);
    x += 50 + d.name.length * 7.4;
  }
  x += 30;
  o.push(`<text x="${x}" y="${y + 14}" font-size="15" fill="#64748B">one</text>`);
  o.push(`<path d="M${x + 34} ${y + 9} H${x + 70} M${x + 61} ${y + 1} V${y + 17}" stroke="#64748B" stroke-width="2"/>`);
  o.push(`<text x="${x + 86}" y="${y + 14}" font-size="15" fill="#64748B">many</text>`);
  o.push(`<path d="M${x + 128} ${y + 9} H${x + 164} M${x + 148} ${y + 9} L${x + 164} ${y + 1} M${x + 148} ${y + 9} L${x + 164} ${y + 17}" stroke="#64748B" stroke-width="2" fill="none"/>`);
  o.push(`<text x="${x + 180}" y="${y + 14}" font-size="15" fill="#64748B">· lines take the colour of the table they point to · created_at / updated_at not shown</text>`);
  return o.join('\n');
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}">
<defs>${markers(new Set(edges.map((e) => e.color)))}</defs>
<rect width="${W}" height="${H}" fill="#FFFFFF"/>
<text x="40" y="60" font-size="36" font-weight="700" fill="#0F172A">Summer v2 database</text>
<text x="40" y="96" font-size="18" fill="#64748B">PostgreSQL 17 · ${TABLES.length} tables · ${FKS.length} foreign keys</text>
${edges.map((e) => `<path d="${roundedPath(e.pts)}" fill="none" stroke="${e.color}" stroke-width="2" stroke-opacity="0.9" marker-start="url(#many-${e.color.slice(1)})" marker-end="url(#one-${e.color.slice(1)})"/>`).join('\n')}
${TABLES.map(renderTable).join('\n')}
${legend()}
</svg>`;

writeFileSync(join(OUT, 'summer-v2-db.svg'), svg);
console.log(`wrote summer-v2-db.svg (${W}x${H}, ${TABLES.length} tables, ${FKS.length} FKs)`);
