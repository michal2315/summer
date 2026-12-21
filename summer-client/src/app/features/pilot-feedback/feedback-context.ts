import { ActivatedRouteSnapshot, Router } from '@angular/router';
import { AppEnvironment } from '../../core/config/app-config';
import { IUser } from '../../shared/models';
import { ElementDescription } from './element-describe';
import { FeedbackRecorderService, truncate } from './feedback-recorder.service';

/**
 * Pilot-week feedback: everything the app knows when the form opens, and how much of it each kind of feedback sends.
 * A bug gets the full DevTools-like picture; a suggestion only needs where the user was.
 */

export type FeedbackKind = 'bug' | 'confusing' | 'idea' | 'other';

interface RouteInfo {
  url: string;
  title: string;
  /** Route params and query params merged across the active route tree: the ids of whatever is open. */
  params: Record<string, string>;
  queryParams: Record<string, string>;
  /** Route config paths from root to leaf, e.g. ['summaries', ':id']. */
  pattern: string[];
}

function routeInfo(router: Router): RouteInfo {
  const params: Record<string, string> = {};
  const pattern: string[] = [];
  const walk = (r: ActivatedRouteSnapshot | null) => {
    for (; r; r = r.firstChild) {
      Object.assign(params, r.params);
      if (r.routeConfig?.path) pattern.push(r.routeConfig.path);
      for (const child of r.children.slice(1)) walk(child); // named outlets
    }
  };
  const root = router.routerState.snapshot.root;
  walk(root);
  return { url: router.url, title: document.title, params, queryParams: { ...root.queryParams }, pattern };
}

/** The bundle file name (main-<hash>.js) tells which build the user was on. */
function buildId(): string | null {
  const main = [...document.scripts].map((s) => s.src).find((src) => /\/main[-.][^/]*\.js/.test(src));
  return main ? main.split('/').pop()! : null;
}

function screenInfo() {
  return {
    viewport: { width: window.innerWidth, height: window.innerHeight },
    screen: { width: screen.width, height: screen.height },
    devicePixelRatio: window.devicePixelRatio,
    userAgent: navigator.userAgent,
  };
}

