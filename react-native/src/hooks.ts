import type {
  AutocompleteItem,
  EzconGeo,
  EzconGeoError,
  LatLng,
  ReverseResponse,
  RouteResponse,
  TravelMode,
} from '@ezcon/geo-core';
import { useEffect, useState } from 'react';
import {
  autocompleteKey,
  createLatestTracker,
  deriveState,
  parseAutocompleteKey,
  parseReverseKey,
  parseRouteKey,
  reverseKey,
  routeKey,
  runLatest,
  type Settled,
} from './async.js';

const NO_RESULTS: AutocompleteItem[] = [];

/**
 * Giữ kết quả gần nhất theo khoá yêu cầu. Khi khoá về `null` (vd xoá ô tìm kiếm) thì quên kết quả cũ,
 * để lần gõ sau không hiện lại kết quả của lần trước.
 */
function useSettled<T>(key: string | null): [Settled<T> | null, (s: Settled<T>) => void] {
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  // Điều chỉnh state ngay trong lúc render khi đầu vào đổi (cách React khuyến nghị thay cho effect).
  if (key === null && settled !== null) setSettled(null);
  return [settled, setSettled];
}

export interface UseAutocompleteOptions {
  /** Điểm ưu tiên (thường là vị trí người dùng). */
  focus?: LatLng | null;
  /** Chờ người dùng ngừng gõ bao lâu rồi mới gửi (ms). Mặc định 250. */
  debounceMs?: number;
  /** Số gợi ý, 1–10. */
  limit?: number;
  /** Số ký tự tối thiểu (sau khi cắt khoảng trắng) để gửi. Mặc định 2 (giới hạn của API). */
  minLength?: number;
}

export interface UseAutocompleteResult {
  results: AutocompleteItem[];
  loading: boolean;
  error: EzconGeoError | null;
}

/**
 * Gợi ý khi gõ: chờ người dùng ngừng gõ, huỷ yêu cầu cũ, bỏ kết quả về sai thứ tự.
 * Phiên gợi ý do `geo` tự quản; gọi `geo.place(item.place_id)` khi người dùng chọn.
 *
 * `geo` nên được tạo một lần (ngoài component hoặc trong `useMemo`/`useState`), không tạo lại mỗi lần render.
 */
export function useAutocomplete(
  geo: EzconGeo,
  text: string | null | undefined,
  options: UseAutocompleteOptions = {},
): UseAutocompleteResult {
  const { focus, limit, debounceMs = 250, minLength = 2 } = options;
  const key = autocompleteKey(text, { focus, limit, minLength });
  const [tracker] = useState(createLatestTracker);
  const [settled, setSettled] = useSettled<AutocompleteItem[]>(key);

  useEffect(() => {
    if (key === null) return undefined;
    const spec = parseAutocompleteKey(key);
    return runLatest({
      tracker,
      delayMs: debounceMs,
      task: (signal) => geo.autocomplete(spec.text, { focus: spec.focus, limit: spec.limit, signal }).then((r) => r.results),
      onSettled: (r) => setSettled({ ...r, key }),
    });
  }, [geo, key, debounceMs, tracker, setSettled]);

  const state = deriveState(key, settled, NO_RESULTS);
  return { results: state.data, loading: state.loading, error: state.error };
}

export interface UseRouteOptions {
  /** Mặc định `motorcycle`. */
  mode?: TravelMode;
  /** Có lấy các bước chỉ đường không. Mặc định `true`. */
  steps?: boolean;
  /** Chờ bao lâu sau lần đổi điểm cuối rồi mới gửi (ms). Mặc định 0. */
  debounceMs?: number;
}

export interface AsyncResult<T> {
  data: T | null;
  loading: boolean;
  error: EzconGeoError | null;
}

/**
 * Chỉ đường giữa các điểm. Truyền `null` (hoặc có điểm `null`) khi chưa đủ điểm: hook không gửi gì.
 * Đổi điểm thì huỷ yêu cầu cũ; trong lúc chờ vẫn giữ tuyến cũ.
 */
export function useRoute(
  geo: EzconGeo,
  points: readonly (LatLng | null | undefined)[] | null | undefined,
  options: UseRouteOptions = {},
): AsyncResult<RouteResponse> {
  const { mode, steps, debounceMs = 0 } = options;
  const key = routeKey(points, { mode, steps });
  const [tracker] = useState(createLatestTracker);
  const [settled, setSettled] = useSettled<RouteResponse | null>(key);

  useEffect(() => {
    if (key === null) return undefined;
    const spec = parseRouteKey(key);
    return runLatest<RouteResponse | null>({
      tracker,
      delayMs: debounceMs,
      task: (signal) => geo.route(spec.points, { mode: spec.mode, steps: spec.steps, signal }),
      onSettled: (r) => setSettled({ ...r, key }),
    });
  }, [geo, key, debounceMs, tracker, setSettled]);

  return deriveState(key, settled, null);
}

export interface UseReverseOptions {
  /** Số ứng viên, 1–10. */
  limit?: number;
  /** Chờ bao lâu sau lần đổi toạ độ cuối rồi mới gửi (ms), vd khi theo tâm bản đồ. Mặc định 0. */
  debounceMs?: number;
}

/** Đổi toạ độ ra địa chỉ. Truyền `null` khi chưa có toạ độ. */
export function useReverse(
  geo: EzconGeo,
  latLng: LatLng | null | undefined,
  options: UseReverseOptions = {},
): AsyncResult<ReverseResponse> {
  const { limit, debounceMs = 0 } = options;
  const key = reverseKey(latLng, { limit });
  const [tracker] = useState(createLatestTracker);
  const [settled, setSettled] = useSettled<ReverseResponse | null>(key);

  useEffect(() => {
    if (key === null) return undefined;
    const spec = parseReverseKey(key);
    return runLatest<ReverseResponse | null>({
      tracker,
      delayMs: debounceMs,
      task: (signal) => geo.reverse(spec.lat, spec.lng, { limit: spec.limit, signal }),
      onSettled: (r) => setSettled({ ...r, key }),
    });
  }, [geo, key, debounceMs, tracker, setSettled]);

  return deriveState(key, settled, null);
}
