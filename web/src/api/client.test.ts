import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './errors';
import { getSession, REQUEST_TIMEOUT_MS, UPLOAD_STALL_TIMEOUT_MS, uploadVideo } from './client';

const SERVER_ERROR = 'Something went wrong on our side. Try again later.';
const UNREACHABLE = "Can't reach PwrMetrics. Check your connection and try again.";

/** Minimal XMLHttpRequest stand-in: tests drive the response through respond(). */
class FakeXhr {
  static last: FakeXhr | null = null;
  status = 0;
  responseText = '';
  timeout = 0;
  withCredentials = false;
  aborted = false;
  sent = false;
  upload: { onprogress: ((event: ProgressEvent) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  onloadend: (() => void) | null = null;
  constructor() {
    FakeXhr.last = this;
  }
  open() {}
  send() {
    this.sent = true;
  }
  getResponseHeader() {
    return null;
  }
  abort() {
    this.aborted = true;
    this.onabort?.();
    this.onloadend?.();
  }
  respond(status: number, body: string) {
    this.status = status;
    this.responseText = body;
    this.onload?.();
    this.onloadend?.();
  }
}

const file = () => new File(['x'], 'set.mp4', { type: 'video/mp4' });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  FakeXhr.last = null;
});

describe('request', () => {
  it('turns a 2xx body that is not JSON into an ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>proxy</html>', { status: 200 })));
    const error = await getSession(1).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe(SERVER_ERROR);
  });

  it('gives up after the request timeout', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      })));
    const pending = getSession(1).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    const error = await pending;
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(0);
    expect((error as ApiError).message).toBe(UNREACHABLE);
  });

  it('reports a caller cancellation as an AbortError, not a network error', async () => {
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      })));
    const controller = new AbortController();
    const pending = getSession(1, controller.signal).catch((e: unknown) => e);
    controller.abort();
    expect((await pending as DOMException).name).toBe('AbortError');
  });

  it('still returns the parsed session', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ id: 7, state: 'FINISHED' })));
    await expect(getSession(7)).resolves.toMatchObject({ id: 7, state: 'FINISHED' });
  });
});

describe('uploadVideo', () => {
  it('rejects instead of hanging when a 2xx body is not JSON', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    const pending = uploadVideo(1, file(), {}, () => {});
    FakeXhr.last!.respond(202, 'not json');
    const error = await pending.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe(SERVER_ERROR);
  });

  it('rejects at once and sends nothing when the signal is already aborted', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    const controller = new AbortController();
    controller.abort();
    const error = await uploadVideo(1, file(), {}, () => {}, controller.signal).catch((e: unknown) => e);
    expect((error as DOMException).name).toBe('AbortError');
    expect(FakeXhr.last?.sent ?? false).toBe(false);
  });

  it('aborts the upload when the signal fires', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    const controller = new AbortController();
    const pending = uploadVideo(1, file(), {}, () => {}, controller.signal).catch((e: unknown) => e);
    controller.abort();
    expect((await pending as DOMException).name).toBe('AbortError');
    expect(FakeXhr.last!.aborted).toBe(true);
  });

  it('gives up when the upload stalls and reports it as unreachable', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    const pending = uploadVideo(1, file(), {}, () => {}).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(UPLOAD_STALL_TIMEOUT_MS);
    expect(FakeXhr.last!.aborted).toBe(true);
    expect(((await pending) as ApiError).message).toBe(UNREACHABLE);
  });

  it('a slow upload that keeps making progress is never cut off', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    const pending = uploadVideo(1, file(), {}, () => {});
    // Far longer in total than the stall timeout, but progress keeps arriving (a 200 MB set on a weak gym uplink)
    for (let i = 1; i <= 10; i++) {
      await vi.advanceTimersByTimeAsync(UPLOAD_STALL_TIMEOUT_MS - 1000);
      FakeXhr.last!.upload.onprogress?.({ lengthComputable: true, loaded: i, total: 10 } as ProgressEvent);
    }
    expect(FakeXhr.last!.aborted).toBe(false);
    FakeXhr.last!.respond(202, '{"id":1,"state":"PROCESSING"}');
    await expect(pending).resolves.toMatchObject({ id: 1 });
  });

  it('still resolves with the session on a JSON 202', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    const pending = uploadVideo(1, file(), {}, () => {});
    FakeXhr.last!.respond(202, '{"id":1,"state":"PROCESSING"}');
    await expect(pending).resolves.toMatchObject({ id: 1, state: 'PROCESSING' });
  });
});

describe('analyzed video', () => {
  it('has no download link: the server deletes the video when the analysis ends', async () => {
    const client = await import('./client');
    expect(Object.keys(client)).not.toContain('processedVideoUrl');
  });
});
