/** Loại khoá suy từ tiền tố (`ezg_pk_` công khai, `ezg_sk_` bí mật). */
export type KeyKind = 'publishable' | 'secret' | 'unknown';

/**
 * Loại khoá theo tiền tố. SDK không kiểm checksum: `gateway` làm việc đó.
 * Xem docs/KEYS.md mục 2 và docs/PLATFORM-API.md mục 3.
 */
export function keyKind(key: string): KeyKind {
  if (key.startsWith('ezg_pk_')) return 'publishable';
  if (key.startsWith('ezg_sk_')) return 'secret';
  return 'unknown';
}

/** `true` nếu là khoá bí mật `ezg_sk_…` (chỉ dùng ở server). */
export function isSecretKey(key: string): boolean {
  return keyKind(key) === 'secret';
}

/** `true` nếu là khoá công khai `ezg_pk_…` (app, web). */
export function isPublishableKey(key: string): boolean {
  return keyKind(key) === 'publishable';
}
