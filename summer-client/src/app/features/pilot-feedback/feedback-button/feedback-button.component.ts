import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, ViewEncapsulation, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AimOutline, BugOutline, BulbOutline, QuestionCircleOutline } from '@ant-design/icons-angular/icons';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule, NzIconService } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';
import { firstValueFrom } from 'rxjs';
import { UserService } from '../../../core/auth/user.service';
import { APP_CONFIG } from '../../../core/config/app-config';
import { PreferencesService } from '../../../core/preferences/preferences.service';
import { AltKeyDirective } from '../../../shared/keyboard/alt-key.directive';
import { ElementDescription, describeElement } from '../element-describe';
import { shieldClicks } from '../click-shield';
import { pickElement } from '../element-picker';
import { FeedbackKind, FeedbackSnapshot, contextFor, problemCount, snapshotFeedback } from '../feedback-context';
import { FeedbackRecorderService } from '../feedback-recorder.service';
import { captureScreen } from '../screenshot';
import { SummyComponent, SummyMood } from '../../../shared/easter-eggs/summy/summy.component';

/**
 * Pilot-week feedback: a round button fixed in the corner of every page, and its form. Opening it takes a screenshot
 * (always sent, never shown) and a snapshot of the page; how much of the snapshot is sent depends on the kind (a bug
 * sends it all, an idea only the page). Summy heads the form and reacts to the kind. "Point at it" lets the user mark
 * the part of the screen they mean. Temporary.
 */
@Component({
  selector: 'app-feedback-button',
  imports: [FormsModule, NzButtonModule, NzIconModule, NzInputModule, NzModalModule, NzToolTipModule, AltKeyDirective, SummyComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The picker's outline and hint live on <body>, outside this component; its classes are all `feedback-` prefixed.
  encapsulation: ViewEncapsulation.None,
  templateUrl: './feedback-button.component.html',
  styleUrl: './feedback-button.component.scss',
})
export class FeedbackButtonComponent {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly recorder = inject(FeedbackRecorderService);
  private readonly users = inject(UserService);
  private readonly preferences = inject(PreferencesService);
  private readonly config = inject(APP_CONFIG);

  constructor() {
    // Registered here, not in icons.ts, so they leave with this folder.
    inject(NzIconService).addIcon(AimOutline, BugOutline, BulbOutline, QuestionCircleOutline);
    // Clicks on the button never reach the page, so an open dropdown stays open for the screenshot.
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const off = shieldClicks((t) => t instanceof Node && !!host.querySelector('.feedback-fab')?.contains(t), () => this.openForm());
    inject(DestroyRef).onDestroy(off);
  }

  readonly kinds: { value: FeedbackKind; label: string; icon: string; summy: SummyMood; title: string; placeholder: string; sends: string }[] = [
    {
      value: 'bug',
      label: 'תקלה',
      icon: 'bug',
      summy: 'detective',
      title: 'משהו לא עבד?',
      placeholder: 'מה עשיתם, מה קרה, ומה ציפיתם שיקרה?',
      sends: 'יצורפו פרטים טכניים (שגיאות, פניות לשרת והפעולות האחרונות) כדי שנוכל לשחזר את התקלה.',
    },
    {
      value: 'confusing',
      label: 'לא ברור',
      icon: 'question-circle',
      summy: 'confused',
      title: 'משהו מבלבל?',
      placeholder: 'מה היה לא ברור? איפה נתקעתם?',
      sends: 'יצורפו העמודים שעברתם בהם והפעולות האחרונות שלכם.',
    },
    { value: 'idea', label: 'רעיון', icon: 'bulb', summy: 'idea', title: 'יש לכם רעיון?', placeholder: 'מה הייתם רוצים ש-Summer יעשה?', sends: 'יצורפו העמוד שבו אתם נמצאים והחלק שסימנתם.' },
    { value: 'other', label: 'אחר', icon: 'message', summy: 'chatty', title: 'רוצים לספר לנו משהו?', placeholder: 'אנחנו מקשיבים…', sends: 'יצורפו העמוד שבו אתם נמצאים והחלק שסימנתם.' },
  ];

  readonly open = signal(false);
  /** Taking the screenshot (on open, and again after picking). */
  readonly capturing = signal(false);
  readonly kind = signal<FeedbackKind>('bug');
  readonly text = signal('');
  readonly picked = signal<ElementDescription | null>(null);
  /** Always sent with the message; not shown in the form. */
  private readonly screenshot = signal<string | null>(null);
  readonly sending = signal(false);
  /** After sending: Summy says thanks, then the form closes. */
  readonly thanked = signal(false);
  readonly showDetails = signal(false);
  private readonly snapshot = signal<FeedbackSnapshot | null>(null);

  readonly current = computed(() => this.kinds.find((k) => k.value === this.kind())!);
  readonly canSend = computed(() => !!this.text().trim() && !this.sending() && !this.capturing());
  readonly context = computed(() => {
    const s = this.snapshot();
    return s ? { picked: this.picked(), ...contextFor(this.kind(), s) } : null;
  });
  readonly details = computed(() => JSON.stringify({ ...this.context(), screenshot: !!this.screenshot() }, null, 2));
  readonly problems = computed(() => {
    const s = this.snapshot();
    return s && this.kind() === 'bug' ? problemCount(s) : 0;
  });

  async openForm() {
    if (this.capturing() || this.open()) return;
    // The shield keeps focus and selection where the user left them.
    const active = document.activeElement;
    const focused = active && active !== document.body && !active.closest('[data-feedback-hide]') ? describeElement(active) : null;
    const selection = window.getSelection()?.toString() ?? '';
    this.snapshot.set(
      snapshotFeedback({
        router: this.router,
        recorder: this.recorder,
        user: this.users.user(),
        preferences: this.preferences.all(),
        config: this.config,
        focused,
        selection,
      }),
    );
    this.capturing.set(true);
    this.screenshot.set(await captureScreen());
    this.capturing.set(false);
    this.open.set(true);
  }


  async pick() {
    this.open.set(false);
    // Let the modal close before the picker starts listening.
    await new Promise((r) => setTimeout(r, 300));
    const el = await pickElement();
    if (el) {
      this.picked.set(describeElement(el));
      // Retake the picture with the picked part outlined.
      this.capturing.set(true);
      const shot = await captureScreen(el.getBoundingClientRect());
      if (shot) this.screenshot.set(shot);
      this.capturing.set(false);
    }
    this.open.set(true);
  }

  close() {
    if (this.thanked()) this.reset();
    else this.open.set(false);
  }

  async send() {
    const context = this.context();
    if (!this.canSend() || !context) return;
    this.sending.set(true);
    try {
      await firstValueFrom(
        this.http.post('/api/feedback', {
          kind: this.kind(),
          message: this.text().trim(),
          route: context.route.url,
          context,
          screenshot: this.screenshot(),
        }),
      );
      this.thanked.set(true);
      setTimeout(() => this.reset(), 1_800);
    } catch {
      // The error interceptor already showed a toast; keep the text so nothing is lost.
    } finally {
      this.sending.set(false);
    }
  }

  private reset() {
    this.open.set(false);
    this.kind.set('bug');
    this.text.set('');
    this.picked.set(null);
    this.screenshot.set(null);
    this.thanked.set(false);
    this.showDetails.set(false);
    this.snapshot.set(null);
  }
}
