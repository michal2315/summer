import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { APP_CONFIG } from '../../core/config/app-config';
import { shieldClicks } from './click-shield';
import { describeElement } from './element-describe';
import { contextFor, snapshotFeedback } from './feedback-context';
import { FeedbackRecorderService } from './feedback-recorder.service';
import { captureScreen } from './screenshot';

describe('pilot feedback', () => {
  let host: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    host = document.createElement('div');
    host.innerHTML = '<app-summary-card><a href="/summaries/abc"><button aria-label="שמירה"><span class="icon">x</span></button></a></app-summary-card>';
    document.body.append(host);
  });

  afterEach(() => host.remove());

  it('describes the control a click landed in, with its component and link', () => {
    const d = describeElement(host.querySelector('.icon')!);
    expect(d.tag).toBe('button');
    expect(d.summary).toBe('button "שמירה" in app-summary-card');
    expect(d.href).toBe('/summaries/abc');
  });

  it('sends everything for a bug, only the page for an idea, and decodes tokens', () => {
    localStorage.setItem('tokenKey', JSON.stringify('dev.michal.c2lnbmF0dXJl'));
    const recorder = TestBed.inject(FeedbackRecorderService);
    recorder.recordRequest({ at: '', method: 'POST', url: '/api/summaries', status: 500, ms: 10, error: 'boom' });
    const snapshot = snapshotFeedback({
      router: TestBed.inject(Router),
      recorder,
      user: null,
      preferences: {},
      config: TestBed.inject(APP_CONFIG),
      selection: '',
      focused: null,
    });
    localStorage.removeItem('tokenKey');

    const bug = contextFor('bug', snapshot) as Record<string, unknown>;
    expect(bug['requests']).toEqual(snapshot.requests);
    expect(bug['problems']).toBe(1);
    expect(snapshot.storage.local['tokenKey']).toContain('dev.michal.c2lnbmF0dXJl\n↳ decoded:');
    expect(snapshot.storage.local['tokenKey']).toContain('"username": "michal"');

    const idea = contextFor('idea', snapshot) as Record<string, unknown>;
    expect(Object.keys(idea).sort()).toEqual(['build', 'capturedAt', 'route', 'selection', 'user']);
  });

  it('hides clicks on the feedback button from the page, so open dropdowns stay open', () => {
    const button = document.createElement('button');
    const other = document.createElement('button');
    host.append(button, other);
    const seenByOverlay: string[] = [];
    // What Angular CDK's outside-click dispatcher does: listen on <body> in the capture phase.
    const overlay = (e: Event) => seenByOverlay.push(`${e.type}:${e.target === button ? 'button' : 'other'}`);
    for (const t of ['pointerdown', 'mousedown', 'click']) document.body.addEventListener(t, overlay, true);
    let opened = 0;
    const off = shieldClicks((t) => t === button, () => opened++);

    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    button.dispatchEvent(down);
    button.click(); // what Alt+K does
    other.click();

    off();
    for (const t of ['pointerdown', 'mousedown', 'click']) document.body.removeEventListener(t, overlay, true);
    expect(opened).toBe(1);
    expect(down.defaultPrevented).toBeTrue(); // focus stays in the dropdown
    expect(seenByOverlay).toEqual(['click:other']);
  });

  it('takes a JPEG screenshot of the page', async () => {
    const shot = await captureScreen({ x: 0, y: 0, width: 50, height: 20 });
    expect(shot).toMatch(/^data:image\/jpeg;base64,/);
  });
});
