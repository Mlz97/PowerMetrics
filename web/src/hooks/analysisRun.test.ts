import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import type { AnalysisSession } from '../domain/types';
import {
  ANALYSIS_FAILED,
  MAX_POLL_FAILURES,
  POLL_INTERVAL_MS,
  runAnalysis,
  sleep,
  type AnalysisApi,
  type AnalysisEvent,
} from './analysisRun';

const session = (state: AnalysisSession['state']) => ({ id: 1, state }) as AnalysisSession;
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
