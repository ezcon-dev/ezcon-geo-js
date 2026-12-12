import { EzconGeoError, type AutocompleteItem, type EzconGeo, type LatLng } from '@ezcon/geo-core';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAutocomplete, useReverse, useRoute, type UseAutocompleteOptions } from '../src/hooks.js';
import { fakeGeo, flush, renderHook } from './helpers.js';

const item = (name: string): AutocompleteItem => ({ place_id: name, name, address: name, type: 'poi' });

async function tick(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useAutocomplete', () => {
  type P = { geo: EzconGeo; text: string; opts?: UseAutocompleteOptions };
  const useHook = ({ geo, text, opts }: P) => useAutocomplete(geo, text, opts);

  it('chờ ngừng gõ 250 ms rồi gửi một yêu cầu với chuỗi cuối cùng', async () => {
    const { geo, calls } = fakeGeo();
    const h = renderHook(useHook, { geo, text: 'c' });
    expect(h.result.current).toEqual({ results: [], loading: false, error: null });

    for (const text of ['ca', 'caf', 'cafe ']) {
      h.rerender({ geo, text });
      await tick(100);
    }
    expect(calls.autocomplete).toHaveLength(0);
    expect(h.result.current.loading).toBe(true);
    await tick(150);
    expect(calls.autocomplete).toHaveLength(1);
    expect(calls.autocomplete[0]!.args[0]).toBe('cafe');

    calls.autocomplete[0]!.deferred.resolve({ results: [item('Cafe A')] });
    await flush();
    expect(h.result.current).toEqual({ results: [item('Cafe A')], loading: false, error: null });
  });

  it('gửi kèm focus và limit; focus đổi đối tượng nhưng cùng giá trị thì không gửi lại', async () => {
    const { geo, calls } = fakeGeo();
    const focus: LatLng = { lat: 10.29, lng: 105.75 };
    const h = renderHook(useHook, { geo, text: 'chợ', opts: { focus, limit: 3, debounceMs: 100 } });
    await tick(100);
    expect(calls.autocomplete[0]!.args[1]).toMatchObject({ focus, limit: 3 });
    h.rerender({ geo, text: 'chợ', opts: { focus: { ...focus }, limit: 3, debounceMs: 100 } });
    await tick(1000);
    expect(calls.autocomplete).toHaveLength(1);
  });

  it('đổi chuỗi khi yêu cầu đang chạy: huỷ yêu cầu cũ; kết quả cũ về muộn bị bỏ qua', async () => {
    const { geo, calls } = fakeGeo();
    const h = renderHook(useHook, { geo, text: 'chợ' });
    await tick(250);
    h.rerender({ geo, text: 'chợ sa' });
    expect(calls.autocomplete[0]!.signal.aborted).toBe(true);
    await tick(250);
    expect(calls.autocomplete).toHaveLength(2);

    // Về sai thứ tự: yêu cầu mới trả trước, yêu cầu cũ (fetch không tôn trọng signal) trả sau.
    calls.autocomplete[1]!.deferred.resolve({ results: [item('mới')] });
    await flush();
    calls.autocomplete[0]!.deferred.resolve({ results: [item('cũ')] });
    await flush();
    expect(h.result.current.results).toEqual([item('mới')]);
    expect(h.result.current.loading).toBe(false);
  });

  it('trong lúc chờ chuỗi mới vẫn hiện kết quả cũ; xoá ô tìm kiếm thì xoá kết quả ngay', async () => {
    const { geo, calls } = fakeGeo();
    const h = renderHook(useHook, { geo, text: 'chợ' });
    await tick(250);
    calls.autocomplete[0]!.deferred.resolve({ results: [item('chợ')] });
    await flush();

    h.rerender({ geo, text: 'chợ s' });
    expect(h.result.current).toEqual({ results: [item('chợ')], loading: true, error: null });

    h.rerender({ geo, text: '' });
    expect(h.result.current).toEqual({ results: [], loading: false, error: null });
    await tick(1000);
    expect(calls.autocomplete).toHaveLength(1);

    // Gõ lại: không hiện lại kết quả của lần trước.
    h.rerender({ geo, text: 'ca' });
    expect(h.result.current).toEqual({ results: [], loading: true, error: null });
  });

  it('lỗi: results rỗng, error là EzconGeoError', async () => {
    const { geo, calls } = fakeGeo();
    const h = renderHook(useHook, { geo, text: 'cafe' });
    await tick(250);
    const e = new EzconGeoError({ code: 'rate_limited', message: 'x', status: 429 });
    calls.autocomplete[0]!.deferred.reject(e);
    await flush();
    expect(h.result.current).toEqual({ results: [], loading: false, error: e });
  });

  it('gỡ component thì huỷ yêu cầu đang chạy và hẹn giờ đang chờ', async () => {
    const { geo, calls } = fakeGeo();
    const h = renderHook(useHook, { geo, text: 'cafe' });
    await tick(250);
    h.rerender({ geo, text: 'cafe s' });
    h.unmount();
    expect(calls.autocomplete[0]!.signal.aborted).toBe(true);
    await tick(1000);
    expect(calls.autocomplete).toHaveLength(1);
  });
});

