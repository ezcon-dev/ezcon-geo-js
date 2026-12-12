/**
 * Phần phụ thuộc môi trường chạy (Node, trình duyệt, React Native), gom về một chỗ.
 * Gói biên dịch không dùng lib DOM hay kiểu Node để .d.ts xuất ra không kéo theo chúng.
 */

// Có sẵn ở mọi môi trường đích (Node, trình duyệt, Hermes/JSC của React Native).
declare function setTimeout(callback: () => void, ms: number): unknown;
declare function clearTimeout(id: unknown): void;

/** Đọc `setTimeout` toàn cục lúc gọi (để đồng hồ giả trong test thay được). */
export function setTimer(callback: () => void, ms: number): unknown {
  return setTimeout(callback, ms);
}

export function clearTimer(id: unknown): void {
  clearTimeout(id);
}

/** Dạng tối thiểu của `AbortSignal` mà SDK cần; `AbortSignal` thật thoả kiểu này. */
export interface AbortSignalLike {
  readonly aborted: boolean;
  readonly reason?: unknown;
  addEventListener(type: 'abort', listener: () => void, options?: { once?: boolean }): void;
  removeEventListener(type: 'abort', listener: () => void): void;
}

/** Dạng tối thiểu của `Response`. */
export interface ResponseLike {
  readonly status: number;
  readonly headers: { get(name: string): string | null };
  text(): Promise<string>;
}

/** Tham số SDK truyền cho `fetch`. */
export interface FetchInit {
  method: string;
  headers: Record<string, string>;
  body?: string;
  // `any` để `fetch` gốc của trình duyệt/Node/React Native gán được vào `FetchLike`
  // mà không cần lib DOM; SDK luôn truyền một `AbortSignal` thật ở đây.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  signal?: any;
}

/** Hàm `fetch` tiêm vào được (mặc định dùng `fetch` toàn cục). */
export type FetchLike = (url: string, init: FetchInit) => Promise<ResponseLike>;

interface AbortControllerLike {
  readonly signal: AbortSignalLike;
  abort(reason?: unknown): void;
}

interface RuntimeGlobals {
  fetch?: FetchLike;
  AbortController?: new () => AbortControllerLike;
  crypto?: { getRandomValues?: <T extends Uint8Array>(array: T) => T };
  window?: unknown;
  navigator?: { product?: string };
  process?: { versions?: { node?: string } };
}

function globals(): RuntimeGlobals {
  return globalThis as unknown as RuntimeGlobals;
}

/** `fetch` toàn cục lúc gọi (để polyfill nạp sau vẫn dùng được). */
export function globalFetch(): FetchLike | undefined {
  const g = globals();
  if (typeof g.fetch !== 'function') return undefined;
  // Gọi qua globalThis: một số trình duyệt báo "Illegal invocation" nếu `fetch` bị tách khỏi window.
  return (url, init) => (globalThis as unknown as Required<RuntimeGlobals>).fetch(url, init);
}

export function newAbortController(): AbortControllerLike | undefined {
  const Ctor = globals().AbortController;
  return typeof Ctor === 'function' ? new Ctor() : undefined;
}

/** `true` khi chạy trong React Native. */
export function isReactNative(): boolean {
  const nav = globals().navigator;
  return typeof nav === 'object' && nav !== null && nav.product === 'ReactNative';
}

/**
 * `true` khi chạy trên Node (server): không có `window` và không phải React Native.
 * Chỉ ở đây SDK mặc định nhận khoá bí mật.
 */
export function isServerRuntime(): boolean {
  const g = globals();
  if (typeof g.window !== 'undefined') return false;
  if (isReactNative()) return false;
  return typeof g.process?.versions?.node === 'string';
}

const ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/**
 * Chuỗi ngẫu nhiên an toàn cho URL, 22 ký tự (132 bit). Dùng `crypto.getRandomValues` khi có;
 * không thì dùng `Math.random` (mã phiên chỉ để đếm lượng dùng, không phải bí mật).
 */
export function randomId(length = 22): string {
  const bytes = new Uint8Array(length);
  const c = globals().crypto;
  if (c && typeof c.getRandomValues === 'function') {
    c.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  // 256 chia hết cho 64 nên lấy 6 bit thấp không lệch phân phối.
  for (let i = 0; i < length; i++) out += ID_ALPHABET[(bytes[i] as number) & 63];
  return out;
}
