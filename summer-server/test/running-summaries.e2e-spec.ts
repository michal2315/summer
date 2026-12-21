import { Harness, createHarness } from './harness';
import { Lookups, createSummary, lookups, summaryPayload } from './fixtures';

// Running summaries (תמצית רצף) and their sumaroons (תמציתוניות): a link, a date and content, under /summary/:id/sumaroons.
describe('running summaries and sumaroons', () => {
  let h: Harness;
  let l: Lookups;

  beforeAll(async () => {
    h = await createHarness();
    l = await lookups(h);
  });
  afterAll(() => h.close());

  const myId = async (username: string) => (await h.as(username).get('/user')).body._id as string;
  const search = async (username: string, query: string) => (await h.as(username).get(`/summary/user/${await myId(username)}?${query}`)).body;
  const update = (username: string, payload: object) => h.as(username).put('/summary').field('summary', JSON.stringify(payload));

  const running = (over: Record<string, unknown> = {}) =>
    summaryPayload(l, { kind: 'running', title: 'ספר 1 פרק 3', rangeStart: '2026-01-01', rangeEnd: '2026-01-31', labels: ['פרק 3'], ...over });
  const sumaroon = (over: Record<string, unknown> = {}) => ({ date: '2026-01-15', link: 'https://example.org/p', content: '<p>פסקה ראשונה</p>', ...over });
  const add = (username: string, runningId: string, over: Record<string, unknown> = {}) => h.as(username).post(`/summary/${runningId}/sumaroons`).send(sumaroon(over));
  const list = (username: string, runningId: string, query = '') => h.as(username).get(`/summary/${runningId}/sumaroons${query}`);
  const makeEditor = (runningId: string, username: string) =>
    h.sql(`insert into summary_editors (summary_id, user_id) select $1, id from users where username = $2`, [runningId, username]);

  it('a running summary needs a date range; it starts with no sumaroons', async () => {
    expect((await createSummary(h, 'mgolan', running({ rangeStart: null }))).status).toBe(400);
    expect((await createSummary(h, 'mgolan', running({ rangeStart: '2026-02-01' }))).status).toBe(400);
    const { status, body } = await createSummary(h, 'mgolan', running());
    expect(status).toBe(201);
    expect(body).toMatchObject({ kind: 'running', rangeStart: '2026-01-01', rangeEnd: '2026-01-31', sumaroonCount: 0, sumaroonPreview: [] });
    expect((await list('mgolan', body._id)).body).toEqual([]);
  });

  it('summaries are no longer created as sumaroons', async () => {
    const parent = (await createSummary(h, 'mgolan', running())).body;
    expect((await createSummary(h, 'mgolan', summaryPayload(l, { kind: 'sumaroon', parentId: parent._id, eventDate: '2026-01-15' }))).status).toBe(400);
  });

  it('a sumaroon is a date inside the range, a link and content', async () => {
    const parent = (await createSummary(h, 'mgolan', running())).body;
    await add('mgolan', parent._id, { date: '2026-02-01' }).expect(400);
    await add('mgolan', parent._id, { date: '2025-12-31' }).expect(400);
    await add('mgolan', parent._id, { date: undefined }).expect(400);
    await add('mgolan', parent._id, { link: 'ftp://example.org' }).expect(400);
    await add('mgolan', parent._id, { content: '<p> </p>' }).expect(400);

    const created = (await add('mgolan', parent._id, { date: '2026-01-31', content: '<p>שלום<script>x</script></p>' }).expect(201)).body;
    expect(created).toMatchObject({ runningSummaryId: parent._id, date: '2026-01-31', link: 'https://example.org/p', content: '<p>שלום</p>', user: { username: 'mgolan' } });
    expect(created).not.toHaveProperty('title');
    const noLink = (await add('mgolan', parent._id, { link: undefined, date: '2026-01-02' }).expect(201)).body;
    expect(noLink.link).toBe('');

    expect((await h.as('mgolan').get(`/summary/${parent._id}/false`)).body).toMatchObject({
      sumaroonCount: 2,
      sumaroonPreview: [
        { _id: noLink._id, date: '2026-01-02', text: 'פסקה ראשונה' },
        { _id: created._id, date: '2026-01-31', text: 'שלום' },
      ],
    });
  });

  it('a regular summary has no sumaroons', async () => {
    const plain = (await createSummary(h, 'mgolan', summaryPayload(l))).body;
    await add('mgolan', plain._id).expect(404);
    await list('mgolan', plain._id).expect(404);
  });

  it("only the running summary's editors add, edit and delete sumaroons; its viewers see them all", async () => {
    const parent = (await createSummary(h, 'mgolan', running())).body;
    // dlevi can see it (cs-faculty) but is not an editor; nmizrahi cannot see it at all.
    await add('dlevi', parent._id).expect(403);
    await add('nmizrahi', parent._id).expect(404);
    await list('nmizrahi', parent._id).expect(404);

    const mine = (await add('mgolan', parent._id).expect(201)).body;
    expect((await list('dlevi', parent._id).expect(200)).body.map((m: { _id: string }) => m._id)).toEqual([mine._id]);
    await h.as('dlevi').put(`/summary/${parent._id}/sumaroons/${mine._id}`).send(sumaroon({ content: '<p>לא שלי</p>' })).expect(403);
    await h.as('dlevi').delete(`/summary/${parent._id}/sumaroons/${mine._id}`).expect(403);

    // Made an editor, dlevi may change any of its sumaroons.
    await makeEditor(parent._id, 'dlevi');
    const theirs = (await add('dlevi', parent._id, { date: '2026-01-20' }).expect(201)).body;
    const edited = (await h.as('dlevi').put(`/summary/${parent._id}/sumaroons/${mine._id}`).send(sumaroon({ content: '<p>נערך</p>', link: '' })).expect(200)).body;
    expect(edited).toMatchObject({ _id: mine._id, content: '<p>נערך</p>', link: '', user: { username: 'mgolan' } });
    await h.as('mgolan').delete(`/summary/${parent._id}/sumaroons/${theirs._id}`).expect(200);
    await h.as('mgolan').delete(`/summary/${parent._id}/sumaroons/${theirs._id}`).expect(404);

    // A sumaroon is reached only through its own running summary.
    const other = (await createSummary(h, 'mgolan', running())).body;
    await h.as('mgolan').put(`/summary/${other._id}/sumaroons/${mine._id}`).send(sumaroon()).expect(404);
  });

  it("a sumaroon is visible exactly when its running summary is", async () => {
    const math = (await createSummary(h, 'mgolan', running({ permissions: [l.perm('math-faculty')] }))).body;
    await add('mgolan', math._id).expect(201);
    await list('dlevi', math._id).expect(404);
    expect((await list('yavraham', math._id).expect(200)).body).toHaveLength(1);
  });

  it('lists sumaroons by date, filters them by text, and search finds the running summary by their content', async () => {
    const parent = (await createSummary(h, 'mgolan', running())).body;
    const late = (await add('mgolan', parent._id, { date: '2026-01-20', content: '<p>מילה-ייחודית-לתמציתונית</p>' }).expect(201)).body;
    const early = (await add('mgolan', parent._id, { date: '2026-01-05', content: '<p>אחרת</p>' }).expect(201)).body;

    const ids = (r: { _id: string }[]) => r.map((m) => m._id);
    expect(ids((await list('mgolan', parent._id)).body)).toEqual([early._id, late._id]);
    expect(ids((await list('mgolan', parent._id, '?order=desc')).body)).toEqual([late._id, early._id]);
    expect(ids((await list('mgolan', parent._id, `?text=${encodeURIComponent('ייחודית')}`)).body)).toEqual([late._id]);

    const found = await search('mgolan', `text=${encodeURIComponent('מילה-ייחודית-לתמציתונית')}`);
    expect(found.summaries.map((s: { _id: string }) => s._id)).toEqual([parent._id]);
  });

  it('a running summary must keep covering its sumaroons; its kind is fixed', async () => {
    const parent = (await createSummary(h, 'mgolan', running())).body;
    await add('mgolan', parent._id, { date: '2026-01-20' }).expect(201);

    expect((await update('mgolan', { ...running(), id: parent._id, kind: 'summary', rangeStart: null, rangeEnd: null })).status).toBe(400);
    expect((await update('mgolan', { ...running({ rangeEnd: '2026-01-10' }), id: parent._id })).status).toBe(400);
    // The database refuses it too.
    await expect(h.sql(`update summaries set range_end = '2026-01-10' where id = $1`, [parent._id])).rejects.toThrow(/outside its range/);
    expect((await update('mgolan', { ...running({ rangeEnd: '2026-03-31', title: 'טווח מורחב' }), id: parent._id })).status).toBe(200);
  });

  it('deleting a running summary deletes its sumaroons', async () => {
    const parent = (await createSummary(h, 'mgolan', running())).body;
    await add('mgolan', parent._id).expect(201);
    await h.as('mgolan').delete('/summary').send({ id: parent._id }).expect(200);
    expect(await h.sql(`select 1 from sumaroons where running_summary_id = $1`, [parent._id])).toHaveLength(0);
  });

  it('an export of a running summary includes its sumaroons', async () => {
    const parent = (await createSummary(h, 'mgolan', running({ title: 'רצף לייצוא' }))).body;
    await add('mgolan', parent._id, { date: '2026-01-07', content: '<p>תוכן לייצוא</p>' }).expect(201);
    const data = (await h.as('mgolan').post('/summary/export/data').send({ summariesId: [parent._id] }).expect(201)).body;
    expect(data.summaries[0].sumaroons).toMatchObject([{ date: '2026-01-07', content: '<p>תוכן לייצוא</p>' }]);
  });

  it('the seed includes a running summary with three sumaroons', async () => {
    const res = await search('mgolan', 'kinds=running&limit=100');
    const seeded = res.summaries.find((s: { title: string }) => s.title.includes('פרק 3: עצי חיפוש'));
    expect(seeded).toMatchObject({ kind: 'running', sumaroonCount: 3 });
  });
});
