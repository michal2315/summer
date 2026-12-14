import { HttpClient, HttpContext } from '@angular/common/http';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, catchError, filter, fromEvent, merge, startWith, switchMap } from 'rxjs';
import { SILENT_ERRORS } from '../../core/http/http-context';
import { INotification } from '../models';

const BASE = '/api/notifications';

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly _items = signal<INotification[]>([]);
  private started = false;
  private readonly refresh$ = new Subject<void>();

  readonly items = this._items.asReadonly();
  private readonly _loaded = signal(false);
  /** The first fetch has answered (or failed). */
  readonly loaded = this._loaded.asReadonly();
  readonly unread = computed(() => this._items().filter((n) => !n.isViewed).length);

  /**
   * No polling: fetched once at start, again when the tab comes back into view, and whenever refresh() is called
   * (by whatever tells the client that something new arrived).
   */
  start(): void {
    if (this.started) return;
    this.started = true;
    const visible$ = fromEvent(document, 'visibilitychange').pipe(filter(() => !document.hidden));
    merge(visible$, this.refresh$)
      .pipe(
        startWith(null),
        switchMap(() =>
          this.http.get<INotification[]>(BASE, { context: new HttpContext().set(SILENT_ERRORS, true) }).pipe(
            catchError(() => {
              this._loaded.set(true);
              return EMPTY;
            }),
          ),
        ),
        filter(Array.isArray),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((items) => {
        this._items.set(items);
        this._loaded.set(true);
      });
  }

  /** Fetch the list again now. */
  refresh(): void {
    this.refresh$.next();
  }

  markViewed(id: string): void {
    this._items.update((items) => items.map((n) => (n._id === id ? { ...n, isViewed: true } : n)));
    this.http.put(`${BASE}/viewed/${id}`, {}).subscribe();
  }

  markAllViewed(): void {
    this._items.update((items) => items.map((n) => ({ ...n, isViewed: true })));
    this.http.put(`${BASE}/all-viewed`, {}).subscribe();
  }
}
