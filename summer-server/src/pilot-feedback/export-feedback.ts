import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { loadConfig } from '../config/app-config';
import { createDb } from '../database/client';

/**
 * Pilot-week feedback: writes every row of pilot_feedback to a folder, one JSON file and one screenshot per message,
 * plus index.csv, newest first. `npm run feedback:export [-- <dir>]` (default ./feedback-export). Temporary.
 */
async function main() {
  const out = resolve(process.argv[2] ?? 'feedback-export');
  await mkdir(out, { recursive: true });
  const { pool } = createDb(loadConfig().db.url, 1);
  try {
    const { rows } = await pool.query<{
      id: string;
      created_at: Date;
      kind: string;
      message: string;
      route: string;
      user_agent: string | null;
      context: Record<string, unknown>;
      screenshot: string | null;
      full_name: string | null;
    }>(
      `select f.*, u.full_name from pilot_feedback f left join users u on u.id = f.user_id order by f.created_at desc`,
    );
    const csv = ['created_at,kind,user,route,file,message'];
    const cell = (s: string) => `"${s.replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`;
    for (const r of rows) {
      const stamp = r.created_at.toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const base = `${stamp}_${r.kind}_${r.id.slice(0, 8)}`;
      const { screenshot, ...row } = r;
      await writeFile(join(out, `${base}.json`), JSON.stringify(row, null, 2));
      const image = screenshot && /^data:image\/(jpeg|png);base64,(.+)$/.exec(screenshot);
      if (image) await writeFile(join(out, `${base}.${image[1] === 'png' ? 'png' : 'jpg'}`), Buffer.from(image[2], 'base64'));
      csv.push([r.created_at.toISOString(), r.kind, cell(r.full_name ?? ''), cell(r.route), base, cell(r.message)].join(','));
    }
    // BOM so Excel opens the Hebrew correctly.
    await writeFile(join(out, 'index.csv'), '﻿' + csv.join('\r\n'));
    console.log(`[feedback:export] ${rows.length} messages → ${out}`);
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
