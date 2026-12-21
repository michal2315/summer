// Pilot feedback viewer: a local, read-only window on Summer v2's pilot_feedback table.
// `npm start` → http://localhost:4321. Database: DATABASE_URL, else summer-server/.env, else the dev default.
// Listens on localhost only; every query runs in a read-only transaction. Temporary — delete this folder after the pilot.

import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const here = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 4321);

async function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    const env = await readFile(join(here, '..', 'summer-server', '.env'), 'utf8');
    const line = env.split(/\r?\n/).find((l) => /^\s*DATABASE_URL\s*=/.test(l));
    if (line) return line.split('=').slice(1).join('=').trim().replace(/^["']|["']$/g, '');
  } catch {
    /* no .env */
  }
  return 'postgres://postgres:postgres@localhost:5433/summer';
}

const url = await databaseUrl();
const pool = new pg.Pool({ connectionString: url, max: 3, options: '-c default_transaction_read_only=on' });

const LIST_SQL = `
  select f.id, f.created_at, f.kind, f.message, f.route, f.user_id,
         coalesce(u.full_name, f.context->'user'->>'fullName') as full_name,
         coalesce(u.department, f.context->'user'->>'department') as department,
         f.screenshot is not null as has_screenshot,
         (f.context->>'problems')::int as problems,
         f.context->'picked'->>'summary' as picked
  from pilot_feedback f left join users u on u.id = f.user_id
  order by f.created_at desc`;

const ONE_SQL = `
  select f.id, f.created_at, f.kind, f.message, f.route, f.user_agent, f.context, f.user_id,
         coalesce(u.full_name, f.context->'user'->>'fullName') as full_name,
         coalesce(u.department, f.context->'user'->>'department') as department,
         f.screenshot is not null as has_screenshot
  from pilot_feedback f left join users u on u.id = f.user_id
  where f.id = $1`;

const who = (alias) => `coalesce(u.full_name, ${alias}.context->'server'->>'fullName', ${alias}.context->'user'->>'fullName') as full_name,
         coalesce(u.department, ${alias}.context->'server'->>'department') as department`;

/** One row per problem (same fingerprint), newest first. */
const SIGNAL_GROUPS_SQL = `
  select s.fingerprint, s.kind, count(*)::int as count, count(distinct s.user_id)::int as users,
         min(s.created_at) as first_seen, max(s.created_at) as last_seen,
         (array_agg(s.message order by s.created_at desc))[1] as message,
         (array_agg(s.route order by s.created_at desc))[1] as route,
         count(distinct s.route)::int as routes
  from pilot_signals s
  group by s.fingerprint, s.kind
  order by max(s.created_at) desc`;

const SIGNAL_OCCURRENCES_SQL = `
  select s.id, s.created_at, s.kind, s.message, s.route, s.context, ${who('s')}
  from pilot_signals s left join users u on u.id = s.user_id
  where s.fingerprint = $1
  order by s.created_at desc
  limit 200`;

const REACTIONS_SQL = `
  select r.id, r.created_at, r.action, r.value, r.comment, r.route, r.context->>'question' as question, ${who('r')}
  from pilot_reactions r left join users u on u.id = r.user_id
  order by r.created_at desc
  limit 5000`;

const SURVEY_SQL = `
  select v.id, v.created_at, v.survey, v.answers, ${who('v')}
  from pilot_survey_responses v left join users u on u.id = v.user_id
  order by v.created_at desc`;

const UUID =/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/pages.js': ['pages.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/summy-pilot.svg': ['summy-pilot.svg', 'image/svg+xml'],
};

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

async function handle(req, res) {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (req.method !== 'GET') return send(res, 405, { error: 'read-only' });

  if (STATIC[pathname]) {
    const [file, type] = STATIC[pathname];
    return send(res, 200, await readFile(join(here, 'public', file)), type);
  }

  if (pathname === '/api/feedback') {
    const { rows } = await pool.query(LIST_SQL);
    return send(res, 200, rows);
  }

  if (pathname === '/api/signals') {
    const { rows } = await pool.query(SIGNAL_GROUPS_SQL);
    return send(res, 200, rows);
  }

  if (pathname === '/api/signals/occurrences') {
    const fp = new URL(req.url, 'http://localhost').searchParams.get('fingerprint') ?? '';
    const { rows } = await pool.query(SIGNAL_OCCURRENCES_SQL, [fp]);
    return send(res, 200, rows);
  }

  if (pathname === '/api/reactions') {
    const { rows } = await pool.query(REACTIONS_SQL);
    return send(res, 200, rows);
  }

  if (pathname === '/api/survey') {
    const { rows } = await pool.query(SURVEY_SQL);
    return send(res, 200, rows);
  }

  const one = /^\/api\/feedback\/([^/]+)(\/screenshot)?$/.exec(pathname);
  if (one && UUID.test(one[1])) {
    if (one[2]) {
      const { rows } = await pool.query('select screenshot from pilot_feedback where id = $1', [one[1]]);
      const m = rows[0]?.screenshot && /^data:(image\/(?:jpeg|png));base64,(.+)$/.exec(rows[0].screenshot);
      return m ? send(res, 200, Buffer.from(m[2], 'base64'), m[1]) : send(res, 404, { error: 'no screenshot' });
    }
    const { rows } = await pool.query(ONE_SQL, [one[1]]);
    return rows[0] ? send(res, 200, rows[0]) : send(res, 404, { error: 'not found' });
  }

  send(res, 404, { error: 'not found' });
}

createServer((req, res) =>
  handle(req, res).catch((e) => {
    console.error(e);
    send(res, 500, { error: e.message });
  }),
).listen(PORT, '127.0.0.1', () => {
  const where = url.replace(/\/\/([^:@/]+):[^@/]*@/, '//$1:***@');
  console.log(`[feedback-viewer] http://localhost:${PORT}  (reading ${where})`);
});
