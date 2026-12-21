// Pilot viewer: the Errors & frustration, Reactions and Survey pages. Uses h(), $, state, fmtTime, ago, dur and
// renderTabs from app.js (loaded first). As there, everything from the database is shown as text.

const SIGNAL_KIND = { error: 'Error', http: 'Failed request', 'rage-click': 'Rage click', 'dead-click': 'Dead click' };
const SIGNAL_HINT = {
  error: 'JavaScript errors: uncaught, unhandled promises, and errors Angular caught',
  http: 'API calls with no response, 400, 413 or 5xx',
  'rage-click': '3+ fast clicks on one spot',
  'dead-click': 'a click on something clickable after which nothing changed for a second',
};
const ACTION_LABEL = {
  'create-summary': 'Create a summary',
  'edit-summary': 'Edit a summary',
  search: 'Search (3rd+ in a session)',
  export: 'Export (Excel / Word)',
  organize: 'Organize in folders',
  bulk: 'Bulk actions',
  running: 'Running summary',
  alert: 'Search alert',
  comment: 'Comment',
};

const pageState = { errorsKind: null, openFp: null, occurrence: null, reactionsFilter: 'all', surveyVersion: null };

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? res.statusText);
  return res.json();
}

function showPage(name) {
  state.page = name;
  for (const b of document.querySelectorAll('.nav-btn')) b.classList.toggle('on', b.dataset.page === name);
  const feedback = name === 'feedback';
  $('feedbackPage').hidden = !feedback;
  $('fbControls').hidden = !feedback;
  $('counts').hidden = !feedback;
  $('page').hidden = feedback;
  // Leave a #<id> link alone until app.js has opened it.
  if (!feedback) history.replaceState(null, '', `#${name}`);
  else if (state.selected) history.replaceState(null, '', `#${state.selected}`);
  if (!feedback) {
    $('page').replaceChildren(h('div', { class: 'empty' }, 'Loading…'));
    refreshPage();
  }
}

