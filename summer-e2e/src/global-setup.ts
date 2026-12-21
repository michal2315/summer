import { mkdirSync, rmSync } from 'node:fs';
import { ARTIFACTS_DIR, webUrl } from './config';
import { startDatabase } from './database';
import { buildApps, seedDatabase, serverEnv, startServer } from './server';
import { startWebServer } from './web-server';

/** Once per run: build → database → seed → server → client. Torn down in global-teardown.ts. */
export default async function globalSetup(): Promise<void> {
  rmSync(ARTIFACTS_DIR, { recursive: true, force: true });
  mkdirSync(ARTIFACTS_DIR, { recursive: true });

  buildApps();
  const db = await startDatabase();
  const env = serverEnv(db.url);
  seedDatabase(env);
  const server = await startServer(env);
  const web = await startWebServer();

  // Test files read these (reseed() runs the seed CLI with this environment).
  Object.assign(process.env, env, { E2E_BASE_URL: webUrl() });
  globalThis.__SUMMER_E2E__ = { db, server, web };
  console.log(`[e2e] app on ${webUrl()}`);
}
