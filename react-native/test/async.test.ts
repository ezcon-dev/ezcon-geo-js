import { EzconGeoError } from '@ezcon/geo-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  autocompleteKey,
  createLatestTracker,
  deriveState,
  isAbortError,
  normalizeQuery,
  parseAutocompleteKey,
  parseReverseKey,
  parseRouteKey,
  reverseKey,
  routeKey,
  runLatest,
  type Settlement,
} from '../src/async.js';
import { deferred } from './helpers.js';

describe('normalizeQuery', () => {
  it('cắt khoảng trắng, đếm theo ký tự Unicode, null khi quá ngắn', () => {
    expect(normalizeQuery('  chợ  ', 2)).toBe('chợ');
    expect(normalizeQuery(' a ', 2)).toBeNull();
    expect(normalizeQuery('😀', 2)).toBeNull();
    expect(normalizeQuery('😀😀', 2)).toBe('😀😀');
    expect(normalizeQuery('', 0)).toBeNull();
    expect(normalizeQuery(null, 2)).toBeNull();
    expect(normalizeQuery(undefined, 2)).toBeNull();
  });
});

describe('khoá yêu cầu', () => {
  it('autocompleteKey ổn định theo giá trị, không theo đối tượng', () => {
    const a = autocompleteKey(' cafe ', { focus: { lat: 1, lng: 2 }, limit: 5, minLength: 2 });
    const b = autocompleteKey('cafe', { focus: { lat: 1, lng: 2 }, limit: 5, minLength: 2 });
    expect(a).toBe(b);
    expect(autocompleteKey('cafe', { focus: { lat: 1, lng: 3 }, limit: 5, minLength: 2 })).not.toBe(a);
    expect(autocompleteKey('c', { minLength: 2 })).toBeNull();
    expect(parseAutocompleteKey(a!)).toEqual({ text: 'cafe', focus: { lat: 1, lng: 2 }, limit: 5 });
    expect(parseAutocompleteKey(autocompleteKey('cafe', { focus: null, minLength: 2 })!)).toEqual({ text: 'cafe' });
  });

  it('routeKey: null khi chưa đủ điểm; điền mặc định; chỉ giữ lat/lng', () => {
    expect(routeKey(null, {})).toBeNull();
    expect(routeKey([{ lat: 1, lng: 2 }], {})).toBeNull();
    expect(routeKey([{ lat: 1, lng: 2 }, null], {})).toBeNull();
    expect(routeKey([undefined, { lat: 1, lng: 2 }], {})).toBeNull();
    const k = routeKey([{ lat: 1, lng: 2, name: 'x' } as never, { lat: 3, lng: 4 }], {});
    expect(parseRouteKey(k!)).toEqual({
      points: [
        { lat: 1, lng: 2 },
        { lat: 3, lng: 4 },
      ],
      mode: 'motorcycle',
      steps: true,
    });
    expect(routeKey([{ lat: 1, lng: 2 }, { lat: 3, lng: 4 }], { mode: 'car' })).not.toBe(k);
  });

  it('reverseKey', () => {
    expect(reverseKey(null, {})).toBeNull();
    expect(parseReverseKey(reverseKey({ lat: 1, lng: 2 }, { limit: 3 })!)).toEqual({ lat: 1, lng: 2, limit: 3 });
  });
});

describe('createLatestTracker', () => {
  it('mở yêu cầu mới thì huỷ yêu cầu cũ; chỉ yêu cầu mới nhất là hiện hành', () => {
    const t = createLatestTracker();
    const a = t.start();
    expect(a.isCurrent()).toBe(true);
    const b = t.start();
    expect(a.signal.aborted).toBe(true);
    expect(a.isCurrent()).toBe(false);
    expect(b.isCurrent()).toBe(true);
    t.cancel();
    expect(b.signal.aborted).toBe(true);
    expect(b.isCurrent()).toBe(false);
  });
});

