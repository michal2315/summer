import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { UserService } from '../auth/user.service';
import { AUTH_RETRIED, SILENT_ERRORS } from './http-context';

const isApi = (url: string) => url.startsWith('/api/') || url.startsWith('api/');

/** Adds `authorization: bearer <token>` and the `_id` header (except on GET /api/user, which is what resolves it). */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!isApi(req.url)) return next(req);
  const token = inject(AuthService).token();
  const userId = inject(UserService).userId();
  let headers = req.headers;
  if (token) headers = headers.set('authorization', `bearer ${token}`);
  const isLoadUser = req.method === 'GET' && req.url.replace(/\/$/, '') === '/api/user';
  if (userId && !isLoadUser) headers = headers.set('_id', userId);
  return next(req.clone({ headers }));
};

const ERROR_TEXT: Record<number, string> = {
  0: 'אין חיבור לשרת',
  400: 'הבקשה אינה תקינה',
  403: 'אין לך הרשאה לפעולה זו',
  404: 'הפריט לא נמצא',
  409: 'הפריט כבר קיים',
  413: 'הקובץ גדול מדי',
};

/** Shown once: after it, every request would fail the same way. */
let sessionExpiredShown = false;

/**
 * Funnels 4xx/5xx into short Hebrew toasts. A 401 mid-session (the token expired) gets a fresh token and sends the
 * request again, quietly. It never reloads the page: that would throw away whatever the user is in the middle of.
 */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  if (!isApi(req.url)) return next(req);
  const message = inject(NzMessageService);
  const auth = inject(AuthService);

  const report = (err: HttpErrorResponse) => {
    if (req.context.get(SILENT_ERRORS)) return throwError(() => err);
    if (err.status === 401) {
      if (!sessionExpiredShown) {
        sessionExpiredShown = true;
        message.error('ההתחברות פגה. מה שכתבתם נשמר בדפדפן: רעננו את הדף כדי להתחבר מחדש ולהמשיך.', { nzDuration: 0 });
      }
    } else message.error(ERROR_TEXT[err.status] ?? 'אירעה שגיאה, נסו שוב מאוחר יותר');
    return throwError(() => err);
  };

  return next(req).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status !== 401 || req.context.get(AUTH_RETRIED)) return report(err);
      return auth.refreshToken().pipe(
        catchError(() => report(err)),
        switchMap((token) =>
          next(req.clone({ setHeaders: { authorization: `bearer ${token}` }, context: req.context.set(AUTH_RETRIED, true) })).pipe(catchError(report)),
        ),
      );
    }),
  );
};
