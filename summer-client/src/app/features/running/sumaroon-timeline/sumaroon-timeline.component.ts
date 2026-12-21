import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { format, parseISO } from 'date-fns';
import { he } from 'date-fns/locale';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzModalService } from 'ng-zorro-antd/modal';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';
import { Subject, Subscription, debounceTime, distinctUntilChanged } from 'rxjs';
import { SkeletonComponent } from '../../../shared/components/skeleton/skeleton.component';
import { ISumaroon, ISummary, ISummarySearch, SearchType } from '../../../shared/models';
import { DateFormatPipe, RichHtmlPipe } from '../../../shared/pipes/pipes';
import { SumaroonService } from '../../../shared/services/sumaroon.service';
import { SumaroonEditorComponent } from '../sumaroon-editor/sumaroon-editor.component';

interface Step {
  sumaroon: ISumaroon;
  /** Position in the series (1 = earliest), whichever way the list is sorted; none while searching. */
  number: number | null;
}

interface Month {
  key: string;
  label: string;
  steps: Step[];
}

/**
 * A running summary's sumaroons as a vertical timeline, grouped by month: each row is the sumaroon itself (its date, its
 * content and its link). The running summary's editors add, edit and delete them here.
 */
@Component({
  selector: 'app-sumaroon-timeline',
  imports: [FormsModule, NzButtonModule, NzEmptyModule, NzIconModule, NzInputModule, NzToolTipModule, SkeletonComponent, DateFormatPipe, RichHtmlPipe, SumaroonEditorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sumaroon-timeline.component.html',
  styleUrl: './sumaroon-timeline.component.scss',
})
export class SumaroonTimelineComponent {
  private readonly service = inject(SumaroonService);
  private readonly modal = inject(NzModalService);

  readonly running = input.required<ISummary>();
  /** Open the "new sumaroon" form right away (e.g. /running/:id?add=1). */
  readonly startAdding = input(false);

  readonly T = SearchType;
  readonly sumaroons = signal<ISumaroon[]>([]);
  readonly loading = signal(true);
  readonly text = signal('');
  readonly order = signal<'asc' | 'desc'>('asc');
  readonly adding = signal(false);
  readonly editingId = signal<string | null>(null);
  /** The search, for highlighting the words it found. */
  readonly highlight = computed<ISummarySearch | null>(() => (this.text().trim() ? { text: this.text().trim() } : null));
  readonly canEdit = computed(() => this.running().canEdit);

  readonly months = computed<Month[]>(() => {
    const list = this.sumaroons();
    const searching = !!this.text().trim();
    const months: Month[] = [];
    list.forEach((sumaroon, index) => {
      const date = parseISO(sumaroon.date);
      const key = format(date, 'yyyy-MM');
      const number = searching ? null : this.order() === 'asc' ? index + 1 : list.length - index;
      const step: Step = { sumaroon, number };
      const last = months.at(-1);
      if (last?.key === key) last.steps.push(step);
      else months.push({ key, label: format(date, 'MMMM yyyy', { locale: he }), steps: [step] });
    });
    return months;
  });

  private readonly text$ = new Subject<string>();
  private inflight?: Subscription;

  constructor() {
    effect(() => {
      this.running()._id;
      untracked(() => this.load());
    });
    effect(() => {
      if (this.startAdding() && this.canEdit()) untracked(() => this.adding.set(true));
    });
    const destroyRef = inject(DestroyRef);
    this.text$.pipe(debounceTime(250), distinctUntilChanged(), takeUntilDestroyed(destroyRef)).subscribe((t) => {
      this.text.set(t);
      this.load();
    });
    // Added, edited or deleted from elsewhere (another tab of this page, the summary panel).
    this.service.changed$.pipe(takeUntilDestroyed(destroyRef)).subscribe((id) => {
      if (id === this.running()._id) this.load();
    });
  }

  onText(text: string) {
    this.text$.next(text);
  }

  toggleOrder() {
    this.order.update((o) => (o === 'asc' ? 'desc' : 'asc'));
    this.load();
  }

  startAdd() {
    this.editingId.set(null);
    this.adding.set(true);
  }

  edit(m: ISumaroon) {
    this.adding.set(false);
    this.editingId.set(m._id);
  }

  /** The service reloads the list after any change (changed$); the form just closes. */
  closeEditor() {
    this.adding.set(false);
    this.editingId.set(null);
  }

  remove(m: ISumaroon) {
    this.modal.confirm({
      nzTitle: 'למחוק את התמציתונית?',
      nzContent: `התמציתונית מ-${format(parseISO(m.date), 'dd/MM/yyyy')} תימחק מתמצית הרצף.`,
      nzOkText: 'מחיקה',
      nzOkDanger: true,
      nzCancelText: 'ביטול',
      nzOnOk: () => this.service.remove(this.running()._id, m._id).subscribe(),
    });
  }

  private load() {
    this.inflight?.unsubscribe();
    this.loading.set(true);
    this.inflight = this.service.list(this.running()._id, { text: this.text(), order: this.order() }).subscribe({
      next: (list) => {
        this.sumaroons.set(list);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }
}