describe('runLatest', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('chờ hết delay mới chạy; dọn trước hạn thì không chạy', async () => {
    const tracker = createLatestTracker();
    const task = vi.fn(() => Promise.resolve(1));
    const onSettled = vi.fn();
    const cleanup = runLatest({ tracker, delayMs: 250, task, onSettled });
    await vi.advanceTimersByTimeAsync(249);
    expect(task).not.toHaveBeenCalled();
    cleanup();
    await vi.advanceTimersByTimeAsync(1000);
    expect(task).not.toHaveBeenCalled();
    expect(onSettled).not.toHaveBeenCalled();

    runLatest({ tracker, delayMs: 250, task, onSettled });
    await vi.advanceTimersByTimeAsync(250);
    expect(task).toHaveBeenCalledTimes(1);
    expect(onSettled).toHaveBeenCalledWith({ ok: true, data: 1 });
  });

  it('delay 0 thì chạy ngay', () => {
    const task = vi.fn(() => new Promise<number>(() => {}));
    runLatest({ tracker: createLatestTracker(), delayMs: 0, task, onSettled: vi.fn() });
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('kết quả về sai thứ tự: chỉ nhận kết quả của yêu cầu mới nhất', async () => {
    const tracker = createLatestTracker();
    const first = deferred<string>();
    const second = deferred<string>();
    const settled: Settlement<string>[] = [];
    const signals: AbortSignal[] = [];
    runLatest({
      tracker,
      delayMs: 0,
      task: (s) => (signals.push(s), first.promise),
      onSettled: (r) => settled.push(r),
    });
    runLatest({
      tracker,
      delayMs: 0,
      task: (s) => (signals.push(s), second.promise),
      onSettled: (r) => settled.push(r),
    });
    expect(signals[0]!.aborted).toBe(true);
    second.resolve('mới');
    await vi.advanceTimersByTimeAsync(0);
    first.resolve('cũ'); // fetch giả bỏ qua signal và vẫn trả về muộn
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toEqual([{ ok: true, data: 'mới' }]);
  });

  it('lỗi huỷ bị bỏ qua; lỗi khác thành EzconGeoError', async () => {
    const onSettled = vi.fn();
    runLatest({
      tracker: createLatestTracker(),
      delayMs: 0,
      task: () => Promise.reject(new EzconGeoError({ code: 'aborted', message: 'x' })),
      onSettled,
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(onSettled).not.toHaveBeenCalled();

    runLatest({ tracker: createLatestTracker(), delayMs: 0, task: () => Promise.reject(new Error('boom')), onSettled });
    await vi.advanceTimersByTimeAsync(0);
    const r = onSettled.mock.calls[0]![0] as Settlement<never>;
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatchObject({ name: 'EzconGeoError', code: 'internal', message: 'boom' });
  });

  it('task ném lỗi đồng bộ cũng thành kết quả lỗi', async () => {
    const onSettled = vi.fn();
    runLatest({
      tracker: createLatestTracker(),
      delayMs: 0,
      task: () => {
        throw new EzconGeoError({ code: 'invalid_argument', message: 'x' });
      },
      onSettled,
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(onSettled).toHaveBeenCalledWith({ ok: false, error: expect.objectContaining({ code: 'invalid_argument' }) });
  });
});

describe('isAbortError', () => {
  it('nhận cả EzconGeoError aborted và AbortError chuẩn', () => {
    expect(isAbortError(new EzconGeoError({ code: 'aborted', message: 'x' }))).toBe(true);
    expect(isAbortError(new DOMException('x', 'AbortError'))).toBe(true);
    expect(isAbortError(new EzconGeoError({ code: 'network', message: 'x' }))).toBe(false);
    expect(isAbortError(null)).toBe(false);
  });
});

describe('deriveState', () => {
  const err = new EzconGeoError({ code: 'not_found', message: 'x' });
  it('các trạng thái', () => {
    expect(deriveState(null, { key: 'a', ok: true, data: [1] }, [])).toEqual({ data: [], loading: false, error: null });
    expect(deriveState('a', null, [])).toEqual({ data: [], loading: true, error: null });
    expect(deriveState('a', { key: 'a', ok: true, data: [1] }, [])).toEqual({ data: [1], loading: false, error: null });
    expect(deriveState('a', { key: 'a', ok: false, error: err }, [])).toEqual({ data: [], loading: false, error: err });
    // Đang tải khoá mới: giữ dữ liệu cũ, không giữ lỗi cũ.
    expect(deriveState('b', { key: 'a', ok: true, data: [1] }, [])).toEqual({ data: [1], loading: true, error: null });
    expect(deriveState('b', { key: 'a', ok: false, error: err }, [])).toEqual({ data: [], loading: true, error: null });
  });
});
