import { HttpErrorResponse, HttpHeaders, HttpRequest } from '@angular/common/http';
import { truncate } from './feedback-recorder.service';

/** Payloads and responses are kept whole up to this size: enough for any form, and a signal stays under the server's cap. */
export const MAX_BODY = 60_000;

/** A failed API call, everything needed to replay it: sent with the 'http' signal and shown in the viewer's Request panel. */
export interface HttpExchange {
  at: string;
  method: string;
  /** The app's address, so the viewer can rebuild the call as curl. */
  origin: string;
  url: string;
  ms: number;
  online: boolean;
  status: number;
  statusText: string;
  query: Record<string, string[]>;
  /** Exactly as sent, token and _id included (this interceptor runs after the auth one). */
  requestHeaders: Record<string, string>;
  requestBody: string | null;
  responseHeaders: Record<string, string>;
  responseBody: string | null;
}

function headers(h: HttpHeaders | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of h?.keys() ?? []) out[k] = h!.getAll(k)?.join(', ') ?? '';
  return out;
}

function text(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value === 'string') return truncate(value, MAX_BODY);
  try {
    return truncate(JSON.stringify(value, null, 2), MAX_BODY);
  } catch {
    return truncate(String(value), MAX_BODY);
  }
}

/** Files are listed by name, type and size; their bytes are not sent. */
function requestBody(body: unknown): string | null {
  if (body == null) return null;
  const file = (b: Blob) => ({ file: b instanceof File ? b.name : '(blob)', type: b.type, size: b.size });
  if (body instanceof FormData) {
    const fields: Record<string, unknown[]> = {};
    body.forEach((v, k) => (fields[k] ??= []).push(typeof v === 'string' ? v : file(v)));
    return text({ formData: fields });
  }
  if (body instanceof Blob) return text(file(body));
  if (body instanceof ArrayBuffer) return `(binary, ${body.byteLength} bytes)`;
  if (body instanceof URLSearchParams) return body.toString();
  return text(body);
}

/** The server's answer: a download that failed arrives as a Blob or ArrayBuffer, so it is read as text. */
async function responseBody(err: unknown): Promise<string | null> {
  if (!(err instanceof HttpErrorResponse)) return text(err instanceof Error ? `${err.name}: ${err.message}` : err);
  const body = err.error;
  try {
    if (body instanceof Blob) return text(await body.text());
    if (body instanceof ArrayBuffer) return text(new TextDecoder().decode(body));
  } catch {
    return '(could not read the response)';
  }
  if (body instanceof ProgressEvent) return `(no response: ${body.type})`;
  return text(body) ?? (err.status <= 0 ? null : err.message);
}

export async function describeExchange(req: HttpRequest<unknown>, err: unknown, at: string, ms: number): Promise<HttpExchange> {
  const res = err instanceof HttpErrorResponse ? err : null;
  const query: Record<string, string[]> = {};
  for (const k of req.params.keys()) query[k] = req.params.getAll(k) ?? [];
  const inUrl = req.url.split('?')[1];
  if (inUrl) new URLSearchParams(inUrl).forEach((v, k) => (query[k] ??= []).push(v));
  return {
    at,
    method: req.method,
    origin: location.origin,
    url: req.urlWithParams,
    ms,
    online: navigator.onLine,
    status: res?.status ?? -1,
    statusText: res?.statusText ?? '',
    query,
    requestHeaders: headers(req.headers),
    requestBody: requestBody(req.body),
    responseHeaders: headers(res?.headers),
    responseBody: await responseBody(err),
  };
}
