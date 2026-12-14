import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { Browser, BrowserContext, chromium, Page } from 'playwright';
import { ARTIFACTS_DIR, config } from './config';
import { seedDatabase } from './server';

declare global {
  // eslint-disable-next-line no-var
  var __E2E_TEST_FAILED__: boolean | undefined;
}

export interface App {
  /** A fresh page for the current test (own context: empty storage, so the app signs in from scratch). */
  readonly page: Page;
  /** Opens a route of the app, e.g. `goto('/summaries/new')`, and waits until the app shell is up. */
  goto(path?: string): Promise<void>;
  /** Uncaught errors thrown in the page during this test. Any of them fails the test in afterEach. */
  readonly pageErrors: Error[];
}

/**
 * Call once at the top of a test file (inside or outside a describe). Launches Chromium for the file and gives
 * every test its own context and page. By default the user has already seen the tour and the "what's new" popup;
 * `useApp({ firstVisit: true })` keeps them (to test them). On a failed test it saves `artifacts/<test>.png` and `artifacts/<test>.zip`
 * (open with `npx playwright show-trace artifacts/<test>.zip`: every step, DOM snapshot and network call).
 */
export function useApp(options: { firstVisit?: boolean } = {}): App {
  let browser: Browser;
  let context: BrowserContext;
  let page: Page;
  let pageErrors: Error[] = [];

  beforeAll(async () => {
    browser = await chromium.launch({ headless: !config.headed, slowMo: config.slowMo });
  });

  afterAll(async () => {
    await browser?.close();
  });

  beforeEach(async () => {
    context = await browser.newContext({
      baseURL: process.env.E2E_BASE_URL,
      locale: 'he-IL',
      timezoneId: 'Asia/Jerusalem',
      viewport: { width: 1440, height: 900 },
    });
    context.setDefaultTimeout(10_000);
    if (!options.firstVisit) {
      // A returning user: no welcome tour, no "new tour steps" nudge, no "what's new" popup.
      await context.addInitScript(() => {
        localStorage.setItem('tour.done', 'true');
        sessionStorage.setItem('tour.nudged', 'true');
      });
      await context.route('**/api/whats-new', (route) =>
        route.request().method() === 'GET' ? route.fulfill({ json: [] }) : route.continue(),
      );
    }
    await context.tracing.start({ screenshots: true, snapshots: true });
    page = await context.newPage();
    pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e));
  });

  afterEach(async () => {
    const failed = globalThis.__E2E_TEST_FAILED__;
    if (failed) {
      mkdirSync(ARTIFACTS_DIR, { recursive: true });
      const name = (expect.getState().currentTestName ?? 'test').replace(/[^\w֐-׿-]+/g, '_').slice(0, 120);
      await page.screenshot({ path: resolve(ARTIFACTS_DIR, `${name}.png`), fullPage: true }).catch(() => {});
      await context.tracing.stop({ path: resolve(ARTIFACTS_DIR, `${name}.zip`) });
    } else {
      await context.tracing.stop();
    }
    await context.close();
    if (!failed && pageErrors.length) {
      throw new Error(`uncaught error(s) in the page:\n${pageErrors.map((e) => e.stack ?? e.message).join('\n')}`);
    }
  });

  return {
    get page() {
      return page;
    },
    get pageErrors() {
      return pageErrors;
    },
    async goto(path = '/') {
      await page.goto(path);
      // The shell renders once the auth guard has signed in and loaded the user.
      await page.locator('nz-layout.shell').waitFor();
    },
  };
}

/** Puts the database back to the deterministic seed. Call in `beforeAll` of any file that changes data. */
export function reseed(): void {
  seedDatabase(process.env);
}