async function refreshPage() {
  const page = state.page;
  try {
    const view =
      page === 'errors' ? await renderErrors() : page === 'reactions' ? renderReactions(await getJson('/api/reactions')) : page === 'survey' ? renderSurvey(await getJson('/api/survey')) : null;
    if (view && state.page === page) {
      const scroll = $('page').scrollTop;
      $('page').replaceChildren(view);
      $('page').scrollTop = scroll;
    }
    $('updated').textContent = `updated ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
  } catch (e) {
    $('updated').textContent = `error: ${e.message}`;
  }
}

/** A labelled horizontal bar: label | bar | value. */
function bar(label, n, max, text = n) {
  return h('div', { class: 'bar-row' }, h('div', { class: 'bar-label', dir: 'auto' }, label), h('div', { class: 'bar-track' }, h('div', { class: 'bar-fill', style: `width:${max ? (100 * n) / max : 0}%` })), h('div', { class: 'bar-value' }, text));
}

// ---------- errors & frustration ----------

async function renderErrors() {
  const groups = await getJson('/api/signals');
  let occurrences = [];
  if (pageState.openFp) occurrences = await getJson(`/api/signals/occurrences?fingerprint=${encodeURIComponent(pageState.openFp)}`);

  const kinds = ['error', 'http', 'rage-click', 'dead-click'];
  const total = (k) => groups.filter((g) => !k || g.kind === k).reduce((n, g) => n + g.count, 0);
  const chip = (k) =>
    h(
      'button',
      { type: 'button', class: `stat${pageState.errorsKind === k ? ' on' : ''}`, title: k ? SIGNAL_HINT[k] : 'everything', onclick: () => ((pageState.errorsKind = pageState.errorsKind === k ? null : k), refreshPage()) },
      h('div', { class: 'stat-n' }, total(k)),
      h('div', { class: 'stat-l' }, k ? SIGNAL_KIND[k] : 'All', h('span', { class: 'd-sub' }, `  ${groups.filter((g) => !k || g.kind === k).length} distinct`)),
    );

  const shown = groups.filter((g) => !pageState.errorsKind || g.kind === pageState.errorsKind);
  const rows = [];
  for (const g of shown) {
    const open = g.fingerprint === pageState.openFp;
    rows.push(
      h(
        'tr',
        { class: `group${open ? ' open' : ''}`, onclick: () => ((pageState.openFp = open ? null : g.fingerprint), (pageState.occurrence = null), refreshPage()) },
        h('td', {}, h('span', { class: `sig ${g.kind}` }, SIGNAL_KIND[g.kind] ?? g.kind)),
        h('td', { class: 'mono' }, g.message.split('\n')[0]),
        h('td', { class: 'num' }, g.count),
        h('td', { class: 'num' }, g.users),
        h('td', { title: fmtTime(g.last_seen) }, ago(g.last_seen)),
        h('td', { title: fmtTime(g.first_seen) }, ago(g.first_seen)),
        h('td', { class: 'mono' }, g.route, g.routes > 1 ? h('span', { class: 'd-sub' }, ` +${g.routes - 1} more`) : null),
      ),
    );
    if (open) rows.push(h('tr', { class: 'expand' }, h('td', { colspan: 7 }, renderOccurrences(occurrences))));
  }

  return h(
    'div',
    { class: 'page-inner' },
    h('div', { class: 'stats' }, chip(null), ...kinds.map(chip)),
    shown.length
      ? h('table', { class: 'groups' }, h('tr', {}, ...['kind', 'problem', 'times', 'users', 'last', 'first', 'page'].map((x) => h('th', {}, x))), ...rows)
      : h('div', { class: 'empty' }, groups.length ? 'None of this kind.' : 'Nothing reported yet — good news.'),
  );
}

function renderOccurrences(list) {
  if (!list.length) return h('div', { class: 'none' }, 'Loading…');
  const current = list.find((o) => o.id === pageState.occurrence) ?? list[0];
  const c = current.context ?? {};
  const el = c.detail?.element;
  return h(
    'div',
    { class: 'occ' },
    h(
      'div',
      { class: 'occ-list' },
      ...list.map((o) =>
        h(
          'div',
          {
            class: `occ-item${o.id === current.id ? ' selected' : ''}`,
            onclick: (e) => {
              e.stopPropagation();
              pageState.occurrence = o.id;
              refreshPage();
            },
          },
          h('div', {}, h('span', { class: 'item-who' }, o.full_name ?? 'unknown'), h('span', { class: 'd-sub' }, `  ${ago(o.created_at)}`)),
          h('div', { class: 'd-sub mono' }, o.route),
        ),
      ),
    ),
    h(
      'div',
      { class: 'occ-detail', onclick: (e) => e.stopPropagation() },
      h('div', { class: 'd-sub' }, `${fmtTime(current.created_at)} · ${current.full_name ?? 'unknown'}${current.department ? ' · ' + current.department : ''} · build ${c.build ?? '?'}`),
      h('pre', { class: 'message mono-msg' }, current.message),
      el ? h('div', { class: 'facts' }, fact('Element', el.summary), fact('Component', el.components?.join(' › ')), fact('Link', el.href), fact('CSS path', el.cssPath)) : null,
      c.detail?.request ? renderRequest(c.detail.request) : null,
      renderTabs({ ...current, context: c }),
    ),
  );
}

// A failed request: what was sent and what came back. Older reports have only error and requestBody (cut at 2,000 chars).

function pretty(text) {
  if (text == null || text === '') return null;
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return String(text);
  }
}

const shellQuote = (v) => `'${String(v).replace(/'/g, "'\\''")}'`;

