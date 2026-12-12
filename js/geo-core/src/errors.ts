import type { ApiErrorCode } from './types.js';

/**
 * Mã lỗi chỉ SDK sinh ra (không có trong API):
 * - `network`: lỗi mạng hoặc hết thời gian chờ; được thử lại (GET).
 * - `aborted`: người gọi huỷ yêu cầu bằng `signal`.
 */
export type SdkErrorCode = 'network' | 'aborted';

/** Mọi mã lỗi đã biết của SDK. */
export type EzconGeoErrorCode = ApiErrorCode | SdkErrorCode;

const API_ERROR_CODES: ReadonlySet<string> = new Set<ApiErrorCode>([
  'invalid_argument',
  'missing_key',
  'invalid_key',
  'key_inactive',
  'scope_denied',
  'key_restricted',
  'not_found',
  'route_unsnappable_point',
  'route_out_of_bounds',
  'rate_limited',
  'quota_exceeded',
  'unavailable',
  'internal',
]);

/** Mã lỗi báo khoá bị từ chối: SDK gọi `onKeyRejected` để app lấy lại cấu hình từ server. */
export const KEY_REJECTED_CODES: ReadonlySet<string> = new Set(['invalid_key', 'key_inactive']);

export interface EzconGeoErrorInit {
  /**
   * Mã lỗi. Mã do server trả mà bản SDK này chưa biết (thêm vào API v1 sau này)
   * được giữ nguyên.
   */
  code: EzconGeoErrorCode | (string & {});
  message: string;
  status?: number;
  requestId?: string;
  retryAfterS?: number;
  retryable?: boolean;
  cause?: unknown;
}

/** Lỗi duy nhất mà mọi hàm của SDK ném ra. */
export class EzconGeoError extends Error {
  /** Mã lỗi; xem `EzconGeoErrorCode`. */
  readonly code: EzconGeoErrorCode | (string & {});
  /** Mã HTTP; không có với lỗi mạng, lỗi kiểm tra đầu vào phía SDK, huỷ yêu cầu. */
  readonly status: number | undefined;
  /** `request_id` của server (hoặc header `X-Request-Id`), dùng khi báo lỗi cho EZCON. */
  readonly requestId: string | undefined;
  /** Số giây server yêu cầu chờ (header `Retry-After`). */
  readonly retryAfterS: number | undefined;
  /** `true` nếu lỗi tạm thời: SDK tự thử lại với GET; POST thì app tự quyết. */
  readonly retryable: boolean;

  constructor(init: EzconGeoErrorInit) {
    super(init.message);
    this.name = 'EzconGeoError';
    this.code = init.code;
    this.status = init.status;
    this.requestId = init.requestId;
    this.retryAfterS = init.retryAfterS;
    this.retryable = init.retryable ?? false;
    // Gán qua ép kiểu: lib ES2020 chưa khai báo `Error.cause` (ES2022).
    if (init.cause !== undefined) (this as { cause?: unknown }).cause = init.cause;
  }
}

/** Kiểm lỗi của SDK, kể cả khi app có hai bản sao gói (khi đó `instanceof` sai). */
export function isEzconGeoError(value: unknown): value is EzconGeoError {
  if (value instanceof EzconGeoError) return true;
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { name?: unknown }).name === 'EzconGeoError' &&
    typeof (value as { code?: unknown }).code === 'string'
  );
}

/** Lỗi kiểm tra đầu vào phía SDK (không gửi yêu cầu). */
export function invalidArgument(message: string): EzconGeoError {
  return new EzconGeoError({ code: 'invalid_argument', message });
}

/** Lỗi khi người gọi huỷ yêu cầu. */
export function abortedError(reason?: unknown): EzconGeoError {
  return new EzconGeoError({ code: 'aborted', message: 'Yêu cầu đã bị huỷ', cause: reason });
}

/**
 * Đọc header `Retry-After`: số giây, hoặc ngày giờ HTTP. Trả `undefined` nếu không có hoặc sai dạng.
 */
export function parseRetryAfter(value: string | null | undefined, nowMs: number): number | undefined {
  if (value === null || value === undefined) return undefined;
  const v = value.trim();
  if (v === '') return undefined;
  if (/^\d+(\.\d+)?$/.test(v)) return Number(v);
  const at = Date.parse(v);
  if (Number.isNaN(at)) return undefined;
  return Math.max(0, Math.ceil((at - nowMs) / 1000));
}

/** Mã lỗi suy từ mã HTTP khi body không có `error.code` (vd trang lỗi HTML của proxy). */
function codeFromStatus(status: number): ApiErrorCode {
  if (status === 502 || status === 503 || status === 504) return 'unavailable';
  if (status >= 500) return 'internal';
  switch (status) {
    case 401:
      return 'invalid_key';
    case 403:
      return 'key_restricted';
    case 404:
      return 'not_found';
    case 429:
      return 'rate_limited';
    default:
      return status >= 400 ? 'invalid_argument' : 'internal';
  }
}

/** Lỗi có nên thử lại không (chỉ áp dụng cho GET). */
export function isRetryableCode(code: string, status: number | undefined, retryAfterS: number | undefined): boolean {
  switch (code) {
    case 'network':
    case 'unavailable':
      return true;
    case 'rate_limited':
      // Chỉ thử lại 429 khi server cho biết phải chờ bao lâu.
      return retryAfterS !== undefined;
    default:
      // Mã lạ từ server: dựa vào mã HTTP của cổng/lõi tạm hỏng.
      if (!API_ERROR_CODES.has(code) && status !== undefined) {
        return status === 502 || status === 503 || status === 504;
      }
      return false;
  }
}

interface HeaderReader {
  get(name: string): string | null;
}

/** Ánh xạ response lỗi (mã HTTP không phải 2xx) thành `EzconGeoError`. */
export function errorFromResponse(
  status: number,
  bodyText: string,
  headers: HeaderReader,
  nowMs: number,
): EzconGeoError {
  let code: string | undefined;
  let message: string | undefined;
  let requestId: string | undefined;

  let parsed: unknown;
  try {
    parsed = bodyText === '' ? undefined : JSON.parse(bodyText);
  } catch {
    parsed = undefined;
  }
  if (typeof parsed === 'object' && parsed !== null) {
    const err = (parsed as { error?: unknown }).error;
    if (typeof err === 'object' && err !== null) {
      const e = err as { code?: unknown; message?: unknown; request_id?: unknown };
      if (typeof e.code === 'string' && e.code !== '') code = e.code;
      if (typeof e.message === 'string') message = e.message;
      if (typeof e.request_id === 'string') requestId = e.request_id;
    }
  }

  if (code === undefined) {
    code = codeFromStatus(status);
    message = `HTTP ${status}`;
  }
  requestId ??= headers.get('x-request-id') ?? undefined;
  const retryAfterS = parseRetryAfter(headers.get('retry-after'), nowMs);

  return new EzconGeoError({
    code,
    message: message ?? `HTTP ${status}`,
    status,
    requestId,
    retryAfterS,
    retryable: isRetryableCode(code, status, retryAfterS),
  });
}
