import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { UserService } from '../../core/auth/user.service';
import { APP_CONFIG } from '../../core/config/app-config';
import { SILENT_ERRORS } from '../../core/http/http-context';
import { PreferencesService } from '../../core/preferences/preferences.service';
import { snapshotFeedback } from './feedback-context';
import { FeedbackRecorderService, Problem } from './feedback-recorder.service';

/**
 * Pilot week: sends the problems the recorder notices (errors, failed requests, rage and dead clicks) without the
 * user doing anything, each with the lead-up. The same problem is sent once per 5 minutes, and at most 50 per page
 * load, so a loop can't flood the table. Sending never shows a toast and never reports itself.
 */

const SAME_PROBLEM_MS = 5 * 60_000;
const MAX_PER_LOAD = 50;

/** Ids, numbers and quoted values vary between occurrences of one problem: strip them so they group. */
export function fingerprint(kind: string, key: string): string {
  const normal = key
    .split('\n')[0]
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    .replace(/\b[0-9a-f]{24}\b/gi, ':id')
    .replace(/\d+/g, '#')
    .replace(/\?.*$/, '')
    .slice(0, 300);
  return `${kind}: ${normal}`;
}

@Injectable({ providedIn: 'root' })
export class SignalsService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly recorder = inject(FeedbackRecorderService);
  private readonly users = inject(UserService);
  private readonly preferences = inject(PreferencesService);
  private readonly config = inject(APP_CONFIG);
  private readonly lastSent = new Map<string, number>();
  private sent = 0;
  private started = false;

  start() {
    if (this.started) return;
    this.started = true;
    this.recorder.problems.subscribe((p) => this.send(p));
  }

  private send(p: Problem) {
    try {
      const fp = fingerprint(p.kind, p.key);
      const now = Date.now();
      if (this.sent >= MAX_PER_LOAD || now - (this.lastSent.get(fp) ?? 0) < SAME_PROBLEM_MS) return;
      this.lastSent.set(fp, now);
      this.sent++;

      const s = snapshotFeedback({
        router: this.router,
        recorder: this.recorder,
        user: this.users.user(),
        preferences: this.preferences.all(),
        config: this.config,
        selection: '',
        focused: null,
      });
      // The lead-up, lighter than a bug report: no storage, shorter logs.
      const context = {
        capturedAt: s.capturedAt,
        sessionSeconds: s.sessionSeconds,
        route: s.route,
        build: s.build,
        user: s.user,
        screen: s.screen,
        detail: p.detail ?? null,
        console: s.console.slice(-20),
        requests: s.requests.slice(-15),
        clicks: s.clicks.slice(-15),
        navigations: s.navigations.slice(-10),
        presence: s.presence.slice(-10),
      };
      this.http
        .post('/api/feedback/signals', { kind: p.kind, fingerprint: fp, message: p.message.slice(0, 5_000), route: s.route.url, context }, { context: new HttpContext().set(SILENT_ERRORS, true) })
        .subscribe({ error: () => undefined });
    } catch {
      /* reporting must never break the app */
    }
  }
}