describe('useRoute', () => {
  type P = { geo: EzconGeo; points: (LatLng | null)[] | null; mode?: 'motorcycle' | 'car' };
  const useHook = ({ geo, points, mode }: P) => useRoute(geo, points, { mode });
  const A = { lat: 10.29, lng: 105.75 };
  const B = { lat: 10.3, lng: 105.76 };
  const C = { lat: 10.31, lng: 105.77 };
  const ROUTE = { route: { polyline: 'x', polyline_precision: 6 } };

  it('chưa đủ điểm thì không gửi', async () => {
    const { geo, calls } = fakeGeo();
    const h = renderHook(useHook, { geo, points: null });
    h.rerender({ geo, points: [A, null] });
    await tick(1000);
    expect(calls.route).toHaveLength(0);
    expect(h.result.current).toEqual({ data: null, loading: false, error: null });
  });

  it('gửi ngay khi đủ điểm, mặc định motorcycle + steps; mảng mới cùng giá trị thì không gửi lại', async () => {
    const { geo, calls } = fakeGeo();
    const h = renderHook(useHook, { geo, points: [A, B] });
    expect(calls.route).toHaveLength(1);
    expect(calls.route[0]!.args[0]).toEqual([A, B]);
    expect(calls.route[0]!.args[1]).toMatchObject({ mode: 'motorcycle', steps: true });
    expect(h.result.current.loading).toBe(true);
    h.rerender({ geo, points: [{ ...A }, { ...B }] });
    expect(calls.route).toHaveLength(1);

    calls.route[0]!.deferred.resolve(ROUTE);
    await flush();
    expect(h.result.current).toEqual({ data: ROUTE, loading: false, error: null });
  });

  it('đổi điểm: huỷ yêu cầu cũ, giữ tuyến cũ trong lúc chờ', async () => {
    const { geo, calls } = fakeGeo();
    const h = renderHook(useHook, { geo, points: [A, B] });
    calls.route[0]!.deferred.resolve(ROUTE);
    await flush();
    h.rerender({ geo, points: [A, C], mode: 'car' });
    expect(calls.route).toHaveLength(2);
    expect(calls.route[1]!.args[1]).toMatchObject({ mode: 'car' });
    expect(h.result.current).toEqual({ data: ROUTE, loading: true, error: null });

    h.rerender({ geo, points: [A, B] });
    expect(calls.route[1]!.signal.aborted).toBe(true);
  });

  it('lỗi (vd điểm không gắn được vào đường): data null, có error', async () => {
    const { geo, calls } = fakeGeo();
    const h = renderHook(useHook, { geo, points: [A, B] });
    const e = new EzconGeoError({ code: 'route_unsnappable_point', message: 'x', status: 422 });
    calls.route[0]!.deferred.reject(e);
    await flush();
    expect(h.result.current).toEqual({ data: null, loading: false, error: e });
  });
});

describe('useReverse', () => {
  type P = { geo: EzconGeo; at: LatLng | null };
  const useHook = ({ geo, at }: P) => useReverse(geo, at, { limit: 1 });

  it('đổi toạ độ ra địa chỉ; null thì không gửi', async () => {
    const { geo, calls } = fakeGeo();
    const h = renderHook(useHook, { geo, at: null });
    expect(calls.reverse).toHaveLength(0);
    h.rerender({ geo, at: { lat: 10.29, lng: 105.75 } });
    expect(calls.reverse[0]!.args.slice(0, 2)).toEqual([10.29, 105.75]);
    expect(calls.reverse[0]!.args[2]).toMatchObject({ limit: 1 });
    const res = { results: [] };
    calls.reverse[0]!.deferred.resolve(res);
    await flush();
    expect(h.result.current).toEqual({ data: res, loading: false, error: null });
    h.rerender({ geo, at: null });
    expect(h.result.current).toEqual({ data: null, loading: false, error: null });
  });
});
