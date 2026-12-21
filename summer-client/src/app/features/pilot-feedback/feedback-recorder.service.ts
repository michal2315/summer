import { Injectable, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { watchClicks } from './click-signals';
import { describeElement } from './element-describe';

/**
 * Pilot-week feedback: keeps short rolling logs from app start, roughly what DevTools would show (console, network,
 * freezes) plus navigation and clicks, so a feedback message carries what led up to it.
 * Temporary — the whole features/pilot-feedback folder goes after the pilot.
 */

export interface RecordedRequest {
  at: string;
  method: string;
  url: string;
  status: number;
  ms: number;
  /** Failed calls only: the server's error body, and for writes the request body (both truncated). */
  error?: string;
  requestBody?: string;
}

export type ConsoleLevel = 'error' | 'warn' | 'info' | 'log' | 'debug' | 'uncaught' | 'unhandledrejection';

export interface RecordedConsole {
  at: string;
  level: ConsoleLevel;
  message: string;
}

/** A static file (script, style, image, font) that failed or was slow, from the browser's resource timing. */
export interface RecordedResource {
  at: string;
  url: string;
  type: string;
  status: number | null;
  ms: number;
}

/** The main thread was blocked: the UI froze for `ms`. */
export interface RecordedFreeze {
  at: string;
  url: string;
  ms: number;
}

export interface RecordedNavigation {
  at: string;
  url: string;
}

/** The user left (another tab or window, e.g. the old Summer) or came back: time away is not time on a page. */
export interface RecordedPresence {
  at: string;
  present: boolean;
}

export interface RecordedClick {
  at: string;
  url: string;
  target: string;
}

/** Something the app noticed by itself; SignalsService sends it (deduplicated, capped). */
export interface Problem {
  kind: 'error' | 'http' | 'rage-click' | 'dead-click';
  message: string;
  /** What makes two problems "the same one" (ids and numbers are stripped later). */
  key: string;
  detail?: Record<string, unknown>;
}

const LIMITS = { requests: 50, console: 100, resources: 30, freezes: 20, navigations: 30, clicks: 50, presence: 40 };
const SLOW_RESOURCE_MS = 3_000;
const FREEZE_MS = 200;
export const MAX_TEXT = 2_000;

export const truncate = (s: string, max = MAX_TEXT) => (s.length > max ? s.slice(0, max) + '…' : s);

/** Any value → readable text: errors keep their stack, objects become JSON. */
export function stringify(value: unknown, max = MAX_TEXT): string {
  if (value instanceof Error) return truncate(`${value.name}: ${value.message}${value.stack ? '\n' + value.stack : ''}`, max);
  if (typeof value === 'string') return truncate(value, max);
  try {
    return truncate(JSON.stringify(value) ?? String(value), max);
  } catch {
    return truncate(String(value), max);
  }
}

function push<T>(list: T[], item: T, limit: number) {
  list.push(item);
  if (list.length > limit) list.splice(0, list.length - limit);
}

const now = () => new Date().toISOString();

@Injectable({ providedIn: 'root' })
export class FeedbackRecorderService {
  private readonly router = inject(Router);
  private started = false;

  readonly loadedAt = new Date();
  readonly requests: RecordedRequest[] = [];
  readonly console: RecordedConsole[] = [];
  readonly resources: RecordedResource[] = [];
  readonly freezes: RecordedFreeze[] = [];
  readonly navigations: RecordedNavigation[] = [];
  readonly clicks: RecordedClick[] = [];
  readonly presence: RecordedPresence[] = [];
  readonly problems = new Subject<Problem>();

  start() {
    if (this.started) return;
    this.started = true;

    for (const level of ['error', 'warn', 'info', 'log', 'debug'] as const) {
      const original = console[level].bind(console);
      console[level] = (...args: unknown[]) => {
        this.recordConsole(level, args.map((a) => stringify(a, 1_000)).join(' '));
        // Angular's ErrorHandler logs caught errors as console.error('ERROR', error).
        const error = level === 'error' ? args.find((a) => a instanceof Error) : undefined;
        if (error) this.problem({ kind: 'error', message: stringify(error), key: `${error.name}: ${error.message}` });
        original(...args);
      };
    }
    window.addEventListener('error', (e) => {
      const message = stringify(e.error ?? `${e.message} @ ${e.filename}:${e.lineno}:${e.colno}`);
      this.recordConsole('uncaught', message);
      this.problem({ kind: 'error', message, key: e.message || message });
    });
    window.addEventListener('unhandledrejection', (e) => {
      const message = stringify(e.reason);
      this.recordConsole('unhandledrejection', message);
      this.problem({ kind: 'error', message, key: e.reason instanceof Error ? `${e.reason.name}: ${e.reason.message}` : message });
    });

    this.observe('resource', (entry) => {
      const r = entry as PerformanceResourceTiming & { responseStatus?: number };
      if (r.initiatorType === 'xmlhttprequest' || r.initiatorType === 'fetch') return; // API calls: the interceptor has them
      const status = r.responseStatus || null;
      if ((status ?? 0) < 400 && r.duration < SLOW_RESOURCE_MS) return;
      push(this.resources, { at: now(), url: r.name, type: r.initiatorType, status, ms: Math.round(r.duration) }, LIMITS.resources);
    });
    this.observe('longtask', (entry) => {
      if (entry.duration >= FREEZE_MS) push(this.freezes, { at: now(), url: this.router.url, ms: Math.round(entry.duration) }, LIMITS.freezes);
    });

    this.router.events.subscribe((e) => {
      if (e instanceof NavigationEnd) push(this.navigations, { at: now(), url: e.urlAfterRedirects }, LIMITS.navigations);
    });

    let present = document.visibilityState === 'visible' && document.hasFocus();
    const presence = () => {
      const isPresent = document.visibilityState === 'visible' && document.hasFocus();
      if (isPresent !== present) push(this.presence, { at: now(), present: (present = isPresent) }, LIMITS.presence);
    };
    document.addEventListener('visibilitychange', presence);
    window.addEventListener('blur', presence);
    window.addEventListener('focus', presence);

    document.addEventListener(
      'click',
      (e) => {
        const target = e.target instanceof Element ? e.target : null;
        if (!target || target.closest('[data-feedback-ignore]') || document.documentElement.classList.contains('feedback-picking')) return;
        push(this.clicks, { at: now(), url: this.router.url, target: describeElement(target).summary }, LIMITS.clicks);
      },
      { capture: true },
    );
    watchClicks((p) => this.problem(p));
  }

  recordRequest(r: RecordedRequest) {
    push(this.requests, r, LIMITS.requests);
  }

  problem(p: Problem) {
    this.problems.next(p);
  }

  private recordConsole(level: ConsoleLevel, message: string) {
    push(this.console, { at: now(), level, message }, LIMITS.console);
  }

  /** PerformanceObserver where the browser supports the entry type (longtask is Chromium-only); never throws. */
  private observe(type: string, each: (entry: PerformanceEntry) => void) {
    try {
      if (!PerformanceObserver.supportedEntryTypes?.includes(type)) return;
      new PerformanceObserver((list) => list.getEntries().forEach(each)).observe({ type, buffered: true });
    } catch {
      /* unsupported */
    }
  }
}
