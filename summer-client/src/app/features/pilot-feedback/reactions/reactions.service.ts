import { HttpClient, HttpContext, HttpRequest } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { SILENT_ERRORS } from '../../../core/http/http-context';
import { FeedbackRecorderService } from '../feedback-recorder.service';
import { ReactionRule, matchRule } from './reaction-rules';

/**
 * Pilot week: decides when to ask 👍/👎 after a key action, so it's useful without being annoying:
 * - each action at most once a day, and searching only after the 3rd search of a session;
 * - nothing in the first 2 minutes of a session, then at least 15 minutes between questions, at most 3 a day;
 * - never over an open dialog (it's skipped, not queued);
 * - ignored twice in a row (left to fade out) → no more questions today.
 * Asked 1.5s after the action succeeded, so the page has settled. State lives in localStorage, per browser.
 * localStorage `pilotReactionsDebug = 1` lifts every limit (to try it out).
 */

const STATE_KEY = 'pilotReactions';
const DEBUG_KEY = 'pilotReactionsDebug';
const SETTLE_MS = 1_500;
const WARMUP_MS = 2 * 60_000;
const GAP_MS = 15 * 60_000;
const MAX_PER_DAY = 3;
const MAX_IGNORED = 2;
/** How long the card stays if the user doesn't touch it. */
export const AUTO_HIDE_MS = 12_000;

interface ReactionState {
  day: string;
  /** action → day it was last asked */
  asked: Record<string, string>;
  todayCount: number;
  lastAt: number;
  ignoredStreak: number;
}

const today = () => new Date().toISOString().slice(0, 10);

export interface ReactionPrompt {
  action: string;
  question: string;
  route: string;
}

@Injectable({ providedIn: 'root' })
export class ReactionsService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly recorder = inject(FeedbackRecorderService);
  private readonly counts = new Map<string, number>();

  /** The question showing now (ReactionCardComponent). */
  readonly prompt = signal<ReactionPrompt | null>(null);

  /** Called by the interceptor for every successful API call. */
  consider(req: HttpRequest<unknown>) {
    const rule = matchRule(req);
    if (!rule) return;
    const n = (this.counts.get(rule.action) ?? 0) + 1;
    this.counts.set(rule.action, n);
    if (n < (rule.after ?? 1)) return;
    setTimeout(() => this.maybeAsk(rule), SETTLE_MS);
  }

  answer(value: 1 | -1, comment: string | null) {
    const p = this.prompt();
    if (!p) return;
    this.save({ ...this.state(), ignoredStreak: 0 });
    this.http
      .post(
        '/api/feedback/reactions',
        { action: p.action, value, comment, route: p.route, context: { question: p.question, sessionSeconds: Math.round((Date.now() - this.recorder.loadedAt.getTime()) / 1000) } },
        { context: new HttpContext().set(SILENT_ERRORS, true) },
      )
      .subscribe({ error: () => undefined });
  }

  /** Closed with ✕: not an answer, but not ignored either. */
  dismiss() {
    this.save({ ...this.state(), ignoredStreak: 0 });
    this.prompt.set(null);
  }

  /** Faded out untouched. */
  ignored() {
    const s = this.state();
    this.save({ ...s, ignoredStreak: s.ignoredStreak + 1 });
    this.prompt.set(null);
  }

  close() {
    this.prompt.set(null);
  }

  private maybeAsk(rule: ReactionRule) {
    const s = this.state();
    const debug = localStorage.getItem(DEBUG_KEY) === '1';
    const dialogOpen = !!document.querySelector('.ant-modal-wrap:not([style*="display: none"]), .feedback-picking');
    if (this.prompt() || dialogOpen) return;
    if (!debug) {
      if (Date.now() - this.recorder.loadedAt.getTime() < WARMUP_MS) return;
      if (s.asked[rule.action] === s.day) return;
      if (s.todayCount >= MAX_PER_DAY || Date.now() - s.lastAt < GAP_MS || s.ignoredStreak >= MAX_IGNORED) return;
    }
    this.save({ ...s, asked: { ...s.asked, [rule.action]: s.day }, todayCount: s.todayCount + 1, lastAt: Date.now() });
    this.prompt.set({ action: rule.action, question: rule.question, route: this.router.url });
  }

  private state(): ReactionState {
    const fresh: ReactionState = { day: today(), asked: {}, todayCount: 0, lastAt: 0, ignoredStreak: 0 };
    try {
      const s = JSON.parse(localStorage.getItem(STATE_KEY) ?? 'null') as ReactionState | null;
      // A new day: counts reset, "asked" is kept (it is compared to the day).
      return s ? (s.day === fresh.day ? s : { ...fresh, asked: s.asked ?? {}, lastAt: s.lastAt ?? 0 }) : fresh;
    } catch {
      return fresh;
    }
  }

  private save(s: ReactionState) {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(s));
    } catch {
      /* storage unavailable */
    }
  }
}
