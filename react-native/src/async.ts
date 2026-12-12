/**
 * Phần logic thuần (không phụ thuộc React / React Native) của các hook: chuẩn hoá đầu vào,
 * chờ người dùng ngừng gõ, huỷ yêu cầu cũ, bỏ kết quả về muộn. Tách riêng để test được.
 */
import { EzconGeoError, isEzconGeoError, type LatLng, type TravelMode } from '@ezcon/geo-core';

/** Lỗi không dùng được từ yêu cầu bị huỷ thì bỏ qua. */
export function isAbortError(e: unknown): boolean {
  if (isEzconGeoError(e)) return e.code === 'aborted';
  return typeof e === 'object' && e !== null && (e as { name?: unknown }).name === 'AbortError';
}

export function toGeoError(e: unknown): EzconGeoError {
  if (isEzconGeoError(e)) return e;
  return new EzconGeoError({ code: 'internal', message: e instanceof Error ? e.message : String(e), cause: e });
}

/** Chuỗi gợi ý đã cắt khoảng trắng, hoặc `null` nếu quá ngắn để gửi. */
export function normalizeQuery(text: string | null | undefined, minLength: number): string | null {
  if (typeof text !== 'string') return null;
  const q = text.trim();
  let n = 0;
  for (const _ of q) n++;
  return n >= Math.max(1, minLength) ? q : null;
}

interface AutocompleteSpec {
  text: string;
  focus?: LatLng;
  limit?: number;
}

/**
 * Khoá ổn định (chuỗi JSON) mô tả một yêu cầu gợi ý; `null` nếu không cần gửi.
 * Hook so khoá này để biết khi nào phải gửi lại, và đọc lại nó trong effect.
 */
export function autocompleteKey(
  text: string | null | undefined,
  options: { focus?: LatLng | null; limit?: number; minLength: number },
): string | null {
  const q = normalizeQuery(text, options.minLength);
  if (q === null) return null;
  const spec: AutocompleteSpec = { text: q };
  if (options.focus) spec.focus = { lat: options.focus.lat, lng: options.focus.lng };
  if (options.limit !== undefined) spec.limit = options.limit;
  return JSON.stringify(spec);
}

export function parseAutocompleteKey(key: string): AutocompleteSpec {
  return JSON.parse(key) as AutocompleteSpec;
}

interface RouteSpec {
  points: LatLng[];
  mode: TravelMode;
  steps: boolean;
}

/** Khoá của một yêu cầu chỉ đường; `null` nếu chưa đủ điểm (danh sách `null`, < 2 điểm, hoặc có điểm trống). */
export function routeKey(
  points: readonly (LatLng | null | undefined)[] | null | undefined,
  options: { mode?: TravelMode; steps?: boolean },
): string | null {
  if (!points || points.length < 2 || points.some((p) => p === null || p === undefined)) return null;
  const spec: RouteSpec = {
    points: (points as readonly LatLng[]).map((p) => ({ lat: p.lat, lng: p.lng })),
    mode: options.mode ?? 'motorcycle',
    steps: options.steps ?? true,
  };
  return JSON.stringify(spec);
}

export function parseRouteKey(key: string): RouteSpec {
  return JSON.parse(key) as RouteSpec;
}

interface ReverseSpec {
  lat: number;
  lng: number;
  limit?: number;
}

/** Khoá của một yêu cầu đổi toạ độ ra địa chỉ; `null` nếu chưa có toạ độ. */
export function reverseKey(point: LatLng | null | undefined, options: { limit?: number }): string | null {
  if (!point) return null;
  const spec: ReverseSpec = { lat: point.lat, lng: point.lng };
  if (options.limit !== undefined) spec.limit = options.limit;
  return JSON.stringify(spec);
}

export function parseReverseKey(key: string): ReverseSpec {
  return JSON.parse(key) as ReverseSpec;
}

/** Một yêu cầu đang theo dõi. */
export interface TrackedRequest {
  readonly signal: AbortSignal;
  /** `true` khi đây vẫn là yêu cầu mới nhất (chưa bị yêu cầu sau thay, chưa bị huỷ). */
  isCurrent(): boolean;
}

/** Chỉ giữ yêu cầu mới nhất: mở yêu cầu mới thì huỷ yêu cầu cũ; kết quả cũ về muộn bị bỏ qua. */
export interface LatestTracker {
  start(): TrackedRequest;
  cancel(): void;
}

export function createLatestTracker(): LatestTracker {
  let seq = 0;
  let current: { id: number; controller: AbortController } | null = null;
  return {
    start() {
      current?.controller.abort();
      const id = ++seq;
      const controller = new AbortController();
      current = { id, controller };
      return { signal: controller.signal, isCurrent: () => current?.id === id };
    },
    cancel() {
      current?.controller.abort();
      current = null;
    },
  };
}

export type Settlement<T> = { ok: true; data: T } | { ok: false; error: EzconGeoError };

/**
 * Chạy `task` sau `delayMs` (chờ ngừng gõ) qua `tracker`; gọi `onSettled` chỉ khi yêu cầu vẫn là mới nhất.
 * Lỗi do huỷ bị bỏ qua. Trả hàm dọn dẹp: huỷ hẹn giờ và yêu cầu đang chạy.
 */
export function runLatest<T>(params: {
  tracker: LatestTracker;
  delayMs: number;
  task: (signal: AbortSignal) => Promise<T>;
  onSettled: (result: Settlement<T>) => void;
}): () => void {
  const { tracker, delayMs, task, onSettled } = params;
  const fire = (): void => {
    const req = tracker.start();
    let p: Promise<T>;
    try {
      p = task(req.signal);
    } catch (e) {
      p = Promise.reject(toGeoError(e));
    }
    p.then(
      (data) => {
        if (req.isCurrent()) onSettled({ ok: true, data });
      },
      (e: unknown) => {
        if (req.isCurrent() && !isAbortError(e)) onSettled({ ok: false, error: toGeoError(e) });
      },
    );
  };
  if (delayMs > 0) {
    const timer = setTimeout(fire, delayMs);
    return () => {
      clearTimeout(timer);
      tracker.cancel();
    };
  }
  fire();
  return () => tracker.cancel();
}

/** Kết quả đã về, gắn với khoá của yêu cầu sinh ra nó. */
export type Settled<T> = Settlement<T> & { key: string };

export interface AsyncState<T> {
  data: T;
  loading: boolean;
  error: EzconGeoError | null;
}

/**
 * Suy trạng thái hiển thị từ khoá hiện tại và kết quả gần nhất:
 * - không có khoá: rỗng, không tải;
 * - kết quả đúng khoá: dữ liệu hoặc lỗi;
 * - đang chờ khoá mới: vẫn hiện dữ liệu cũ (nếu có) để giao diện không nhấp nháy.
 */
export function deriveState<T>(key: string | null, settled: Settled<T> | null, empty: T): AsyncState<T> {
  if (key === null) return { data: empty, loading: false, error: null };
  if (settled !== null && settled.key === key) {
    return settled.ok
      ? { data: settled.data, loading: false, error: null }
      : { data: empty, loading: false, error: settled.error };
  }
  return { data: settled?.ok ? settled.data : empty, loading: true, error: null };
}
