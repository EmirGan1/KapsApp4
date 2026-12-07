import { getApiUrl, getAuthHeaders } from '../../utils/api';

/** Preserve Headers semantics; spreading getAuthHeaders() duplicates Authorization. */
export function kapChessRequestHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(getAuthHeaders(extra));
  if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  return headers;
}

export async function kapChessApiFetch(path: string, init?: RequestInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  const callerSignal = init?.signal;
  const abort = () => controller.abort();
  if (callerSignal?.aborted) abort();
  else callerSignal?.addEventListener('abort', abort, { once: true });
  try {
    const res = await fetch(getApiUrl(path), {
      ...init,
      headers: kapChessRequestHeaders(init?.headers),
      signal: controller.signal,
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      if (res.status === 401) throw new Error('Your KapsApp session is not authorized. Please sign in again and retry.');
      throw new Error(typeof body?.error === 'string' ? body.error : `KapChess request failed (${res.status}).`);
    }
    if (!res.headers.get('content-type')?.includes('application/json')) {
      throw new Error('KapChess API returned an unexpected response. Please update KapsApp and retry.');
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener('abort', abort);
  }
}
