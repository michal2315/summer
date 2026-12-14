import { ChildProcess, execSync, spawn, spawnSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { apiUrl, ARTIFACTS_DIR, CLIENT_DIR, CLIENT_DIST, config, DATA_DIR, E2E_DIR, SERVER_DIR, webUrl } from './config';

const SERVER_MAIN = resolve(SERVER_DIR, 'dist', 'main.js');
const SEED_CLI = resolve(SERVER_DIR, 'dist', 'database', 'cli', 'seed.js');
export const SERVER_LOG = resolve(ARTIFACTS_DIR, 'server.log');

/**
 * The server's environment for the run. Set explicitly so summer-server/.env (your dev settings) can't leak in:
 * DOTENV_CONFIG_PATH points dotenv at summer-e2e/.env.e2e instead (optional — put local overrides there).
 */
export function serverEnv(databaseUrl: string): NodeJS.ProcessEnv {
  return {
    ...process.env,
    DOTENV_CONFIG_PATH: resolve(E2E_DIR, '.env.e2e'),
    NODE_ENV: 'test',
    PORT: String(config.apiPort),
    DATABASE_URL: databaseUrl,
    DB_MIGRATE_ON_START: 'false',
    AUTH_PROVIDER: 'dev',
    DEV_TOKEN_SECRET: 'e2e-secret',
    DEV_LOGIN_USER: config.user,
    AUTH_CACHE_TTL_SECONDS: '0',
    PERMISSION_ADMIN_GROUPS: 'staff',
    UPLOAD_DIR: resolve(DATA_DIR, 'uploads'),
    APP_URL: webUrl(),
    // Never send mail from a test run.
    MAIL_TRANSPORT: 'log',
    MAIL_POLL_SECONDS: '0',
  };
}

/** `nest build` and `ng build`, unless E2E_SKIP_BUILD is set and both builds already exist. */
export function buildApps(): void {
  const build = (name: string, cwd: string, cmd: string, output: string) => {
    if (config.skipBuild && existsSync(output)) return;
    console.log(`[e2e] building ${name}…`);
    execSync(cmd, { cwd, stdio: 'inherit' });
  };
  build('server', SERVER_DIR, 'npx nest build', SERVER_MAIN);
  build('client', CLIENT_DIR, 'npx ng build', resolve(CLIENT_DIST, 'index.html'));
}

/** Migrate + wipe + load the deterministic seed (summer-server's own seed CLI, from its build). */
export function seedDatabase(env: NodeJS.ProcessEnv = process.env): void {
  const run = spawnSync(process.execPath, [SEED_CLI], { cwd: SERVER_DIR, env, encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`seeding failed:\n${run.stdout}\n${run.stderr}`);
}

export async function startServer(env: NodeJS.ProcessEnv): Promise<ChildProcess> {
  mkdirSync(ARTIFACTS_DIR, { recursive: true });
  const log = createWriteStream(SERVER_LOG);
  const child = spawn(process.execPath, [SERVER_MAIN], { cwd: SERVER_DIR, env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout!.pipe(log);
  child.stderr!.pipe(log);

  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) break;
    try {
      const res = await fetch(`${apiUrl()}/api/health`);
      if (res.ok) return child;
    } catch {
      /* not listening yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  child.kill();
  const tail = existsSync(SERVER_LOG) ? readFileSync(SERVER_LOG, 'utf8').split('\n').slice(-30).join('\n') : '';
  throw new Error(`the server did not become healthy (log: ${SERVER_LOG})\n${tail}`);
}
