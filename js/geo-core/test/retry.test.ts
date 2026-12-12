import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEzconGeo } from '../src/index.js';
import { RETRY_AFTER_CAP_S, RETRY_BASE_DELAY_MS, RETRY_MAX_DELAY_MS, retryDelayMs } from '../src/http.js';
import { catchError, jsonResponse, mockFetch } from './helpers.js';

const OK = { results: [] };
const err = (code: string) => ({ error: { code, message: 'x', request_id: 'req_1' } });
const POINTS = [
  { lat: 10.29, lng: 105.75 },
  { lat: 10.3, lng: 105.76 },
];

describe('retryDelayMs', () => {
  it('luỹ thừa có jitter: trong [exp/2, exp], exp = base·2^n, chặn trên', () => {
    for (let n = 0; n < 8; n++) {
      const exp = Math.min(RETRY_MAX_DELAY_MS, RETRY_BASE_DELAY_MS * 2 ** n);
      expect(retryDelayMs(n, undefined, () => 0)).toBe(exp / 2);
      expect(retryDelayMs(n, undefined, () => 1)).toBe(exp);
      const mid = retryDelayMs(n, undefined, () => 0.5)!;
      expect(mid).toBeGreaterThan(exp / 2);
      expect(mid).toBeLessThan(exp);
    }
  });

  it('theo Retry-After (không sớm hơn), quá mức chặn thì không thử lại', () => {
    expect(retryDelayMs(0, 2, () => 0)).toBe(2000);
    expect(retryDelayMs(3, 2, () => 1)).toBeGreaterThanOrEqual(2000);
    expect(retryDelayMs(0, RETRY_AFTER_CAP_S, () => 0)).toBe(RETRY_AFTER_CAP_S * 1000);
    expect(retryDelayMs(0, RETRY_AFTER_CAP_S + 1, () => 0)).toBeNull();
  });
});

