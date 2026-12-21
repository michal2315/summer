import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output, signal } from '@angular/core';
import { format } from 'date-fns';
import { NzDividerModule } from 'ng-zorro-antd/divider';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { CardSkeletonComponent } from '../../../shared/components/card-skeleton/card-skeleton.component';
import { InViewDirective } from '../../../shared/components/in-view.directive';
import { LoadingQuipComponent } from '../../../shared/easter-eggs/loading-quip/loading-quip.component';
import { SummyComponent } from '../../../shared/easter-eggs/summy/summy.component';
import { RouterLink } from '@angular/router';
import { ISummary, ISummarySearch } from '../../../shared/models';
import { SummaryCardComponent } from '../summary-card/summary-card.component';
import { SummaryListStore } from '../summary-list.store';

interface Item {
  key: string;
  summary: ISummary;
  index: number;
}

interface Group {
  key: string;
  label: string | null;
  items: Item[];
}

/** What an empty, unfiltered list says — and optionally offers. */
export interface EmptyState {
  title: string;
  hint?: string;
  action?: { label: string; link: string[] };
}

@Component({
  selector: 'app-summary-list',
  imports: [NzButtonModule, NzCheckboxModule, NzDividerModule, NzIconModule, RouterLink, CardSkeletonComponent, InViewDirective, LoadingQuipComponent, SummaryCardComponent, SummyComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    tabindex: '0',
    role: 'feed',
    '[attr.aria-busy]': 'store.loading()',
    '(keydown.arrowdown)': 'move(1, $event)',
    '(keydown.arrowup)': 'move(-1, $event)',
    '(keydown.enter)': 'openFocused()',
  },
  templateUrl: './summary-list.component.html',
  styleUrl: './summary-list.component.scss',
})
export class SummaryListComponent {
  readonly store = inject(SummaryListStore);
  private readonly host = inject(ElementRef<HTMLElement>);

  readonly search = input<ISummarySearch | null>(null);
  readonly openId = input<string | null>(null);
  readonly toggle = output<ISummary>();
  /** A search or filter is applied — an empty result then offers to clear it. */
  readonly filtered = input(false);
  readonly empty = input<EmptyState>({ title: 'אין כאן עדיין תמציות' });
  readonly clearSearch = output<void>();

  readonly focusedIndex = signal(-1);
  /** Easter egg: a search that finds exactly one summary. */
  readonly directHit = computed(() => this.filtered() && !this.store.loading() && this.store.total() === 1);

  /** Group under an event-date divider only when sorted by event date — otherwise the dividers would be noise. */
  readonly groups = computed<Group[]>(() => {
    const list = this.store.summaries();
    const sort = this.search()?.sort ?? '-eventDate';
    const items = list.map((summary, index) => ({ key: summary._id, summary, index }));
    if (!sort.endsWith('eventDate')) return [{ key: 'all', label: null, items }];
    const groups: Group[] = [];
    for (const item of items) {
      const key = item.summary.eventDate ? format(new Date(item.summary.eventDate), 'dd/MM/yyyy') : 'ללא תאריך';
      const last = groups.at(-1);
      if (last?.key === key) last.items.push(item);
      else groups.push({ key, label: key, items: [item] });
    }
    return groups;
  });

  constructor() {
    // New result set → reset keyboard focus.
    effect(() => {
      this.store.version();
      this.focusedIndex.set(-1);
    });
  }

  move(delta: number, event: Event) {
    const count = this.store.summaries().length;
    if (!count) return;
    event.preventDefault();
    const next = Math.max(0, Math.min(count - 1, this.focusedIndex() + delta));
    this.focusedIndex.set(next);
    this.host.nativeElement.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    if (next >= count - 3) this.store.loadMore();
  }

  openFocused() {
    const s = this.store.summaries()[this.focusedIndex()];
    if (s) this.toggle.emit(s);
  }
}
