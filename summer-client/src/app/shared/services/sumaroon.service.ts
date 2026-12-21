import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, Subject, tap } from 'rxjs';
import { ISumaroon, SumaroonPayload } from '../models';

/** A running summary's sumaroons: /api/summary/:id/sumaroons. */
@Injectable({ providedIn: 'root' })
export class SumaroonService {
  private readonly http = inject(HttpClient);

  /** Emits the running summary's id after a sumaroon of it is added, edited or deleted. */
  readonly changed$ = new Subject<string>();

  private base(runningId: string): string {
    return `/api/summary/${runningId}/sumaroons`;
  }

  /** By date; `text`: words that must all appear in the content or the link. */
  list(runningId: string, opts: { text?: string; order?: 'asc' | 'desc' } = {}): Observable<ISumaroon[]> {
    const params: Record<string, string> = { order: opts.order ?? 'asc' };
    if (opts.text?.trim()) params['text'] = opts.text.trim();
    return this.http.get<ISumaroon[]>(this.base(runningId), { params });
  }

  create(runningId: string, payload: SumaroonPayload): Observable<ISumaroon> {
    return this.http.post<ISumaroon>(this.base(runningId), payload).pipe(tap(() => this.changed$.next(runningId)));
  }

  update(runningId: string, id: string, payload: SumaroonPayload): Observable<ISumaroon> {
    return this.http.put<ISumaroon>(`${this.base(runningId)}/${id}`, payload).pipe(tap(() => this.changed$.next(runningId)));
  }

  remove(runningId: string, id: string): Observable<unknown> {
    return this.http.delete(`${this.base(runningId)}/${id}`).pipe(tap(() => this.changed$.next(runningId)));
  }
}
