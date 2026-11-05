import type { UploadParams } from '../api/client';
import { ApiError } from '../api/errors';
import { uploadProblem } from '../api/uploadRules';
import type { AnalysisSession, ExerciseType } from '../domain/types';

export const POLL_INTERVAL_MS = 2000;
export const ANALYSIS_TIMEOUT_MS = 10 * 60 * 1000;
/** Consecutive failed polls tolerated before giving up; the server keeps analyzing meanwhile. */
export const MAX_POLL_FAILURES = 3;

export const ANALYSIS_FAILED = 'The video analysis failed. Check the filming tips and try again.';
export const ANALYSIS_TOO_LONG = 'The analysis is taking too long. Try again later.';

/** What one analysis needs from the outside world; the real implementation is the API client. */
export interface AnalysisApi {
  readVideoDuration: (file: File) => Promise<number | null>;
  createSession: (exerciseType: ExerciseType, signal?: AbortSignal) => Promise<AnalysisSession>;
  uploadVideo: (
    sessionId: number,
    file: File,
    params: UploadParams,
    onProgress: (fraction: number) => void,
    signal?: AbortSignal,
  ) => Promise<AnalysisSession>;
  getSession: (id: number, signal?: AbortSignal) => Promise<AnalysisSession>;
}

export type AnalysisEvent = { type: 'progress'; fraction: number } | { type: 'analyzing' };

const cancelled = () => new DOMException('Cancelled', 'AbortError');

function throwIfAborted(signal: AbortSignal) {
  if (signal.aborted) throw cancelled();
}

/** Waits ms, or rejects with an AbortError as soon as the signal fires; never leaves a listener behind. */
export function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(cancelled());
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(cancelled());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** Network errors and 5xx are worth another poll; anything else (404, 409...) is final. */
const isTransient = (error: unknown) => error instanceof ApiError && (error.status === 0 || error.status >= 500);

/** Polls the session until FINISHED or ERROR, tolerating up to MAX_POLL_FAILURES transient failures in a row. */
export async function waitForAnalysis(api: AnalysisApi, sessionId: number, signal: AbortSignal): Promise<AnalysisSession> {
  const deadline = Date.now() + ANALYSIS_TIMEOUT_MS;
  let failures = 0;
  while (Date.now() < deadline) {
    throwIfAborted(signal);
    try {
      const session = await api.getSession(sessionId, signal);
      throwIfAborted(signal);
      failures = 0;
      if (session.state === 'FINISHED') return session;
      if (session.state === 'ERROR') throw new Error(ANALYSIS_FAILED);
    } catch (error) {
      if (signal.aborted) throw cancelled();
      if (!isTransient(error) || ++failures >= MAX_POLL_FAILURES) throw error;
    }
    await sleep(POLL_INTERVAL_MS, signal);
  }
  throw new Error(ANALYSIS_TOO_LONG);
}

/**
 * One analysis: validate → create session → upload → poll. Every await is followed by an abort check,
 * so a cancelled run rejects with an AbortError and never reports progress or a result.
 */
export async function runAnalysis(
  api: AnalysisApi,
  file: File,
  exerciseType: ExerciseType,
  params: UploadParams,
  signal: AbortSignal,
  onEvent: (event: AnalysisEvent) => void,
): Promise<AnalysisSession> {
  const duration = await api.readVideoDuration(file);
  throwIfAborted(signal);
  const problem = uploadProblem({ name: file.name, size: file.size, duration });
  if (problem) throw new Error(problem);

  const session = await api.createSession(exerciseType, signal);
  throwIfAborted(signal);
  // The API answers 202 and analyzes in the background
  await api.uploadVideo(
    session.id,
    file,
    params,
    (fraction) => {
      if (!signal.aborted) onEvent({ type: 'progress', fraction });
    },
    signal,
  );
  throwIfAborted(signal);
  onEvent({ type: 'analyzing' });

  return waitForAnalysis(api, session.id, signal);
}
