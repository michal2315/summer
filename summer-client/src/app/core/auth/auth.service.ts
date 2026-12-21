import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, finalize, map, of, shareReplay, tap } from 'rxjs';
import { AUTH_RETRIED, SILENT_ERRORS } from '../http/http-context';
import { StorageService } from '../storage/storage.service';

export const TOKEN_KEY = 'tokenKey';

/**
 * Signs in automatically: the token comes from the server's dev token endpoint, which issues one for its
 * default user (DEV_LOGIN_USER in summer-server/.env). No SSO, no login page.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly storage = inject(StorageService);
  /** The token request in flight, shared by every request that got a 401 at the same time. */
  private refreshing$: Observable<string> | null = null;

  token(): string | null {
    return this.storage.get<string>(TOKEN_KEY);
  }

  clearToken(): void {
    this.storage.remove(TOKEN_KEY);
  }

  /** The stored token, or a fresh one from the server. */
  ensureToken(): Observable<string> {
    const token = this.token();
    if (token) return of(token);
    return this.http.get<{ token: string }>('/api/auth/dev-token', { context: new HttpContext().set(SILENT_ERRORS, true).set(AUTH_RETRIED, true) }).pipe(
      map((res) => res.token),
      tap((t) => this.storage.set(TOKEN_KEY, t)),
    );
  }

  /** The stored token was refused (expired): drop it and get a new one, once for all the requests waiting on it. */
  refreshToken(): Observable<string> {
    if (!this.refreshing$) {
      this.clearToken();
      this.refreshing$ = this.ensureToken().pipe(
        finalize(() => (this.refreshing$ = null)),
        shareReplay(1),
      );
    }
    return this.refreshing$;
  }
}
