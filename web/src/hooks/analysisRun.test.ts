import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analysisErrorMessage, ApiError } from '../api/errors';
import type { AnalysisSession } from '../domain/types';
import {
  ANALYSIS_FAILED,
  ANALYSIS_TIMEOUT_MS,
  ANALYSIS_TOO_LONG,
  failureCodeOf,
  MAX_POLL_FAILURES,
  POLL_INTERVAL_MS,
  runAnalysis,
  sleep,
  type AnalysisApi,
  type AnalysisEvent,
} from './analysisRun';

const session = (state: AnalysisSession['state'], errorCode: string | null = null) =>
  ({ id: 1, state, errorCode }) as AnalysisSession;
const tooMany = (retryAfterSeconds: number | null) => new ApiError('slow down', 429, 'TOO_MANY_REQUESTS', retryAfterSeconds);
const file = () => new File(['x'], 'set.mp4', { type: 'video/mp4' });

function fakeApi(polls: Array<AnalysisSession | Error>): AnalysisApi & { getSession: ReturnType<typeof vi.fn> } {
  const queue = [...polls];
  return {
    readVideoDuration: async () => 10,
    createSession: async () => session('WAITING'),
    uploadVideo: async (_id, _file, _params, onProgress) => {
      onProgress(1);
      return session('PROCESSING');
    },
    getSession: vi.fn(async () => {
      const next = queue.shift() ?? session('PROCESSING');
      if (next instanceof Error) throw next;
      return next;
    }),
  };
}

const run = (api: AnalysisApi, signal: AbortSignal, events: AnalysisEvent[] = []) =>
  runAnalysis(api, file(), 'SQUAT', {}, signal, (e) => events.push(e));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('runAnalysis', () => {
  it('resolves with the finished session', async () => {
    const events: AnalysisEvent[] = [];
    const pending = run(fakeApi([session('PROCESSING'), session('FINISHED')]), new AbortController().signal, events);
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    await expect(pending).resolves.toMatchObject({ state: 'FINISHED' });
    expect(events).toEqual([{ type: 'progress', fraction: 1 }, { type: 'analyzing' }]);
  });

  it('a run cancelled while polling rejects as aborted and never reports the result', async () => {
    const controller = new AbortController();
    const api = fakeApi([session('PROCESSING'), session('FINISHED')]);
    const pending = run(api, controller.signal).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS / 2);
    controller.abort();
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 5);
    expect((await pending as DOMException).name).toBe('AbortError');
    expect(api.getSession).toHaveBeenCalledTimes(1);
  });

  it('a run cancelled while a poll is in flight ignores that poll\'s FINISHED answer', async () => {
    const controller = new AbortController();
    const api = fakeApi([]);
    api.getSession.mockImplementationOnce(async () => {
      controller.abort();
      return session('FINISHED');
    });
    const error = await run(api, controller.signal).catch((e: unknown) => e);
    expect((error as DOMException).name).toBe('AbortError');
  });

  it('passes the abort signal to every poll', async () => {
    const controller = new AbortController();
    const api = fakeApi([session('FINISHED')]);
    await run(api, controller.signal);
    expect(api.getSession).toHaveBeenCalledWith(1, controller.signal);
  });

  it('survives a transient poll failure', async () => {
    const pending = run(fakeApi([new ApiError('offline', 0), session('FINISHED')]), new AbortController().signal);
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    await expect(pending).resolves.toMatchObject({ state: 'FINISHED' });
  });

  it('gives up after repeated poll failures', async () => {
    const failures = Array.from({ length: MAX_POLL_FAILURES }, () => new ApiError('down', 503));
    const pending = run(fakeApi(failures), new AbortController().signal).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * MAX_POLL_FAILURES);
    expect(((await pending) as ApiError).status).toBe(503);
  });

  it('does not retry a final error such as 404', async () => {
    const api = fakeApi([new ApiError('gone', 404), session('FINISHED')]);
    const error = await run(api, new AbortController().signal).catch((e: unknown) => e);
    expect((error as ApiError).status).toBe(404);
    expect(api.getSession).toHaveBeenCalledTimes(1);
  });

  it('still reports a failed analysis', async () => {
    const error = await run(fakeApi([session('ERROR')]), new AbortController().signal).catch((e: unknown) => e);
    expect((error as Error).message).toBe(ANALYSIS_FAILED);
  });
});

