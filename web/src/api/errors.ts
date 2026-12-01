/** Error code from the API's ErrorResponse body ("FILE_TOO_LARGE", "ANALYSIS_BUSY", ...). */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null = null,
    /** Seconds from the Retry-After header (429/503), when the server sent a number. */
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const minutes = (seconds: number) => Math.max(1, Math.ceil(seconds / 60));

/** User-facing message for a failed API call; the backend's own messages are not shown because they are in Spanish. */
export function messageFor(status: number, code: string | null, retryAfterSeconds: number | null): string {
  switch (status) {
    case 0:
      return "Can't reach PwrMetrics. Check your connection and try again.";
    case 400:
      return code === 'INVALID_PARAMETERS'
        ? 'Check your load, bodyweight and height and try again.'
        : 'That file is not a supported video. Use MP4, MOV, M4V or WEBM.';
    case 404:
      return 'That session no longer exists.';
    case 409:
      return 'This session already has a video. Start a new analysis.';
    case 413:
      return 'This video is too large. Trim it to one set and try again.';
    case 429:
      return retryAfterSeconds != null
        ? `Too many uploads from your connection. Try again in ${minutes(retryAfterSeconds)} min.`
        : 'Too many uploads from your connection. Try again later.';
    case 503:
      return 'The analyzer is busy right now. Try again in a minute.';
    default:
      return 'Something went wrong on our side. Try again later.';
  }
}

export function apiErrorFrom(status: number, body: string, retryAfter: string | null): ApiError {
  let code: string | null = null;
  try {
    const parsed = JSON.parse(body) as { error?: unknown };
    code = typeof parsed.error === 'string' ? parsed.error : null;
  } catch {
    // Caddy or the browser may answer with a non-JSON body (e.g. 413 from the proxy)
  }
  const seconds = retryAfter != null && /^\d+$/.test(retryAfter) ? Number(retryAfter) : null;
  return new ApiError(messageFor(status, code, seconds), status, code, seconds);
}

/** Shown when the analysis failed without a known reason. */
export const GENERIC_ANALYSIS_FAILURE = 'The video analysis failed. Check the filming tips and try again.';

/** Why the server could not analyze a video (the session's errorCode), with what the user can do about it. */
const ANALYSIS_FAILURES: Record<string, string> = {
  VIDEO_TOO_LONG: 'This video is longer than 60 s. Trim it to one set, under 60 s, and try again.',
  NO_VIDEO_TRACK: 'That file has no video in it. Upload the clip straight from your camera roll (MP4, MOV, M4V or WEBM).',
  VIDEO_UNREADABLE: "We couldn't read that video. Export it again as MP4 or MOV from your gallery and try again.",
  NO_PERSON_DETECTED: "We couldn't see you in the video. Film your whole body side-on or at 45º, with good light, and try again.",
  ANALYSIS_TIMEOUT: 'The analysis took too long. Trim the video to just the set, under 60 s, and try again.',
  ANALYSIS_INTERRUPTED: 'The analysis was interrupted by a server restart. Upload the video again.',
  ANALYSIS_FAILED: GENERIC_ANALYSIS_FAILURE,
};

/** English message for a session that ended in ERROR; unknown or missing codes get the generic one. */
export function analysisErrorMessage(code: string | null | undefined): string {
  // hasOwnProperty, not `in`: a code such as "toString" must not reach Object.prototype (Object.hasOwn needs Safari 15.4+)
  return code != null && Object.prototype.hasOwnProperty.call(ANALYSIS_FAILURES, code)
    ? ANALYSIS_FAILURES[code]
    : GENERIC_ANALYSIS_FAILURE;
}

/** The server could not analyze the video; `code` is the session's errorCode (null when it sent none). */
export class AnalysisFailedError extends Error {
  constructor(
    readonly code: string | null,
    message: string = analysisErrorMessage(code),
  ) {
    super(message);
    this.name = 'AnalysisFailedError';
  }
}