function browserInfo() {
  const nav = navigator as Navigator & { connection?: { effectiveType?: string; downlink?: number; rtt?: number }; deviceMemory?: number };
  const memory = (performance as Performance & { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
  return {
    ...screenInfo(),
    language: navigator.language,
    platform: navigator.platform,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    online: navigator.onLine,
    connection: nav.connection ? { effectiveType: nav.connection.effectiveType, downlinkMbps: nav.connection.downlink, rttMs: nav.connection.rtt } : null,
    deviceMemoryGb: nav.deviceMemory ?? null,
    cpuCores: navigator.hardwareConcurrency ?? null,
    jsHeapMb: memory ? { used: Math.round(memory.usedJSHeapSize / 1e6), limit: Math.round(memory.jsHeapSizeLimit / 1e6) } : null,
    domNodes: document.getElementsByTagName('*').length,
  };
}

/** How the page first loaded (DevTools' Performance / Network summary). */
function pageLoad() {
  const n = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  if (!n) return null;
  return {
    type: n.type,
    domContentLoadedMs: Math.round(n.domContentLoadedEventEnd),
    loadMs: Math.round(n.loadEventEnd),
    transferKb: Math.round(n.transferSize / 1024),
  };
}

const SECRET = /token|auth|secret|password|session.?id|cookie|jwt/i;

/** base64url → text (JWT segments). */
function b64url(part: string): string {
  const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
  return new TextDecoder().decode(Uint8Array.from(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0)));
}

/**
 * A credential, raw and decoded: dev tokens (`dev.<username>.<hmac>`) show their username, JWTs their header and
 * claims with readable dates and whether they had expired. Raw on purpose (pilot only): rows hold live sign-ins.
 */
export function decodeSecret(stored: string): string {
  let value = stored;
  try {
    const parsed = JSON.parse(stored); // StorageService keeps JSON
    if (typeof parsed === 'string') value = parsed;
  } catch {
    /* stored as plain text */
  }
  if (!value) return '(empty)';
  const parts = value.split('.');
  let decoded: unknown = null;
  if (parts[0] === 'dev' && parts.length === 3) {
    decoded = { type: 'dev token', username: parts[1], signature: parts[2] };
  } else if (parts.length === 3) {
    try {
      const claims = JSON.parse(b64url(parts[1])) as Record<string, unknown>;
      const at = (s: unknown) => (typeof s === 'number' ? new Date(s * 1000).toISOString() : undefined);
      const exp = typeof claims['exp'] === 'number' ? claims['exp'] * 1000 : null;
      decoded = {
        type: 'JWT',
        header: JSON.parse(b64url(parts[0])),
        claims,
        issuedAt: at(claims['iat']),
        expiresAt: at(claims['exp']),
        expired: exp != null ? exp < Date.now() : undefined,
      };
    } catch {
      /* not a JWT */
    }
  }
  return `${value}
↳ decoded: ${decoded ? JSON.stringify(decoded, null, 2) : '(not a known token format)'}`;
}

/** Local and session storage (the Application tab); credentials raw and decoded. */
function storage() {
  const read = (area: Storage) => {
    const out: Record<string, string> = {};
    try {
      for (let i = 0; i < area.length; i++) {
        const key = area.key(i)!;
        const value = area.getItem(key) ?? '';
        out[key] = SECRET.test(key) ? decodeSecret(value) : truncate(value, 500);
      }
    } catch {
      /* storage unavailable */
    }
    return out;
  };
  return { local: read(localStorage), session: read(sessionStorage) };
}

export interface FeedbackSnapshotInput {
  router: Router;
  recorder: FeedbackRecorderService;
  user: IUser | null;
  preferences: object;
  config: AppEnvironment;
  /** Text the user had selected when opening the form. */
  selection: string;
  /** What had focus behind the form (a field the feedback may be about). */
  focused: ElementDescription | null;
}

/** Taken once, when the form opens: the logs keep moving while the user types. */
export function snapshotFeedback(i: FeedbackSnapshotInput) {
  const now = new Date();
  const r = i.recorder;
  return {
    capturedAt: now.toISOString(),
    localTime: now.toString(),
    sessionSeconds: Math.round((now.getTime() - r.loadedAt.getTime()) / 1000),
    route: routeInfo(i.router),
    build: buildId(),
    user: i.user ? { id: i.user._id, fullName: i.user.fullName, department: i.user.department } : null,
    preferences: i.preferences,
    features: i.config.features,
    selection: i.selection ? truncate(i.selection, 1_000) : null,
    focused: i.focused,
    screen: screenInfo(),
    browser: browserInfo(),
    pageLoad: pageLoad(),
    storage: storage(),
    console: [...r.console],
    requests: [...r.requests],
    resources: [...r.resources],
    freezes: [...r.freezes],
    navigations: [...r.navigations],
    presence: [...r.presence],
    clicks: [...r.clicks],
  };
}

export type FeedbackSnapshot = ReturnType<typeof snapshotFeedback>;

/** Problems in the logs: errors in the console, failed API calls and files. */
export function problemCount(s: FeedbackSnapshot): number {
  const errors = s.console.filter((c) => c.level === 'error' || c.level === 'uncaught' || c.level === 'unhandledrejection').length;
  const failed = s.requests.filter((r) => r.status >= 400 || r.status <= 0).length;
  return errors + failed + s.resources.filter((r) => (r.status ?? 0) >= 400).length;
}

/** What each kind sends. Whatever the kind, the user, the page and the marked element always go. */
export function contextFor(kind: FeedbackKind, s: FeedbackSnapshot) {
  const base = { capturedAt: s.capturedAt, route: s.route, build: s.build, user: s.user, selection: s.selection };
  switch (kind) {
    case 'bug':
      return { ...base, ...s, screen: undefined, problems: problemCount(s) };
    case 'confusing':
      // How the user got there and what the screen looked like, not the internals.
      return { ...base, screen: s.screen, preferences: s.preferences, features: s.features, focused: s.focused, navigations: s.navigations, clicks: s.clicks, presence: s.presence };
    default:
      return base;
  }
}
