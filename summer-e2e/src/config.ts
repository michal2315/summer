import { resolve } from 'node:path';

/** Everything the e2e run can be tuned with, in one place. All of it comes from environment variables. */
export const ROOT = resolve(__dirname, '..', '..');
export const E2E_DIR = resolve(__dirname, '..');
export const SERVER_DIR = resolve(ROOT, 'summer-server');
export const CLIENT_DIR = resolve(ROOT, 'summer-client');
export const CLIENT_DIST = resolve(CLIENT_DIR, 'dist', 'summer-client', 'browser');
export const DATA_DIR = resolve(E2E_DIR, '.data');
/** Failure screenshots, traces and the server log. */
export const ARTIFACTS_DIR = resolve(E2E_DIR, 'artifacts');

const num = (name: string, fallback: number) => Number(process.env[name] || fallback);
const flag = (name: string) => ['1', 'true', 'yes'].includes((process.env[name] ?? '').toLowerCase());

export const config = {
  /** An existing PostgreSQL to run against instead of the embedded one. It is WIPED (see database.ts). */
  databaseUrl: process.env.E2E_DATABASE_URL ?? '',
  dbPort: num('E2E_DB_PORT', 5791),
  apiPort: num('E2E_API_PORT', 8791),
  webPort: num('E2E_WEB_PORT', 4791),
  /** Reuse the existing server/client builds (dist folders) instead of rebuilding them. */
  skipBuild: flag('E2E_SKIP_BUILD'),
  /** Show the browser window; E2E_SLOWMO=<ms> slows every action down so you can follow it. */
  headed: flag('E2E_HEADED'),
  slowMo: num('E2E_SLOWMO', 0),
  /** The user the app signs in as (any username from summer-server/src/database/seed/identities.ts). */
  user: process.env.E2E_USER || 'mgolan',
};

export const webUrl = () => `http://127.0.0.1:${config.webPort}`;
export const apiUrl = () => `http://127.0.0.1:${config.apiPort}`;
