/** Machine-readable error codes of the public API. Clients branch on these, never on `message`. */
export const API_ERROR_CODES = [
  "invalid_request",
  "invalid_cursor",
  "unauthorized",
  "forbidden",
  "insufficient_scope",
  "not_found",
  "method_not_allowed",
  "conflict",
  "payload_too_large",
  "cursor_expired",
  "rate_limited",
  "internal_error",
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

const STATUS: Record<ApiErrorCode, number> = {
  invalid_request: 400,
  invalid_cursor: 400,
  unauthorized: 401,
  forbidden: 403,
  insufficient_scope: 403,
  not_found: 404,
  method_not_allowed: 405,
  conflict: 409,
  payload_too_large: 413,
  cursor_expired: 410,
  rate_limited: 429,
  internal_error: 500,
};

/** Thrown by handlers; turned into the typed error envelope by the app's error handler. */
export class ApiError extends Error {
  readonly status: number;
  constructor(
    readonly code: ApiErrorCode,
    message: string,
    readonly opts: {
      headers?: Record<string, string>;
      /** Extra machine-readable context, e.g. the scopes a call needed. */
      details?: Record<string, unknown>;
      status?: number;
    } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = opts.status ?? STATUS[code];
  }
}

export type ErrorBody = {
  error: { code: ApiErrorCode; message: string; requestId: string; details?: Record<string, unknown> };
};

export function errorBody(
  code: ApiErrorCode,
  message: string,
  requestId: string,
  details?: Record<string, unknown>,
): ErrorBody {
  return { error: { code, message, requestId, ...(details ? { details } : {}) } };
}

/** Error code for a status produced outside the handlers (the OAuth layer, routing). */
export function codeForStatus(status: number): ApiErrorCode {
  switch (status) {
    case 400:
      return "invalid_request";
    case 401:
      return "unauthorized";
    case 403:
      return "forbidden";
    case 404:
      return "not_found";
    case 405:
      return "method_not_allowed";
    case 409:
      return "conflict";
    case 413:
      return "payload_too_large";
    case 410:
      return "cursor_expired";
    case 429:
      return "rate_limited";
    default:
      return "internal_error";
  }
}
