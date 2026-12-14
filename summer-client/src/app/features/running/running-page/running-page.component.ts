import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';
import { UserService } from '../../../core/auth/user.service';
import { AvatarComponent } from '../../../shared/components/avatar/avatar.component';
import { ContentTypeIconComponent } from '../../../shared/components/content-type-icon/content-type-icon.component';
import { SkeletonComponent } from '../../../shared/components/skeleton/skeleton.component';
import { ISummary, SummaryKind } from '../../../shared/models';
import { DateFormatPipe, RichHtmlPipe } from '../../../shared/pipes/pipes';
import { SummaryService } from '../../../shared/services/summary.service';
import { SumaroonService } from '../../../shared/services/sumaroon.service';
import { SummaryActionsService } from '../../summaries/summary-actions.service';
import { RunningBackService } from '../running-back';
import { SumaroonTimelineComponent } from '../sumaroon-timeline/sumaroon-timeline.component';

/** /running/:id — a running summary (תמצית רצף): its details in a side column, its sumaroons as a timeline beside it. ?add=1 opens a new sumaroon. */

@Component({
  selector: 'app-running-page',
  imports: [
    RouterLink,
    NzButtonModule,
    NzIconModule,
    NzTagModule,
    NzToolTipModule,
    AvatarComponent,
    ContentTypeIconComponent,
    SkeletonComponent,
    DateFormatPipe,
    RichHtmlPipe,
    SumaroonTimelineComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './running-page.component.html',
  styleUrl: './running-page.component.scss',
})
export class RunningPageComponent {
  private readonly service = inject(SummaryService);
  private readonly users = inject(UserService);
  private readonly router = inject(Router);
  private readonly backs = inject(RunningBackService);
  readonly actions = inject(SummaryActionsService);

  readonly id = input.required<string>();
  /** Shown inside the home page viewer: no back button. */
  readonly embedded = input(false);
  readonly running = signal<ISummary | null>(null);
  readonly isMine = computed(() => this.running()?.user._id === this.users.userId());
  readonly hasContent = computed(() => !!this.running()?.content.replace(/<[^>]+>/g, '').trim());
  private readonly params = toSignal(inject(ActivatedRoute).queryParams, { initialValue: {} as Record<string, string> });
  /** The page was opened to add a sumaroon. */
  readonly startAdding = computed(() => this.params()['add'] === '1');

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => {
        if (!this.embedded()) this.backs.remember(id);
        this.load(id);
      });
    });
    const destroyRef = inject(DestroyRef);
    // The running summary itself may be favourited or edited; sumaroons added or removed change its count.
    this.service.changed$.pipe(takeUntilDestroyed(destroyRef)).subscribe((s) => {
      if (s._id === this.id()) this.running.set({ ...this.running()!, ...s });
    });
    inject(SumaroonService)
      .changed$.pipe(takeUntilDestroyed(destroyRef))
      .subscribe((id) => {
        if (id === this.id()) this.load(id);
      });
    this.service.removed$.pipe(takeUntilDestroyed(destroyRef)).subscribe((id) => {
      // Deleted itself: leave (the hierarchy viewer handles its own tree refresh).
      if (id === this.id() && !this.embedded()) this.backs.back(id);
    });
  }

  private load(id: string) {
    this.service.get(id).subscribe({
      next: (s) => {
        // Not a running summary → its regular page.
        if (s.kind !== SummaryKind.Running) this.router.navigate(['/summaries', s._id], { replaceUrl: true });
        else this.running.set(s);
      },
      error: () => {
        if (!this.embedded()) this.router.navigate(['/not-found'], { skipLocationChange: true });
      },
    });
  }

  back(r: ISummary) {
    this.backs.back(r._id);
  }

  remove(r: ISummary) {
    this.actions.confirmDelete(r);
  }
}
