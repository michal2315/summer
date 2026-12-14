import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';
import { Subscription } from 'rxjs';
import { SkeletonComponent } from '../../../../shared/components/skeleton/skeleton.component';
import { ISumaroon, ISummary } from '../../../../shared/models';
import { DateFormatPipe, PlainTextPipe } from '../../../../shared/pipes/pipes';
import { SumaroonService } from '../../../../shared/services/sumaroon.service';

/** The sumaroons (תמציתוניות) of a running summary, shown read-only inside its detail view; they are written on its page. */
@Component({
  selector: 'app-sumaroon-list',
  imports: [RouterLink, NzButtonModule, NzIconModule, NzToolTipModule, DateFormatPipe, PlainTextPipe, SkeletonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sumaroon-list.component.html',
  styleUrl: './sumaroon-list.component.scss',
})
export class SumaroonListComponent {
  private readonly service = inject(SumaroonService);

  readonly running = input.required<ISummary>();

  readonly items = signal<ISumaroon[]>([]);
  readonly loading = signal(false);
  private inflight?: Subscription;

  constructor() {
    effect(() => {
      this.running()._id;
      untracked(() => this.fetch());
    });
    this.service.changed$.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((id) => {
      if (id === this.running()._id) this.fetch();
    });
  }

  private fetch() {
    this.inflight?.unsubscribe();
    this.loading.set(true);
    this.inflight = this.service.list(this.running()._id).subscribe({
      next: (list) => {
        this.items.set(list);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }
}
