// Pilot feedback viewer. Everything from the database is shown as text (h() builds text nodes), never as HTML.
// "Handled" marks and notes live in this browser's localStorage: the viewer never writes to Summer's database.

const KIND_LABEL = { bug: 'Bug · תקלה', confusing: 'Confusing · לא ברור', idea: 'Idea · רעיון', other: 'Other · אחר' };
const REFRESH_MS = 30_000;

const state = {
  items: [],
  selected: null,
  kind: null,
  search: '',
  hideDone: localStorage.getItem('hideDone') === '1',
  details: new Map(),
  tab: 'console',
  /** feedback | errors | reactions | survey (pages.js) */
  page: 'feedback',
};
const handled = JSON.parse(localStorage.getItem('handled') ?? '{}');
const notes = JSON.parse(localStorage.getItem('notes') ?? '{}');

const $ = (id) => document.getElementById(id);

/** h('div', { class: 'x', onclick }, 'text', child) — strings become text nodes. */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

const fmtTime = (iso) => new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
function ago(iso) {
  const s = Math.round((Date.now() - new Date(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
/** Seconds before the feedback was opened: −12s, −3m. */
function rel(at, ref) {
  if (!at || !ref) return '';
  const s = Math.round((new Date(ref) - new Date(at)) / 1000);
  if (s < 60) return `−${s}s`;
  if (s < 3600) return `−${Math.floor(s / 60)}m`;
  return `−${(s / 3600).toFixed(1)}h`;
}
function shortUa(ua) {
  if (!ua) return '';
  const b = /Edg\/([\d]+)/.exec(ua) ? `Edge ${/Edg\/([\d]+)/.exec(ua)[1]}` : /Chrome\/([\d]+)/.exec(ua) ? `Chrome ${/Chrome\/([\d]+)/.exec(ua)[1]}` : /Firefox\/([\d]+)/.exec(ua) ? `Firefox ${/Firefox\/([\d]+)/.exec(ua)[1]}` : 'Other';
  const os = /Windows NT 10/.test(ua) ? 'Windows 10/11' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  return `${b}${os ? ' · ' + os : ''}`;
}
const json = (v) => JSON.stringify(v, null, 2);
const save = () => {
  localStorage.setItem('handled', JSON.stringify(handled));
  localStorage.setItem('notes', JSON.stringify(notes));
};

// ---------- data ----------

async function loadList() {
  try {
    const res = await fetch('/api/feedback');
    if (!res.ok) throw new Error((await res.json()).error ?? res.statusText);
    state.items = await res.json();
    $('updated').textContent = `updated ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
  } catch (e) {
    $('updated').textContent = `error: ${e.message}`;
  }
  renderCounts();
  renderList();
  if (state.selected) return;
  // #<id> opens that message (links you can keep); otherwise the newest.
  const linked = state.items.find((f) => f.id === location.hash.slice(1));
  if (linked ?? visible()[0]) select((linked ?? visible()[0]).id);
}

async function detail(id) {
  if (!state.details.has(id)) {
    const res = await fetch(`/api/feedback/${id}`);
    state.details.set(id, res.ok ? await res.json() : null);
  }
  return state.details.get(id);
}

function visible() {
  const q = state.search.trim().toLowerCase();
  return state.items.filter(
    (f) =>
      (!state.kind || f.kind === state.kind) &&
      (!state.hideDone || !handled[f.id] || f.id === state.selected) &&
      (!q || [f.message, f.full_name, f.department, f.route, f.picked, notes[f.id]].some((s) => s?.toLowerCase().includes(q))),
  );
}

// ---------- list ----------

function renderCounts() {
  const by = (k) => state.items.filter((f) => f.kind === k).length;
  const open = state.items.filter((f) => !handled[f.id]).length;
  const chip = (kind, label) =>
    h('button', { class: `count${state.kind === kind ? ' on' : ''}`, type: 'button', onclick: () => ((state.kind = kind), renderCounts(), renderList()) }, label);
  $('counts').replaceChildren(
    chip(null, `All ${state.items.length} · ${open} open`),
    ...['bug', 'confusing', 'idea', 'other'].map((k) => chip(k, `${k} ${by(k)}`)),
  );
}

function renderList() {
  const items = visible();
  $('list').replaceChildren(
    ...(items.length
      ? items.map((f) =>
          h(
            'div',
            { class: `item${f.id === state.selected ? ' selected' : ''}${handled[f.id] ? ' done' : ''}`, role: 'option', 'data-id': f.id, onclick: () => select(f.id) },
            h(
              'div',
              { class: 'item-head' },
              h('span', { class: `kind ${f.kind}` }, f.kind),
              h('span', { class: 'item-who' }, f.full_name ?? 'unknown'),
              h('span', { title: fmtTime(f.created_at) }, ago(f.created_at)),
              h('span', { class: 'icons' }, f.problems ? h('span', { class: 'err', title: 'errors / failed requests' }, `⚠ ${f.problems}`) : null, f.has_screenshot ? h('span', { title: 'screenshot' }, '📷') : null, notes[f.id] ? h('span', { title: 'has a note' }, '📝') : null, handled[f.id] ? h('span', { title: 'handled' }, '✓') : null),
            ),
            h('div', { class: 'item-msg', dir: 'auto' }, f.message),
            h('div', { class: 'item-route' }, f.route, f.picked ? ` · ${f.picked}` : ''),
          ),
        )
      : [h('div', { class: 'empty' }, state.items.length ? 'Nothing matches.' : 'No feedback yet.')]),
  );
}

// ---------- detail ----------

async function select(id) {
  state.selected = id;
  if (state.page === 'feedback') history.replaceState(null, '', `#${id}`);
  renderList();
  document.querySelector(`.item[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest' });
  const f = await detail(id);
  if (state.selected !== id) return;
  renderDetail(f);
}

function fact(k, v) {
  if (v == null || v === '' || (typeof v === 'object' && !(v instanceof Node) && !Object.keys(v).length)) return null;
  return h('div', { class: 'fact' }, h('div', { class: 'fact-k' }, k), h('div', { class: 'fact-v' }, typeof v === 'object' && !(v instanceof Node) ? h('code', {}, JSON.stringify(v)) : v));
}

function renderDetail(f) {
  const d = $('detail');
  if (!f) return d.replaceChildren(h('div', { class: 'empty' }, 'Could not load this message.'));
  const c = f.context ?? {};
  const b = c.browser ?? c.screen ?? {};
  const picked = c.picked;

  const toggleDone = () => {
    if (handled[f.id]) delete handled[f.id];
    else handled[f.id] = new Date().toISOString();
    save();
    renderCounts();
    renderList();
    renderDetail(f);
  };

  const note = h('textarea', { class: 'note', placeholder: 'Your notes (kept in this browser only)…', dir: 'auto' });
  note.value = notes[f.id] ?? '';
  note.addEventListener('input', () => {
    if (note.value.trim()) notes[f.id] = note.value;
    else delete notes[f.id];
    save();
  });

  const shotUrl = `/api/feedback/${f.id}/screenshot`;
  const shot = f.has_screenshot
    ? h('div', { class: 'shot' }, h('img', { src: shotUrl, alt: 'Screenshot', onclick: () => openLightbox(shotUrl) }))
    : h('div', { class: 'noshot' }, 'No screenshot');

  const facts = h(
    'div',
    { class: 'facts' },
    fact('Page', h('code', {}, c.route?.url ?? f.route)),
    fact('Title', c.route?.title),
    fact('Route', c.route?.pattern?.length ? c.route.pattern.join(' / ') : null),
    fact('Params', c.route?.params),
    fact('Query', c.route?.queryParams),
    fact('Marked', picked ? h('span', {}, picked.summary, picked.href ? h('div', {}, h('code', {}, picked.href)) : null, h('div', { class: 'd-sub' }, picked.cssPath)) : null),
    fact('Selected text', c.selection),
    fact('Focused', c.focused?.summary),
    fact('Department', f.department),
    fact('Build', c.build),
    fact('Session', c.sessionSeconds != null ? `${Math.round(c.sessionSeconds / 60)} min since the page loaded` : null),
    fact('Browser', shortUa(b.userAgent ?? f.user_agent)),
    fact('Window', b.viewport ? `${b.viewport.width}×${b.viewport.height} @${b.devicePixelRatio}x (screen ${b.screen?.width}×${b.screen?.height})` : null),
    fact('Network', b.connection ? `${b.online === false ? 'OFFLINE · ' : ''}${b.connection.effectiveType ?? ''} ${b.connection.downlinkMbps ?? '?'}Mbps rtt ${b.connection.rttMs ?? '?'}ms` : b.online === false ? 'OFFLINE' : null),
    fact('Memory', b.jsHeapMb ? `${b.jsHeapMb.used} / ${b.jsHeapMb.limit} MB JS heap · ${b.domNodes} DOM nodes · ${b.cpuCores ?? '?'} cores` : null),
    fact('Page load', c.pageLoad ? `${c.pageLoad.type} · DOM ready ${c.pageLoad.domContentLoadedMs}ms · load ${c.pageLoad.loadMs}ms · ${c.pageLoad.transferKb}KB` : null),
    fact('Preferences', c.preferences),
    fact('Features', c.features),
    fact('User time', c.localTime),
  );

  d.replaceChildren(
    h(
      'div',
      { class: 'd-head' },
      h('span', { class: `kind ${f.kind}` }, KIND_LABEL[f.kind] ?? f.kind),
      h('span', { class: 'd-who' }, f.full_name ?? 'unknown user'),
      h('span', { class: 'd-sub' }, `${fmtTime(f.created_at)} · ${ago(f.created_at)}`),
      h(
        'div',
        { class: 'd-actions' },
        h('button', { class: 'btn', type: 'button', onclick: () => navigator.clipboard.writeText(json({ ...f, id: f.id })) }, 'Copy JSON'),
        h('button', { class: `btn${handled[f.id] ? '' : ' primary'}`, type: 'button', onclick: toggleDone }, handled[f.id] ? 'Reopen' : 'Mark handled (H)'),
      ),
    ),
    h('div', { class: 'message', dir: 'auto' }, f.message),
    note,
    h('div', { class: 'cols' }, shot, facts),
    renderTabs(f),
  );
}

function renderTabs(f) {
  const c = f.context ?? {};
  const ref = c.capturedAt;
  const failed = (c.requests ?? []).filter((r) => r.status >= 400 || r.status <= 0).length;
  const consoleErrors = (c.console ?? []).filter((e) => ['error', 'uncaught', 'unhandledrejection'].includes(e.level)).length;
  const activity = buildActivity(c);
  const storageCount = c.storage ? Object.keys(c.storage.local ?? {}).length + Object.keys(c.storage.session ?? {}).length : 0;

  const tabs = [
    c.console && { id: 'console', label: 'Console', n: c.console.length, bad: consoleErrors },
    c.requests && { id: 'network', label: 'Network', n: c.requests.length, bad: failed },
    c.resources && { id: 'files', label: 'Files', n: c.resources.length, bad: c.resources.filter((r) => (r.status ?? 0) >= 400).length },
    c.freezes && { id: 'freezes', label: 'Freezes', n: c.freezes.length },
    activity.events.length && { id: 'activity', label: 'Activity', n: activity.events.length },
    c.storage && { id: 'storage', label: 'Storage', n: storageCount },
    { id: 'raw', label: 'Raw JSON' },
  ].filter(Boolean);
  if (!tabs.some((t) => t.id === state.tab)) state.tab = tabs[0].id;

  const none = (text) => h('div', { class: 'none' }, text);
  const table = (head, rows) => h('table', {}, h('tr', {}, ...head.map((x) => h('th', {}, x))), ...rows);
  const panels = {
    console: () =>
      c.console.length
        ? table(
            ['when', 'level', 'message'],
            c.console.map((e) =>
              h('tr', { class: ['error', 'uncaught', 'unhandledrejection'].includes(e.level) ? 'bad' : e.level === 'warn' ? 'warn' : '' }, h('td', { class: 'rel' }, rel(e.at, ref)), h('td', {}, h('span', { class: `level ${e.level}` }, e.level)), h('td', { class: 'mono' }, e.message.length > 300 ? h('details', {}, h('summary', {}, e.message.slice(0, 300) + '…'), h('pre', {}, e.message)) : e.message)),
            ),
          )
        : none('Console was clean.'),
    network: () =>
      c.requests.length
        ? table(
            ['when', 'status', 'method', 'url', 'ms'],
            c.requests.map((r) => {
              const bad = r.status >= 400 || r.status <= 0;
              return h(
                'tr',
                { class: bad ? 'bad' : r.ms > 3000 ? 'warn' : '' },
                h('td', { class: 'rel' }, rel(r.at, ref)),
                h('td', {}, r.status <= 0 ? 'no response' : r.status),
                h('td', {}, r.method),
                h('td', { class: 'mono' }, r.url, r.error || r.requestBody ? h('details', {}, h('summary', {}, 'details'), r.error ? h('pre', {}, 'error: ' + r.error) : null, r.requestBody ? h('pre', {}, 'sent: ' + r.requestBody) : null) : null),
                h('td', {}, r.ms),
              );
            }),
          )
        : none('No API calls recorded.'),
    files: () =>
      c.resources.length
        ? table(['when', 'status', 'type', 'url', 'ms'], c.resources.map((r) => h('tr', { class: (r.status ?? 0) >= 400 ? 'bad' : 'warn' }, h('td', { class: 'rel' }, rel(r.at, ref)), h('td', {}, r.status ?? '?'), h('td', {}, r.type), h('td', { class: 'mono' }, r.url), h('td', {}, r.ms))))
        : none('No failed or slow files.'),
    freezes: () => (c.freezes.length ? table(['when', 'blocked for', 'page'], c.freezes.map((x) => h('tr', { class: x.ms > 1000 ? 'bad' : 'warn' }, h('td', { class: 'rel' }, rel(x.at, ref)), h('td', {}, `${x.ms}ms`), h('td', { class: 'mono' }, x.url)))) : none('No UI freezes.')),
    activity: () =>
      h(
        'div',
        {},
        activity.pages.length
          ? h(
              'div',
              { class: 'per-page' },
              h('div', { class: 'per-page-title' }, 'Time per page (active, without time away)'),
              table(['page', 'time', 'visits', 'clicks'], activity.pages.map((p) => h('tr', {}, h('td', { class: 'mono' }, p.url), h('td', {}, dur(p.activeMs), p.awayMs ? h('span', { class: 'd-sub' }, `  +${dur(p.awayMs)} away`) : null), h('td', {}, p.visits), h('td', {}, p.clicks)))),
            )
          : null,
        table(
          ['when', '', 'what', 'how long'],
          activity.events.map((a) =>
            h(
              'tr',
              { class: a.what === 'away' ? 'warn' : '' },
              h('td', { class: 'rel' }, rel(a.at, ref)),
              h('td', {}, { page: '→ page', click: '• click', away: '⏸ away', back: '▶ back' }[a.what]),
              h('td', { class: 'mono' }, a.text, a.what === 'click' ? h('span', { class: 'd-sub' }, `  on ${a.url}`) : null),
              h('td', { class: 'dur' }, a.label),
            ),
          ),
        ),
      ),
    storage: () =>
      table(
        ['area', 'key', 'value'],
        ['local', 'session'].flatMap((area) => Object.entries(c.storage[area] ?? {}).map(([k, v]) => h('tr', {}, h('td', {}, area), h('td', { class: 'mono' }, k), h('td', { class: 'mono' }, v)))),
      ),
    raw: () => h('pre', { class: 'raw' }, json(f)),
  };

  const wrap = h('div', {});
  const draw = () =>
    wrap.replaceChildren(
      h('div', { class: 'tabs', role: 'tablist' }, ...tabs.map((t) => h('button', { class: `tab${t.id === state.tab ? ' on' : ''}`, type: 'button', role: 'tab', onclick: () => ((state.tab = t.id), draw()) }, t.label, t.n != null ? h('span', { class: `n${t.bad ? ' bad' : ''}` }, t.bad ? `${t.bad}/${t.n}` : t.n) : null))),
      h('div', { class: 'panel' }, panels[state.tab]()),
    );
  draw();
  return wrap;
}

/** 2m 05s, 4.2s */
function dur(ms) {
  if (ms == null || ms < 0) return '';
  if (ms < 10_000) return `${(ms / 1000).toFixed(1)}s`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
  return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`;
}

/**
 * Pages, clicks and time away in order, each with how long it lasted: a page until the next page (or until the form
 * opened), less any time the user spent in another tab or window; a click until the next thing they did.
 */
function buildActivity(c) {
  const end = c.capturedAt ? Date.parse(c.capturedAt) : Date.now();
  const t = (x) => Date.parse(x.at);
  const navs = (c.navigations ?? []).slice().sort((a, b) => t(a) - t(b));
  const clicks = (c.clicks ?? []).slice().sort((a, b) => t(a) - t(b));
  const presence = (c.presence ?? []).slice().sort((a, b) => t(a) - t(b));

  const away = [];
  for (let i = 0; i < presence.length; i++) {
    if (presence[i].present) continue;
    const back = presence.slice(i + 1).find((p) => p.present);
    away.push([t(presence[i]), back ? t(back) : end]);
  }
  const awayIn = (a, b) => away.reduce((sum, [s, e]) => sum + Math.max(0, Math.min(b, e) - Math.max(a, s)), 0);

  const events = [];
  const pages = new Map();
  navs.forEach((n, i) => {
    const from = t(n);
    const to = navs[i + 1] ? t(navs[i + 1]) : end;
    const awayMs = awayIn(from, to);
    const activeMs = to - from - awayMs;
    const p = pages.get(n.url) ?? { url: n.url, activeMs: 0, awayMs: 0, visits: 0, clicks: 0 };
    p.activeMs += activeMs;
    p.awayMs += awayMs;
    p.visits++;
    pages.set(n.url, p);
    events.push({ at: n.at, what: 'page', text: n.url, label: `${dur(activeMs)} on this page${awayMs ? ` (+${dur(awayMs)} away)` : ''}${navs[i + 1] ? '' : ', until feedback'}` });
  });
  for (const k of clicks) {
    pages.get(k.url) && pages.get(k.url).clicks++;
    events.push({ ...k, what: 'click', text: k.target });
  }
  for (const p of presence) events.push({ at: p.at, what: p.present ? 'back' : 'away', text: p.present ? 'came back to Summer' : 'left Summer (other tab or window)' });
  events.sort((a, b) => t(a) - t(b));

  // Clicks: time until the next thing the user did. Away: how long they were gone.
  events.forEach((e, i) => {
    if (e.what === 'click') {
      const next = events.slice(i + 1).find((x) => x.what !== 'back');
      e.label = next ? `then ${dur(t(next) - t(e) - awayIn(t(e), t(next)))}` : `then ${dur(end - t(e))} until feedback`;
    } else if (e.what === 'away') {
      const span = away.find(([s]) => s === t(e));
      e.label = span ? `away ${dur(span[1] - span[0])}` : '';
    }
  });
  return { events, pages: [...pages.values()].sort((a, b) => b.activeMs - a.activeMs) };
}

// ---------- chrome ----------

function openLightbox(src) {
  $('lightboxImg').src = src;
  $('lightbox').hidden = false;
}
$('lightbox').addEventListener('click', () => ($('lightbox').hidden = true));

$('search').addEventListener('input', (e) => {
  state.search = e.target.value;
  renderList();
});
$('hideDone').checked = state.hideDone;
$('hideDone').addEventListener('change', (e) => {
  state.hideDone = e.target.checked;
  localStorage.setItem('hideDone', state.hideDone ? '1' : '0');
  renderList();
});
$('refresh').addEventListener('click', () => (state.page === 'feedback' ? loadList() : refreshPage()));

document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea')) return;
  if (e.key === 'Escape') $('lightbox').hidden = true;
  if (state.page !== 'feedback') return;
  const items = visible();
  const i = items.findIndex((f) => f.id === state.selected);
  if (e.key === 'ArrowDown' && items[i + 1]) (e.preventDefault(), select(items[i + 1].id));
  if (e.key === 'ArrowUp' && items[i - 1]) (e.preventDefault(), select(items[i - 1].id));
  if (e.key.toLowerCase() === 'h' && state.selected) document.querySelector('.d-actions .btn:last-child')?.click();
});

loadList();
setInterval(() => (state.page === 'feedback' ? loadList() : refreshPage()), REFRESH_MS);