describe('thử lại', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('GET gặp 503 thì thử lại sau giãn cách, rồi thành công', async () => {
    const fetch = mockFetch((_u, _i, n) => (n === 0 ? jsonResponse(503, err('unavailable')) : jsonResponse(200, OK)));
    const geo = createEzconGeo({ apiKey: 'k', fetch });
    const p = geo.autocomplete('cafe');
    await vi.advanceTimersByTimeAsync(RETRY_BASE_DELAY_MS / 2 - 1);
    expect(fetch.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch.calls).toHaveLength(2);
    await expect(p).resolves.toEqual(OK);
  });

  it('thử tối đa maxRetries lần, giãn cách tăng dần, rồi trả lỗi', async () => {
    const fetch = mockFetch(() => jsonResponse(503, err('unavailable')));
    const geo = createEzconGeo({ apiKey: 'k', fetch, maxRetries: 2 });
    const p = catchError(geo.reverse(10.29, 105.75));
    await vi.advanceTimersByTimeAsync(150);
    expect(fetch.calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(299);
    expect(fetch.calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch.calls).toHaveLength(3);
    const e = await p;
    expect(e.code).toBe('unavailable');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetch.calls).toHaveLength(3);
  });

  it('maxRetries: 0 thì không thử lại', async () => {
    const fetch = mockFetch(() => jsonResponse(503, err('unavailable')));
    const geo = createEzconGeo({ apiKey: 'k', fetch, maxRetries: 0 });
    await expect(geo.autocomplete('cafe')).rejects.toMatchObject({ code: 'unavailable', retryable: true });
    expect(fetch.calls).toHaveLength(1);
  });

  it('429 có Retry-After: chờ đúng Retry-After rồi thử lại', async () => {
    const fetch = mockFetch((_u, _i, n) =>
      n === 0 ? jsonResponse(429, err('rate_limited'), { 'retry-after': '2' }) : jsonResponse(200, OK),
    );
    const geo = createEzconGeo({ apiKey: 'k', fetch });
    const p = geo.autocomplete('cafe');
    await vi.advanceTimersByTimeAsync(1999);
    expect(fetch.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch.calls).toHaveLength(2);
    await expect(p).resolves.toEqual(OK);
  });

  it('Retry-After dạng ngày giờ HTTP', async () => {
    const at = new Date(Date.now() + 3000).toUTCString();
    const fetch = mockFetch((_u, _i, n) =>
      n === 0 ? jsonResponse(503, err('unavailable'), { 'retry-after': at }) : jsonResponse(200, OK),
    );
    const geo = createEzconGeo({ apiKey: 'k', fetch });
    const p = geo.autocomplete('cafe');
    await vi.advanceTimersByTimeAsync(2999);
    expect(fetch.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch.calls).toHaveLength(2);
    await p;
  });

  it(`Retry-After quá ${RETRY_AFTER_CAP_S} s: không thử lại, trả lỗi kèm retryAfterS`, async () => {
    const fetch = mockFetch(() => jsonResponse(429, err('rate_limited'), { 'retry-after': '30' }));
    const geo = createEzconGeo({ apiKey: 'k', fetch });
    const e = await catchError(geo.autocomplete('cafe'));
    expect(e).toMatchObject({ code: 'rate_limited', retryable: true, retryAfterS: 30 });
    expect(fetch.calls).toHaveLength(1);
  });

  it.each([
    [429, 'quota_exceeded', {}],
    [429, 'rate_limited', {}],
    [400, 'invalid_argument', {}],
    [401, 'invalid_key', {}],
    [403, 'scope_denied', {}],
    [404, 'not_found', {}],
    [422, 'route_unsnappable_point', {}],
    [500, 'internal', {}],
  ] as const)('không thử lại %d %s', async (status, code, headers) => {
    const fetch = mockFetch(() => jsonResponse(status, err(code), headers));
    const geo = createEzconGeo({ apiKey: 'k', fetch });
    await expect(geo.autocomplete('cafe')).rejects.toMatchObject({ code, retryable: false });
    expect(fetch.calls).toHaveLength(1);
  });

  it('502 trang HTML của proxy: unavailable, được thử lại', async () => {
    const fetch = mockFetch((_u, _i, n) =>
      n === 0 ? jsonResponse(502, '<html>Bad gateway</html>') : jsonResponse(200, OK),
    );
    const geo = createEzconGeo({ apiKey: 'k', fetch });
    const p = geo.autocomplete('cafe');
    await vi.advanceTimersByTimeAsync(1000);
    await expect(p).resolves.toEqual(OK);
    expect(fetch.calls).toHaveLength(2);
  });

  it('lỗi mạng được thử lại; hết lượt thì trả `network`', async () => {
    const fetch = mockFetch(() => {
      throw new TypeError('fetch failed');
    });
    const geo = createEzconGeo({ apiKey: 'k', fetch, maxRetries: 1 });
    const p = catchError(geo.autocomplete('cafe'));
    await vi.advanceTimersByTimeAsync(1000);
    const e = await p;
    expect(e).toMatchObject({ code: 'network', retryable: true, status: undefined });
    expect(e.message).toContain('fetch failed');
    expect(fetch.calls).toHaveLength(2);
  });

  it.each(['route', 'matrix'] as const)('không bao giờ thử lại POST (%s), kể cả lỗi tạm thời', async (call) => {
    const fetch = mockFetch(() => jsonResponse(503, err('unavailable'), { 'retry-after': '1' }));
    const geo = createEzconGeo({ apiKey: 'k', fetch, maxRetries: 5 });
    const p = call === 'route' ? geo.route(POINTS) : geo.matrix(POINTS, POINTS);
    const e = await catchError(p);
    expect(e).toMatchObject({ code: 'unavailable', retryable: true });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetch.calls).toHaveLength(1);
  });

  it('POST lỗi mạng cũng không thử lại', async () => {
    const fetch = mockFetch(() => Promise.reject(new TypeError('Network request failed')));
    const geo = createEzconGeo({ apiKey: 'k', fetch });
    await expect(geo.route(POINTS)).rejects.toMatchObject({ code: 'network' });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetch.calls).toHaveLength(1);
  });

  it('huỷ trong lúc chờ thử lại: trả `aborted`, không gửi thêm', async () => {
    const fetch = mockFetch(() => jsonResponse(503, err('unavailable'), { 'retry-after': '5' }));
    const geo = createEzconGeo({ apiKey: 'k', fetch });
    const ac = new AbortController();
    const p = catchError(geo.autocomplete('cafe', { signal: ac.signal }));
    await vi.advanceTimersByTimeAsync(1000);
    ac.abort();
    const e = await p;
    expect(e.code).toBe('aborted');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetch.calls).toHaveLength(1);
  });

  it('onKeyRejected chỉ gọi một lần cho mỗi yêu cầu', async () => {
    const onKeyRejected = vi.fn();
    const fetch = mockFetch(() => jsonResponse(403, err('key_inactive')));
    const geo = createEzconGeo({ apiKey: 'k', fetch, onKeyRejected });
    await expect(geo.autocomplete('cafe')).rejects.toMatchObject({ code: 'key_inactive' });
    expect(onKeyRejected).toHaveBeenCalledTimes(1);
  });
});
