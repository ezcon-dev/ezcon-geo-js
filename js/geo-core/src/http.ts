import { EzconGeoError, abortedError, errorFromResponse, isEzconGeoError } from './errors.js';
import {
  clearTimer,
  newAbortController,
  setTimer,
  type AbortSignalLike,
  type FetchLike,
  type ResponseLike,
} from './runtime.js';

/** Giãn cách cơ sở giữa các lần thử lại (ms), nhân đôi mỗi lần. */
export const RETRY_BASE_DELAY_MS = 300;
/** Giãn cách tối đa khi không có `Retry-After` (ms). */
export const RETRY_MAX_DELAY_MS = 4_000;
/** Chỉ chờ theo `Retry-After` tới mức này; server bảo chờ lâu hơn thì trả lỗi ngay cho app. */
export const RETRY_AFTER_CAP_S = 10;
/** Độ lệch ngẫu nhiên thêm vào sau `Retry-After` (ms), để nhiều máy không cùng gửi lại một lúc. */
const RETRY_AFTER_JITTER_MS = 250;

export type QueryValue = string | number | undefined;

/** Mã hoá query theo RFC 3986 (khoảng trắng thành `%20`), giữ thứ tự khoá. */
export function buildQuery(query: Record<string, QueryValue>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined) continue;
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  }
  return parts.join('&');
}

/**
 * Thời gian chờ trước lần thử lại thứ `attempt + 1` (ms), hoặc `null` nếu không nên thử lại
 * (server bảo chờ quá `RETRY_AFTER_CAP_S`).
 */
export function retryDelayMs(attempt: number, retryAfterS: number | undefined, random: () => number): number | null {
  if (retryAfterS !== undefined) {
    if (retryAfterS > RETRY_AFTER_CAP_S) return null;
    return retryAfterS * 1000 + random() * RETRY_AFTER_JITTER_MS;
  }
  // Giãn cách luỹ thừa, "equal jitter": nửa cố định, nửa ngẫu nhiên.
  const exp = Math.min(RETRY_MAX_DELAY_MS, RETRY_BASE_DELAY_MS * 2 ** attempt);
  return exp / 2 + random() * (exp / 2);
}

function sleep(ms: number, signal: AbortSignalLike | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortedError(signal.reason));
      return;
    }
    const onAbort = (): void => {
      clearTimer(timer);
      reject(abortedError(signal?.reason));
    };
    const timer = setTimer(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export interface HttpRequest {
  method: 'GET' | 'POST';
  url: string;
  headers: Record<string, string>;
  body?: string;
  signal?: AbortSignalLike;
}

export interface HttpConfig {
  fetch: FetchLike;
  timeoutMs: number;
  maxRetries: number;
  now: () => number;
  random: () => number;
}

const noop = (): void => {};

/** Một lần gửi: timeout, huỷ theo `signal`, ánh xạ lỗi. */
async function attempt<T>(req: HttpRequest, cfg: HttpConfig): Promise<T> {
  const { signal } = req;
  if (signal?.aborted) throw abortedError(signal.reason);

  const controller = newAbortController();
  let timedOut = false;
  let fail: (err: unknown) => void = noop;
  // Chặn: bị từ chối khi hết thời gian chờ hoặc người gọi huỷ, kể cả khi `fetch` tiêm vào bỏ qua `signal`.
  const guard = new Promise<never>((_, reject) => {
    fail = reject;
  });
  guard.catch(noop);

  const onAbort = (): void => {
    controller?.abort(signal?.reason);
    fail(abortedError(signal?.reason));
  };
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimer(() => {
    timedOut = true;
    controller?.abort();
    fail(
      new EzconGeoError({
        code: 'network',
        message: `Hết thời gian chờ sau ${cfg.timeoutMs} ms`,
        retryable: true,
      }),
    );
  }, cfg.timeoutMs);

  try {
    let res: ResponseLike;
    let text: string;
    try {
      const fetching = cfg.fetch(req.url, {
        method: req.method,
        headers: req.headers,
        body: req.body,
        signal: controller?.signal,
      });
      fetching.catch(noop);
      res = await Promise.race([fetching, guard]);
      const reading = res.text();
      reading.catch(noop);
      text = await Promise.race([reading, guard]);
    } catch (e) {
      if (signal?.aborted) throw abortedError(signal.reason);
      if (isEzconGeoError(e)) throw e;
      if (timedOut) {
        throw new EzconGeoError({ code: 'network', message: `Hết thời gian chờ sau ${cfg.timeoutMs} ms`, retryable: true });
      }
      const detail = e instanceof Error ? e.message : String(e);
      throw new EzconGeoError({ code: 'network', message: `Lỗi mạng: ${detail}`, retryable: true, cause: e });
    }

    if (res.status >= 200 && res.status < 300) {
      try {
        return JSON.parse(text) as T;
      } catch (e) {
        throw new EzconGeoError({
          code: 'internal',
          message: 'Response không phải JSON hợp lệ',
          status: res.status,
          requestId: res.headers.get('x-request-id') ?? undefined,
          cause: e,
        });
      }
    }
    throw errorFromResponse(res.status, text, res.headers, cfg.now());
  } finally {
    clearTimer(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Gửi yêu cầu, thử lại GET khi lỗi tạm thời (lỗi mạng, hết thời gian chờ, 502/503/504, 429 có `Retry-After`).
 * Không bao giờ thử lại POST hay các lỗi 4xx khác.
 */
export async function send<T>(req: HttpRequest, cfg: HttpConfig, onError: (err: EzconGeoError) => void): Promise<T> {
  const maxAttempts = req.method === 'GET' ? cfg.maxRetries + 1 : 1;
  for (let n = 0; ; n++) {
    try {
      return await attempt<T>(req, cfg);
    } catch (e) {
      const err = isEzconGeoError(e)
        ? e
        : new EzconGeoError({ code: 'internal', message: String(e), cause: e });
      const delay = err.retryable && n + 1 < maxAttempts ? retryDelayMs(n, err.retryAfterS, cfg.random) : null;
      if (delay === null) {
        onError(err);
        throw err;
      }
      await sleep(delay, req.signal);
    }
  }
}
