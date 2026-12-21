import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { AUTO_HIDE_MS, ReactionsService } from '../reactions.service';
import { SummyComponent } from '../../../../shared/easter-eggs/summy/summy.component';

/**
 * Pilot week: the small 👍/👎 card beside the feedback button, after a key action. Not a dialog: it doesn't block
 * anything and fades out by itself (hovering keeps it). A dislike asks, optionally, what was missing.
 */
@Component({
  selector: 'app-reaction-card',
  imports: [FormsModule, NzButtonModule, NzIconModule, NzInputModule, SummyComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reaction-card.component.html',
  styleUrl: './reaction-card.component.scss',
})
export class ReactionCardComponent {
  readonly reactions = inject(ReactionsService);
  readonly step = signal<'ask' | 'why' | 'thanks'>('ask');
  readonly comment = signal('');
  readonly hideMs = AUTO_HIDE_MS;
  private timer = 0;

  constructor() {
    effect(() => {
      if (this.reactions.prompt()) {
        this.step.set('ask');
        this.comment.set('');
        this.startTimer();
      }
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  like() {
    this.reactions.answer(1, null);
    this.thank();
  }

  dislike() {
    clearTimeout(this.timer);
    this.step.set('why');
  }

  sendWhy(withComment: boolean) {
    this.reactions.answer(-1, withComment ? this.comment().trim() || null : null);
    this.thank();
  }

  close() {
    clearTimeout(this.timer);
    // Closing after 👎 still counts the 👎.
    if (this.step() === 'why') this.reactions.answer(-1, this.comment().trim() || null);
    this.reactions.dismiss();
  }

  /** Hovering pauses the fade-out. */
  hold(on: boolean) {
    if (this.step() !== 'ask') return;
    if (on) clearTimeout(this.timer);
    else this.startTimer();
  }

  private startTimer() {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.reactions.ignored(), AUTO_HIDE_MS);
  }

  private thank() {
    clearTimeout(this.timer);
    this.step.set('thanks');
    this.timer = window.setTimeout(() => this.reactions.close(), 1_600);
  }
}
