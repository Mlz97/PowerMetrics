import type { AnalysisSession, ExerciseType } from '../domain/types';
import { ApiError, apiErrorFrom, messageFor } from './errors';

// Same origin behind Caddy (/api is proxied to Spring); override for an API on another domain
const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '/api';

/** A request that hangs longer than this is reported as unreachable. */
export const REQUEST_TIMEOUT_MS = 20_000;
/**
 * An upload is cut off only after this long without progress: a 200 MB set on a weak gym uplink can take
 * well over 15 minutes in total, so a fixed total timeout would abort uploads that are working.
 */
export const UPLOAD_STALL_TIMEOUT_MS = 60_000;

const unreachable = () => new ApiError(messageFor(0, null, null), 0);
const abortError = (message: string) => new DOMException(message, 'AbortError');

/** A 2xx body that is not the JSON we expect (e.g. an HTML page from a proxy) is a server error, not a crash. */
function parseBody<T>(status: number, text: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError(messageFor(status, null, null), status);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const caller = init.signal ?? undefined;
  // Composed by hand: AbortSignal.any/timeout need Safari 17.4+, and many iPhones are older
  const controller = new AbortController();
  const onCallerAbort = () => controller.abort();
  if (caller?.aborted) throw abortError('Request cancelled');
  caller?.addEventListener('abort', onCallerAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;
  let text: string;
  try {
    // The pwr_cid cookie identifies this browser's sessions
    response = await fetch(`${API_BASE}${path}`, { credentials: 'include', ...init, signal: controller.signal });
    text = await response.text();
  } catch {
    // Only the caller's own cancellation stays an AbortError; a timeout or network failure is "unreachable"
    if (caller?.aborted) throw abortError('Request cancelled');
    throw unreachable();
  } finally {
    clearTimeout(timer);
    caller?.removeEventListener('abort', onCallerAbort);
  }
  if (!response.ok) {
    throw apiErrorFrom(response.status, text, response.headers.get('Retry-After'));
  }
  return parseBody<T>(response.status, text);
}

export const createSession = (exerciseType: ExerciseType, signal?: AbortSignal) =>
  request<AnalysisSession>('/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ exerciseType }),
    signal,
  });

export const listSessions = () => request<AnalysisSession[]>('/session');

export const getSession = (id: number, signal?: AbortSignal) =>
  request<AnalysisSession>(`/session/${id}`, { signal });

/** URL of the tracked video, served inline so a <video> element can stream it. */
export const processedVideoUrl = (sessionId: number) => `${API_BASE}/video/download/${sessionId}`;

export interface UploadParams {
  weightKg?: number | null;
  bodyWeightKg?: number | null;
  heightCm?: number | null;
}

/** Sends the video with XHR because fetch can't report upload progress. */
export function uploadVideo(
  sessionId: number,
  file: File,
  params: UploadParams,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<AnalysisSession> {
  const form = new FormData();
  form.append('file', file, file.name);
  for (const [key, value] of Object.entries(params)) {
    if (value != null) form.append(key, String(value));
  }

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError('Upload cancelled'));
      return;
    }
    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    let stalled = false;
    let stallTimer: ReturnType<typeof setTimeout> | undefined;
    const armStallTimer = () => {
      clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        stalled = true;
        xhr.abort();
      }, UPLOAD_STALL_TIMEOUT_MS);
    };
    xhr.open('POST', `${API_BASE}/session/${sessionId}/video`);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (event) => {
      armStallTimer();
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(parseBody<AnalysisSession>(xhr.status, xhr.responseText));
        } catch (error) {
          reject(error);
        }
      } else {
        reject(apiErrorFrom(xhr.status, xhr.responseText, xhr.getResponseHeader('Retry-After')));
      }
    };
    xhr.onerror = () => reject(unreachable());
    // A stall is reported like a lost connection; only the caller's own abort is a cancellation
    xhr.onabort = () => reject(stalled ? unreachable() : abortError('Upload cancelled'));
    xhr.onloadend = () => {
      clearTimeout(stallTimer);
      signal?.removeEventListener('abort', onAbort);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    xhr.send(form);
    armStallTimer();
  });
}