describe('runAnalysis failure reasons', () => {
  const CODES = [
    'VIDEO_TOO_LONG',
    'NO_VIDEO_TRACK',
    'VIDEO_UNREADABLE',
    'NO_PERSON_DETECTED',
    'ANALYSIS_TIMEOUT',
    'ANALYSIS_INTERRUPTED',
    'ANALYSIS_FAILED',
  ];

  it.each(CODES)('an ERROR session with %s fails with that code and its message', async (code) => {
    const error = await run(fakeApi([session('ERROR', code)]), new AbortController().signal).catch((e: unknown) => e);
    expect(failureCodeOf(error)).toBe(code);
    expect((error as Error).message).toBe(analysisErrorMessage(code));
  });

  it('an ERROR session with an unknown or missing code shows the generic message', async () => {
    const unknown = await run(fakeApi([session('ERROR', 'SOMETHING_NEW')]), new AbortController().signal).catch((e: unknown) => e);
    expect((unknown as Error).message).toBe(ANALYSIS_FAILED);
    const missing = await run(fakeApi([session('ERROR', null)]), new AbortController().signal).catch((e: unknown) => e);
    expect((missing as Error).message).toBe(ANALYSIS_FAILED);
    expect(failureCodeOf(missing)).toBeNull();
  });

  it('errors that are not analysis failures have no failure code', () => {
    expect(failureCodeOf(new ApiError('gone', 404))).toBeNull();
    expect(failureCodeOf(new Error('x'))).toBeNull();
  });
});

describe('runAnalysis polling limits', () => {
  it('waits 30 minutes overall, queue included', () => {
    expect(ANALYSIS_TIMEOUT_MS).toBe(30 * 60 * 1000);
  });

  it('after a 429 waits for Retry-After before polling again', async () => {
    const api = fakeApi([tooMany(10), session('FINISHED')]);
    const pending = run(api, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(api.getSession).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toMatchObject({ state: 'FINISHED' });
    expect(api.getSession).toHaveBeenCalledTimes(2);
  });

  it('after a 429 without Retry-After, or a shorter one, waits the poll interval', async () => {
    const api = fakeApi([tooMany(null), tooMany(0), session('FINISHED')]);
    const pending = run(api, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS - 1);
    expect(api.getSession).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(api.getSession).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    await expect(pending).resolves.toMatchObject({ state: 'FINISHED' });
  });

  it('429s do not count as failed polls', async () => {
    const throttled = Array.from({ length: MAX_POLL_FAILURES * 2 }, () => tooMany(5));
    const api = fakeApi([new ApiError('down', 503), ...throttled, new ApiError('down', 503), session('FINISHED')]);
    const pending = run(api, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(5_000 * throttled.length + POLL_INTERVAL_MS * 2);
    await expect(pending).resolves.toMatchObject({ state: 'FINISHED' });
  });

  it('a Retry-After past the deadline still ends the run at the deadline', async () => {
    const api = fakeApi([]);
    api.getSession.mockImplementation(async () => {
      throw tooMany(3600);
    });
    let settled: unknown = 'pending';
    void run(api, new AbortController().signal).then(
      (v) => (settled = v),
      (e: unknown) => (settled = e),
    );
    await vi.advanceTimersByTimeAsync(ANALYSIS_TIMEOUT_MS - 1);
    expect(settled).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect((settled as Error).message).toBe(ANALYSIS_TOO_LONG);
    expect(failureCodeOf(settled)).toBe('ANALYSIS_TIMEOUT');
  });

  it('a session that never finishes ends at the deadline', async () => {
    const api = fakeApi([]);
    const pending = run(api, new AbortController().signal).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(ANALYSIS_TIMEOUT_MS);
    expect(((await pending) as Error).message).toBe(ANALYSIS_TOO_LONG);
  });
});

describe('sleep', () => {
  it('removes its abort listener once it resolves', async () => {
    const controller = new AbortController();
    const remove = vi.spyOn(controller.signal, 'removeEventListener');
    const pending = sleep(100, controller.signal);
    await vi.advanceTimersByTimeAsync(100);
    await pending;
    expect(remove).toHaveBeenCalledWith('abort', expect.any(Function));
  });

  it('rejects at once on an already-aborted signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(sleep(100, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });
});
