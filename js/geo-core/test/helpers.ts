import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { FetchInit, FetchLike, ResponseLike } from '../src/index.js';

/** Đọc một file ca kiểm thử chung trong `sdk/conformance/` lúc chạy test. */
export function loadConformance<T>(name: string): T {
  const path = fileURLToPath(new URL(`../../../conformance/${name}`, import.meta.url));
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

export interface RecordedCall {
  url: string;
  init: FetchInit;
}

export type Handler = (url: string, init: FetchInit, callIndex: number) => ResponseLike | Promise<ResponseLike>;

/** `fetch` giả: ghi lại từng lần gọi, trả response theo `handler`. */
export function mockFetch(handler: Handler = () => jsonResponse(200, {})): FetchLike & { calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];
  const fn = ((url: string, init: FetchInit) => {
    calls.push({ url, init });
    return Promise.resolve(handler(url, init, calls.length - 1));
  }) as FetchLike & { calls: RecordedCall[] };
  fn.calls = calls;
  return fn;
}

/** Response thật (lớp `Response` của Node) với body JSON hoặc chuỗi thô. */
export function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}): ResponseLike {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  const h: Record<string, string> = typeof body === 'string' ? { ...headers } : { 'content-type': 'application/json', ...headers };
  return new Response(text, { status, headers: h });
}

/** `fetch` không bao giờ trả lời, nhưng tôn trọng `signal`. */
export function hangingFetch(): FetchLike & { calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];
  const fn = ((url: string, init: FetchInit) => {
    calls.push({ url, init });
    return new Promise<ResponseLike>((_, reject) => {
      const signal = init.signal as AbortSignal | undefined;
      signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true });
    });
  }) as FetchLike & { calls: RecordedCall[] };
  fn.calls = calls;
  return fn;
}

/** Bắt lỗi của một Promise (fail nếu Promise thành công). */
export async function catchError(p: Promise<unknown>): Promise<Record<string, unknown> & Error> {
  try {
    await p;
  } catch (e) {
    return e as Record<string, unknown> & Error;
  }
  throw new Error('Mong đợi lỗi nhưng Promise thành công');
}

export function splitUrl(url: string): { path: string; query: Record<string, string>; rawQuery: string } {
  const i = url.indexOf('?');
  const path = i < 0 ? url : url.slice(0, i);
  const rawQuery = i < 0 ? '' : url.slice(i + 1);
  const query: Record<string, string> = {};
  for (const [k, v] of new URLSearchParams(rawQuery)) query[k] = v;
  return { path, query, rawQuery };
}
