import 'dotenv/config';
import { readdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { isUuid } from '../../common/validation';
import { loadConfig } from '../../config/app-config';
import { createDb } from '../client';

/**
 * Removes attachment folders (UPLOAD_DIR/<summaryId>/) whose summary no longer exists, such as those of the sumaroons
 * migration 0027 deleted. Run it while nobody is saving a summary: a summary being created has its folder before its row.
 * `--dry-run` only lists them.
 */
async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const config = loadConfig();
  const root = resolve(config.files.uploadDir);
  const dirs = (await readdir(root, { withFileTypes: true }).catch(() => [])).filter((d) => d.isDirectory() && isUuid(d.name)).map((d) => d.name);
  const { pool } = createDb(config.db.url, 1);
  try {
    const existing = new Set<string>();
    if (dirs.length) {
      const { rows } = await pool.query<{ id: string }>('select id::text from summaries where id = any($1::uuid[])', [dirs]);
      rows.forEach((r) => existing.add(r.id));
    }
    const orphans = dirs.filter((d) => !existing.has(d.toLowerCase()));
    for (const d of orphans) {
      console.log(`[files:clean] ${dryRun ? 'would remove' : 'removing'} ${d}`);
      if (!dryRun) await rm(join(root, d), { recursive: true, force: true });
    }
    console.log(`[files:clean] ${orphans.length} of ${dirs.length} folders ${dryRun ? 'would be' : 'were'} removed`);
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
