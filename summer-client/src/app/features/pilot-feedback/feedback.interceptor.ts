import { HttpErrorResponse, HttpEventType, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { tap } from 'rxjs';
import { FeedbackRecorderService, stringify } from './feedback-recorder.service';
import { describeExchange } from './http-exchange';
import { ReactionsService } from './reactions/reactions.service';

/** Failures worth a report on their own: no response, a request the server rejected as malformed, too large, or a server error. */
const REPORTED = (status: number) => status <= 0 || status === 400 || status === 413 || status >= 500;

/**
 * Pilot week: logs every API call (method, url, status, time) and, for failures, the error and the request body;
 * reports serious failures as signals, with the whole request and response (headers, payload, body); offers successful key actions to the 👍/👎 reactions.
 */
export const feedbackInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.includes('api/') || req.url.includes('api/feedback')) return next(req);
  const recorder = inject(FeedbackRecorderService);
  const reactions = inject(ReactionsService);
  const started = performance.now();
  const base = () => ({ at: new Date().toISOString(), method: req.method, url: req.urlWithParams, ms: Math.round(performance.now() - started) });
  return next(req).pipe(
    tap({
      next: (e) => {
        if (e.type !== HttpEventType.Response) return;
        recorder.recordRequest({ ...base(), status: e.status });
        reactions.consider(req);
      },
      error: (err: unknown) => {
        const status = err instanceof HttpErrorResponse ? err.status : -1;
        const error = err instanceof HttpErrorResponse ? stringify(err.error ?? err.message) : stringify(err);
        const body = req.body;
        const requestBody = req.method !== 'GET' && body != null && !(body instanceof FormData) && !(body instanceof Blob) ? stringify(body) : undefined;
        const entry = { ...base(), status, error, requestBody };
        recorder.recordRequest(entry);
        if (REPORTED(status)) {
          const path = req.url.split('?')[0];
          void describeExchange(req, err, entry.at, entry.ms)
            .catch(() => entry)
            .then((request) =>
              recorder.problem({
                kind: 'http',
                message: `${req.method} ${path} → ${status <= 0 ? 'no response' : status}\n${error}`,
                key: `${req.method} ${path} ${status}`,
                detail: { request },
              }),
            );
        }
      },
    }),
  );
};
