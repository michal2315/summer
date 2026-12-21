import { HttpErrorResponse, HttpHeaders, HttpParams, HttpRequest } from '@angular/common/http';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { watchClicks } from './click-signals';
import { Problem } from './feedback-recorder.service';
import { matchRule } from './reactions/reaction-rules';
import { ReactionsService } from './reactions/reactions.service';
import { describeExchange } from './http-exchange';
import { fingerprint } from './signals.service';

describe('pilot signals and reactions', () => {
  it('groups the same problem whatever the ids and numbers', () => {
    const a = fingerprint('http', 'PUT /api/summary/3f2b8c1e-1111-4222-8333-444455556666/sumaroons 500');
    const b = fingerprint('http', 'PUT /api/summary/aaaaaaaa-bbbb-4ccc-8ddd-eeeeffff0000/sumaroons 500');
    expect(a).toBe(b);
    expect(a).toBe('http: PUT /api/summary/:id/sumaroons #');
  });

  it('treats a search with text as a key action, but not the list loading or paging', () => {
    const search = (params: Record<string, string>) => new HttpRequest('GET', '/api/summary/user/u1', { params: new HttpParams({ fromObject: params }) });
    expect(matchRule(search({ text: 'avl' }))?.action).toBe('search');
    expect(matchRule(search({}))).toBeUndefined();
    expect(matchRule(search({ text: 'avl', skip: '20' }))).toBeUndefined();
    expect(matchRule(new HttpRequest('POST', '/api/summary', null))?.action).toBe('create-summary');
    expect(matchRule(new HttpRequest('POST', '/api/summary/download/excel', null))?.action).toBe('export');
    expect(matchRule(new HttpRequest('GET', '/api/labels'))).toBeUndefined();
  });

  describe('clicks', () => {
    let host: HTMLElement;
    const problems: Problem[] = [];

    beforeAll(() => watchClicks((p) => problems.push(p)));
    beforeEach(() => {
      problems.length = 0;
      host = document.createElement('div');
      document.body.append(host);
    });
    afterEach(() => host.remove());

    // Each test clicks in its own spot: rage detection remembers clicks across tests.
    const clickAt = (el: Element, x: number) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: 10 }));

    it('reports three fast clicks on one spot as a rage click', () => {
      const span = document.createElement('span');
      span.textContent = 'not a button';
      host.append(span);
      clickAt(span, 500);
      clickAt(span, 500);
      expect(problems.filter((p) => p.kind === 'rage-click').length).toBe(0);
      clickAt(span, 500);
      expect(problems.filter((p) => p.kind === 'rage-click').length).toBe(1);
    });

    // Real time: the listener was registered outside fakeAsync, so its timer runs on the real clock.
    it('reports a button that changes nothing, not one that does', async () => {
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      const dead = document.createElement('button');
      dead.textContent = 'dead';
      const alive = document.createElement('button');
      alive.textContent = 'alive';
      alive.addEventListener('click', () => (alive.textContent = 'clicked'));
      host.append(dead, alive);

      clickAt(dead, 100);
      await wait(1_100);
      clickAt(alive, 300);
      await wait(1_100);
      const dead_ = problems.filter((p) => p.kind === 'dead-click');
      expect(dead_.length).toBe(1);
      expect(dead_[0].message).toContain('dead');
    });
  });

  it('does not ask for a reaction in the first minutes of a session', fakeAsync(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    localStorage.removeItem('pilotReactionsDebug');
    localStorage.removeItem('pilotReactions');
    const reactions = TestBed.inject(ReactionsService);
    reactions.consider(new HttpRequest('POST', '/api/summary', null));
    tick(2_000);
    expect(reactions.prompt()).toBeNull();

    localStorage.setItem('pilotReactionsDebug', '1');
    reactions.consider(new HttpRequest('POST', '/api/summary', null));
    tick(2_000);
    expect(reactions.prompt()?.action).toBe('create-summary');
    localStorage.removeItem('pilotReactionsDebug');
    localStorage.removeItem('pilotReactions');
  }));

  it('keeps the whole failed request: query, headers, payload and the response', async () => {
    const req = new HttpRequest('POST', '/api/summary?draft=1', { title: 'x'.repeat(5_000) }, {
      headers: new HttpHeaders({ authorization: 'bearer t', _id: 'u1' }),
      params: new HttpParams().set('folder', 'f1'),
    });
    const err = new HttpErrorResponse({ status: 500, statusText: 'Internal Server Error', error: { message: 'boom', detail: 'y'.repeat(5_000) }, headers: new HttpHeaders({ 'x-request-id': 'r9' }) });
    const ex = await describeExchange(req, err, 'now', 12);
    expect(ex.status).toBe(500);
    expect(ex.query).toEqual({ folder: ['f1'], draft: ['1'] });
    expect(ex.requestHeaders).toEqual({ authorization: 'bearer t', _id: 'u1' });
    expect(JSON.parse(ex.requestBody!).title.length).toBe(5_000);
    expect(JSON.parse(ex.responseBody!).detail.length).toBe(5_000);
    expect(ex.responseHeaders['x-request-id']).toBe('r9');
  });

  it('reads a failed download as text and lists uploaded files without their bytes', async () => {
    const form = new FormData();
    form.append('name', 'a');
    form.append('file', new File(['abc'], 'doc.docx', { type: 'application/msword' }));
    const req = new HttpRequest('POST', '/api/pouch-formats/docx', form);
    const err = new HttpErrorResponse({ status: 413, error: new Blob(['{"message":"too big"}']) });
    const ex = await describeExchange(req, err, 'now', 1);
    expect(JSON.parse(ex.requestBody!)).toEqual({ formData: { name: ['a'], file: [{ file: 'doc.docx', type: 'application/msword', size: 3 }] } });
    expect(ex.responseBody).toBe('{"message":"too big"}');
  });
});
