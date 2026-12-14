import { HttpContextToken } from '@angular/common/http';

/** Set on a request to stop the error interceptor from toasting (caller handles the error itself). */
export const SILENT_ERRORS = new HttpContextToken<boolean>(() => false);

/** Set on a request already sent again with a fresh token after a 401 (and on the token request itself), so it isn't retried twice. */
export const AUTH_RETRIED = new HttpContextToken<boolean>(() => false);
