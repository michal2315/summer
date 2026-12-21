import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { FormOutline } from '@ant-design/icons-angular/icons';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule, NzIconService } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';
import { firstValueFrom } from 'rxjs';
import { UserService } from '../../../../core/auth/user.service';
import { FeedbackRecorderService } from '../../feedback-recorder.service';
import { SURVEY, SURVEY_ID, SURVEY_INTRO, SURVEY_TITLE, SurveyQuestion } from '../survey';

const DONE_KEY = 'pilotSurveyDone';

/**
 * Pilot week: a round button above the feedback button that opens the survey (questions in survey.ts).
 * For now always there, marked with a dot until answered; when and to whom to show it is still to be decided.
 */
@Component({
  selector: 'app-survey-button',
  imports: [FormsModule, NzButtonModule, NzIconModule, NzInputModule, NzModalModule, NzToolTipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './survey-button.component.html',
  styleUrl: './survey-button.component.scss',
})
export class SurveyButtonComponent {
  private readonly http = inject(HttpClient);
  private readonly message = inject(NzMessageService);
  private readonly router = inject(Router);
  private readonly users = inject(UserService);
  private readonly recorder = inject(FeedbackRecorderService);

  readonly title = SURVEY_TITLE;
  readonly intro = SURVEY_INTRO;
  readonly questions = SURVEY;
  readonly ratings = [1, 2, 3, 4, 5];
  readonly nps = Array.from({ length: 11 }, (_, i) => i);

  readonly open = signal(false);
  readonly sending = signal(false);
  readonly answers = signal<Record<string, unknown>>({});
  readonly done = signal(!!localStorage.getItem(DONE_KEY));
  /** Shown after a failed try to send: which required questions are still empty. */
  readonly showMissing = signal(false);

  readonly missing = computed(() => this.questions.filter((q) => q.required && this.isEmpty(this.answers()[q.id])).map((q) => q.id));

  constructor() {
    inject(NzIconService).addIcon(FormOutline);
  }

  value(q: SurveyQuestion): unknown {
    return this.answers()[q.id];
  }

  set(q: SurveyQuestion, value: unknown) {
    this.answers.update((a) => ({ ...a, [q.id]: a[q.id] === value && q.type !== 'text' ? undefined : value }));
  }

  toggle(q: SurveyQuestion, option: string) {
    const current = (this.answers()[q.id] as string[] | undefined) ?? [];
    const next = current.includes(option) ? current.filter((o) => o !== option) : [...current, option];
    this.answers.update((a) => ({ ...a, [q.id]: next }));
  }

  picked(q: SurveyQuestion, option: string): boolean {
    return ((this.answers()[q.id] as string[] | undefined) ?? []).includes(option);
  }

  async send() {
    if (this.missing().length) {
      this.showMissing.set(true);
      document.getElementById(`survey-q-${this.missing()[0]}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    this.sending.set(true);
    const a = this.answers();
    const answers = this.questions.map((q) => ({ id: q.id, type: q.type, question: q.text, options: q.options, value: this.isEmpty(a[q.id]) ? null : a[q.id] }));
    const user = this.users.user();
    const context = {
      route: this.router.url,
      user: user ? { id: user._id, fullName: user.fullName, department: user.department } : null,
      sessionSeconds: Math.round((Date.now() - this.recorder.loadedAt.getTime()) / 1000),
      viewport: { width: innerWidth, height: innerHeight },
    };
    try {
      await firstValueFrom(this.http.post('/api/feedback/survey', { survey: SURVEY_ID, answers, context }));
      localStorage.setItem(DONE_KEY, new Date().toISOString());
      this.done.set(true);
      this.message.success('תודה רבה על המילוי!');
      this.open.set(false);
      this.answers.set({});
      this.showMissing.set(false);
    } catch {
      // The error interceptor showed a toast; answers stay.
    } finally {
      this.sending.set(false);
    }
  }

  private isEmpty(v: unknown): boolean {
    return v == null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'string' && !v.trim());
  }
}