/** The call as curl; payloads that were files or form data can't be replayed, so they are left out. */
function asCurl(r) {
  const url = /^https?:/.test(r.url) ? r.url : `${r.origin ?? 'http://localhost'}${r.url.startsWith('/') ? '' : '/'}${r.url}`;
  const parts = [`curl -X ${r.method} ${shellQuote(url)}`];
  for (const [k, v] of Object.entries(r.requestHeaders ?? {})) parts.push(`-H ${shellQuote(`${k}: ${v}`)}`);
  const body = r.requestBody;
  if (body && !/^\s*\{\s*"(formData|file)"/.test(body)) {
    if (!Object.keys(r.requestHeaders ?? {}).some((k) => k.toLowerCase() === 'content-type')) parts.push(`-H 'content-type: application/json'`);
    parts.push(`--data-raw ${shellQuote(body)}`);
  }
  return parts.join(' \\\n  ');
}

function kvTable(obj) {
  const rows = Object.entries(obj ?? {});
  if (!rows.length) return null;
  return h('table', { class: 'kv' }, ...rows.map(([k, v]) => h('tr', {}, h('td', { class: 'kv-k' }, k), h('td', { class: 'mono' }, Array.isArray(v) ? v.join(', ') : String(v)))));
}

function reqSection(title, body, note) {
  if (body == null) return null;
  return h('details', { class: 'req-sec', open: true }, h('summary', {}, title, note ? h('span', { class: 'd-sub' }, `  ${note}`) : null), body);
}

function renderRequest(r) {
  const status = r.status <= 0 ? 'no response' : `${r.status}${r.statusText ? ' ' + r.statusText : ''}`;
  const payload = pretty(r.requestBody);
  const response = pretty(r.responseBody ?? r.error);
  const copied = (btn, text) => navigator.clipboard.writeText(text).then(() => ((btn.textContent = 'Copied'), setTimeout(() => (btn.textContent = btn.dataset.label), 1200)));
  const copyBtn = (label, text) => h('button', { type: 'button', class: 'btn', 'data-label': label, onclick: (e) => copied(e.currentTarget, text()) }, label);
  return h(
    'div',
    { class: 'req' },
    h(
      'div',
      { class: 'req-head' },
      h('span', { class: 'req-method' }, r.method),
      h('span', { class: 'req-url mono' }, r.url),
      h('span', { class: `req-status${r.status >= 500 || r.status <= 0 ? ' bad' : ''}` }, status),
      r.ms != null ? h('span', { class: 'd-sub' }, dur(r.ms)) : null,
      r.online === false ? h('span', { class: 'req-status bad' }, 'browser offline') : null,
      h('span', { class: 'spacer' }),
      r.requestHeaders ? copyBtn('Copy as curl', () => asCurl(r)) : null,
      payload ? copyBtn('Copy payload', () => payload) : null,
      response ? copyBtn('Copy response', () => response) : null,
    ),
    reqSection('Query parameters', kvTable(r.query)),
    reqSection('Request headers', kvTable(r.requestHeaders)),
    reqSection('Payload', payload ? h('pre', { class: 'req-body', dir: 'ltr' }, payload) : null, payload ? `${payload.length.toLocaleString()} chars` : null),
    !payload && r.method !== 'GET' ? h('div', { class: 'd-sub' }, 'No payload.') : null,
    reqSection('Response headers', kvTable(r.responseHeaders)),
    reqSection('Response', response ? h('pre', { class: 'req-body', dir: 'ltr' }, response) : h('div', { class: 'd-sub' }, 'Empty response.')),
    r.requestHeaders ? null : h('div', { class: 'd-sub' }, 'Reported before full request capture: headers missing, payload and response cut at 2,000 characters.'),
  );
}

// ---------- reactions ----------

function renderReactions(rows) {
  const actions = new Map();
  for (const r of rows) {
    const a = actions.get(r.action) ?? { action: r.action, question: r.question, up: 0, down: 0, comments: 0, last: r.created_at };
    r.value > 0 ? a.up++ : a.down++;
    if (r.comment) a.comments++;
    actions.set(r.action, a);
  }
  const up = rows.filter((r) => r.value > 0).length;
  const list = rows.filter((r) => (pageState.reactionsFilter === 'down' ? r.value < 0 : pageState.reactionsFilter === 'comments' ? !!r.comment : true));
  const filterBtn = (id, label) => h('button', { type: 'button', class: `btn${pageState.reactionsFilter === id ? ' primary' : ''}`, onclick: () => ((pageState.reactionsFilter = id), refreshPage()) }, label);

  return h(
    'div',
    { class: 'page-inner' },
    h(
      'div',
      { class: 'stats' },
      h('div', { class: 'stat' }, h('div', { class: 'stat-n' }, rows.length), h('div', { class: 'stat-l' }, 'reactions')),
      h('div', { class: 'stat' }, h('div', { class: 'stat-n good' }, `👍 ${up}`), h('div', { class: 'stat-l' }, 'liked')),
      h('div', { class: 'stat' }, h('div', { class: 'stat-n bad' }, `👎 ${rows.length - up}`), h('div', { class: 'stat-l' }, 'disliked')),
      h('div', { class: 'stat' }, h('div', { class: 'stat-n' }, rows.length ? `${Math.round((100 * up) / rows.length)}%` : '–'), h('div', { class: 'stat-l' }, 'positive')),
    ),
    rows.length
      ? h(
          'table',
          { class: 'groups' },
          h('tr', {}, ...['action', 'asked', '👍', '👎', 'liked', 'comments', 'last'].map((x) => h('th', {}, x))),
          ...[...actions.values()]
            .sort((a, b) => b.up + b.down - (a.up + a.down))
            .map((a) =>
              h(
                'tr',
                {},
                h('td', {}, ACTION_LABEL[a.action] ?? a.action),
                h('td', { dir: 'auto' }, a.question ?? ''),
                h('td', { class: 'num' }, a.up),
                h('td', { class: 'num' }, a.down),
                h('td', { class: 'meter' }, h('div', { class: 'split' }, h('div', { class: 'split-up', style: `width:${(100 * a.up) / (a.up + a.down)}%` }))),
                h('td', { class: 'num' }, a.comments),
                h('td', { title: fmtTime(a.last) }, ago(a.last)),
              ),
            ),
        )
      : h('div', { class: 'empty' }, 'No reactions yet. In the app, set localStorage pilotReactionsDebug = 1 to see the card on every key action.'),
    rows.length ? h('div', { class: 'section-head' }, h('span', { class: 'section-title' }, 'Recent'), filterBtn('all', 'All'), filterBtn('down', '👎 only'), filterBtn('comments', 'With comments')) : null,
    rows.length
      ? h(
          'table',
          { class: 'groups' },
          h('tr', {}, ...['when', 'who', 'action', '', 'comment', 'page'].map((x) => h('th', {}, x))),
          ...list.slice(0, 300).map((r) =>
            h(
              'tr',
              { class: r.value < 0 ? 'bad' : '' },
              h('td', { title: fmtTime(r.created_at) }, ago(r.created_at)),
              h('td', {}, r.full_name ?? 'unknown'),
              h('td', {}, ACTION_LABEL[r.action] ?? r.action),
              h('td', {}, r.value > 0 ? '👍' : '👎'),
              h('td', { dir: 'auto' }, r.comment ?? ''),
              h('td', { class: 'mono' }, r.route),
            ),
          ),
        )
      : null,
  );
}

// ---------- survey ----------

function renderSurvey(rows) {
  const versions = [...new Set(rows.map((r) => r.survey))];
  if (!versions.includes(pageState.surveyVersion)) pageState.surveyVersion = versions[0] ?? null;
  const responses = rows.filter((r) => r.survey === pageState.surveyVersion);
  if (!responses.length) return h('div', { class: 'page-inner' }, h('div', { class: 'empty' }, 'No survey answers yet.'));

  // Questions in the order of the newest response, with its wording.
  const questions = [];
  const byId = new Map();
  for (const r of responses)
    for (const a of r.answers) {
      if (!byId.has(a.id)) {
        byId.set(a.id, { ...a, values: [] });
        questions.push(byId.get(a.id));
      }
      if (a.value != null) byId.get(a.id).values.push({ value: a.value, who: r.full_name, at: r.created_at });
    }

  const card = (q) => {
    const n = q.values.length;
    const head = h('div', { class: 'q-head' }, h('div', { class: 'q-text', dir: 'auto' }, q.question), h('div', { class: 'd-sub' }, `${n} of ${responses.length} answered`));
    let body;
    if (q.type === 'rating' || q.type === 'nps') {
      const scale = q.type === 'rating' ? [1, 2, 3, 4, 5] : Array.from({ length: 11 }, (_, i) => i);
      const nums = q.values.map((v) => Number(v.value));
      const counts = scale.map((s) => nums.filter((x) => x === s).length);
      const avg = n ? nums.reduce((a, b) => a + b, 0) / n : 0;
      let headline = `${avg.toFixed(1)} / ${scale.at(-1)}`;
      if (q.type === 'nps' && n) {
        const promoters = nums.filter((x) => x >= 9).length;
        const detractors = nums.filter((x) => x <= 6).length;
        headline = `NPS ${Math.round((100 * (promoters - detractors)) / n)}  ·  ${promoters} promoters, ${detractors} detractors`;
      }
      body = h('div', {}, h('div', { class: 'big' }, n ? headline : '–'), ...scale.map((s, i) => bar(String(s), counts[i], Math.max(...counts))));
    } else if (q.type === 'choice' || q.type === 'multi') {
      const options = [...(q.options ?? [])];
      const flat = q.values.flatMap((v) => (Array.isArray(v.value) ? v.value : [v.value]));
      for (const v of flat) if (!options.includes(v)) options.push(v);
      const counts = options.map((o) => flat.filter((x) => x === o).length);
      body = h('div', {}, ...options.map((o, i) => bar(o, counts[i], Math.max(...counts, 1), n ? `${counts[i]} · ${Math.round((100 * counts[i]) / n)}%` : 0)));
    } else {
      body = n ? h('div', { class: 'texts' }, ...q.values.map((v) => h('div', { class: 'text-answer' }, h('div', { dir: 'auto' }, String(v.value)), h('div', { class: 'd-sub' }, `${v.who ?? 'unknown'} · ${ago(v.at)}`)))) : h('div', { class: 'd-sub' }, 'No answers.');
    }
    return h('div', { class: 'q-card' }, head, body);
  };

  return h(
    'div',
    { class: 'page-inner' },
    h(
      'div',
      { class: 'stats' },
      h('div', { class: 'stat' }, h('div', { class: 'stat-n' }, responses.length), h('div', { class: 'stat-l' }, 'responses')),
      h('div', { class: 'stat' }, h('div', { class: 'stat-n' }, new Set(responses.map((r) => r.full_name)).size), h('div', { class: 'stat-l' }, 'people')),
      versions.length > 1
        ? h('label', { class: 'stat' }, h('div', { class: 'stat-l' }, 'survey version'), h('select', { onchange: (e) => ((pageState.surveyVersion = e.target.value), refreshPage()) }, ...versions.map((v) => { const o = h('option', { value: v }, v); o.selected = v === pageState.surveyVersion; return o; })))
        : h('div', { class: 'stat' }, h('div', { class: 'stat-n small' }, pageState.surveyVersion), h('div', { class: 'stat-l' }, 'survey')),
    ),
    h('div', { class: 'q-grid' }, ...questions.map(card)),
    h('div', { class: 'section-head' }, h('span', { class: 'section-title' }, 'Each response')),
    ...responses.map((r) =>
      h(
        'details',
        { class: 'response' },
        h('summary', {}, h('bdi', { class: 'item-who' }, r.full_name ?? 'unknown'), ' ', h('bdi', { class: 'd-sub' }, r.department ?? ''), h('span', { class: 'd-sub' }, ` · ${fmtTime(r.created_at)}`)),
        ...r.answers.map((a) => h('div', { class: 'fact' }, h('div', { class: 'fact-k', dir: 'auto' }, a.question), h('div', { class: 'fact-v', dir: 'auto' }, a.value == null ? '—' : Array.isArray(a.value) ? a.value.join(', ') : String(a.value)))),
      ),
    ),
  );
}

// ---------- start ----------

for (const b of document.querySelectorAll('.nav-btn')) b.addEventListener('click', () => showPage(b.dataset.page));
showPage(['errors', 'reactions', 'survey'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'feedback');
