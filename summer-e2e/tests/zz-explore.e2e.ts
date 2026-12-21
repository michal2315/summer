import { writeFileSync } from 'node:fs';
import { useApp } from '../src/app';
const app = useApp();
it('explore', async () => {
  await app.goto('/summaries');
  await app.page.getByRole('article').first().waitFor();
  writeFileSync('artifacts/list.yml', await app.page.locator('body').ariaSnapshot());
  await app.goto('/summaries/new');
  await app.page.waitForTimeout(2000);
  writeFileSync('artifacts/new.yml', await app.page.locator('body').ariaSnapshot());
});
