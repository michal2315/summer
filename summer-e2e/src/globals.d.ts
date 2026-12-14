import type { ChildProcess } from 'node:child_process';
import type { Server } from 'node:http';
import type { Database } from './database';

declare global {
  // eslint-disable-next-line no-var
  var __SUMMER_E2E__: { db: Database; server: ChildProcess; web: Server } | undefined;
}
