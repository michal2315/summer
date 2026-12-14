import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { config, DATA_DIR } from './config';

export interface Database {
  url: string;
  stop(): Promise<void>;
}

/**
 * The database the run uses. With E2E_DATABASE_URL set, that server (a real PostgreSQL — the database must already
 * exist); otherwise a throwaway embedded PostgreSQL, wiped at the start of every run.
 *
 * Every test file that writes re-seeds, and seeding WIPES every application table. So an external database must be
 * a dedicated one: its name has to contain "test" or "e2e", or the run refuses to start.
 */
export async function startDatabase(): Promise<Database> {
  if (config.databaseUrl) {
    const name = decodeURIComponent(new URL(config.databaseUrl).pathname.slice(1));
    if (!/test|e2e/i.test(name)) {
      throw new Error(
        `E2E_DATABASE_URL points at database "${name}". The e2e run wipes it, so its name must contain "test" or "e2e".`,
      );
    }
    return { url: config.databaseUrl, stop: async () => {} };
  }

  const dir = resolve(DATA_DIR, 'pg');
  rmSync(dir, { recursive: true, force: true });
  // ESM-only package, and ts-jest compiles `import()` into `require()`: hide it from the compiler.
  const load = new Function('m', 'return import(m)') as (m: string) => Promise<typeof import('embedded-postgres', { with: { 'resolution-mode': 'import' } })>;
  const { default: EmbeddedPostgres } = await load('embedded-postgres');
  const pg = new EmbeddedPostgres({
    databaseDir: dir,
    user: 'postgres',
    password: 'postgres',
    port: config.dbPort,
    persistent: false,
    // Same as the dev/test databases: ICU for Unicode-aware ILIKE on every OS.
    initdbFlags: ['--encoding=UTF8', '--locale=C', '--locale-provider=icu', '--icu-locale=und'],
    onLog: () => {},
  });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('summer_e2e');
  return { url: `postgres://postgres:postgres@localhost:${config.dbPort}/summer_e2e`, stop: () => pg.stop() };
}
