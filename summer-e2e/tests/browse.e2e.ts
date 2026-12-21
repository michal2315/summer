import { useApp } from '../src/app';

/** Read-only: the seeded data, browsed the way a user does. */
describe('browsing summaries', () => {
  const app = useApp();

  it('signs in on its own and lands on all summaries', async () => {
    await app.goto('/');
    await app.page.waitForURL('**/summaries');
    await app.page.getByRole('heading', { level: 1, name: 'כל התמציות' }).waitFor();
    await app.page.getByRole('article').first().waitFor();
    expect(await app.page.getByRole('article').count()).toBeGreaterThan(5);
  });

  it('opens a folder from the tree', async () => {
    await app.goto('/summaries');
    await app.page.getByRole('tree', { name: 'עץ התיקיות' }).getByRole('link', { name: 'שנה א׳', exact: true }).click();
    await app.page.waitForURL(/folderId=/);
    await app.page.getByRole('heading', { level: 1, name: 'שנה א׳' }).waitFor();
    await app.page.getByRole('article').first().waitFor();
  });

  it('finds summaries by a search term', async () => {
    await app.goto('/summaries');
    const search = app.page.getByRole('combobox', { name: 'חיפוש' });
    await search.fill('עצי AVL');
    await search.press('Enter');
    await app.page.waitForURL(/[?&]q=/);
    const titles = app.page.getByRole('article');
    await titles.first().waitFor();
    for (const title of await titles.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''))) {
      expect(title).toContain('AVL');
    }
  });

  it('opens a summary from its card', async () => {
    await app.goto('/summaries');
    const card = app.page.getByRole('article').first();
    const title = (await card.getAttribute('aria-label'))!;
    await card.getByRole('heading', { level: 3 }).click();
    await app.page.waitForURL(/summaryId=/);
    await app.page.getByRole('heading', { name: title }).first().waitFor();
  });
});
