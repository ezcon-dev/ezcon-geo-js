import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_TIMEOUT_MS, createEzconGeo, type ResponseLike } from '../src/index.js';
import { catchError, hangingFetch, jsonResponse, mockFetch } from './helpers.js';

describe('thời gian chờ và huỷ', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('mặc định 10 s; hết giờ thì huỷ fetch và trả `network` (retryable)', async () => {
    expect(DEFAULT_TIMEOUT_MS).toBe(10_000);
    const fetch = hangingFetch();
    const geo = createEzconGeo({ apiKey: 'k', fetch, maxRetries: 0 });
    const p = catchError(geo.autocomplete('cafe'));
    await vi.advanceTimersByTimeAsync(9_999);
    const signal = fetch.calls[0]!.init.signal as AbortSignal;
    expect(signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const e = await p;
    expect(e).toMatchObject({ code: 'network', retryable: true });
    expect(e.message).toContain('10000 ms');
    expect(signal.aborted).toBe(true);
  });

  it('timeoutMs tuỳ chỉnh, áp cho từng lần thử; GET hết giờ được thử lại', async () => {
    const fetch = hangingFetch();
    const geo = createEzconGeo({ apiKey: 'k', fetch, timeoutMs: 1000, maxRetries: 1 });
    const p = catchError(geo.autocomplete('cafe'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetch.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(150); // giãn cách
    expect(fetch.calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1000);
    expect((await p).code).toBe('network');
  });

  it('hết giờ cả khi fetch tiêm vào bỏ qua signal', async () => {
    const fetch = mockFetch(() => new Promise<ResponseLike>(() => {}));
    const geo = createEzconGeo({ apiKey: 'k', fetch, timeoutMs: 500, maxRetries: 0 });
    const p = catchError(geo.reverse({ lat: 10, lng: 105 }));
    await vi.advanceTimersByTimeAsync(500);
    expect((await p).code).toBe('network');
  });

  it('hết giờ khi đang đọc body', async () => {
    const fetch = mockFetch(() => ({
      status: 200,
      headers: new Headers(),
      text: () => new Promise<string>(() => {}),
    }));
    const geo = createEzconGeo({ apiKey: 'k', fetch, timeoutMs: 500, maxRetries: 0 });
    const p = catchError(geo.autocomplete('cafe'));
    await vi.advanceTimersByTimeAsync(500);
    expect((await p).code).toBe('network');
  });

  it('người gọi huỷ: trả `aborted`, huỷ fetch, không thử lại', async () => {
    const fetch = hangingFetch();
    const geo = createEzconGeo({ apiKey: 'k', fetch });
    const ac = new AbortController();
    const p = catchError(geo.autocomplete('cafe', { signal: ac.signal }));
    await vi.advanceTimersByTimeAsync(10);
    ac.abort();
    const e = await p;
    expect(e).toMatchObject({ code: 'aborted', retryable: false });
    expect((fetch.calls[0]!.init.signal as AbortSignal).aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetch.calls).toHaveLength(1);
  });

  it('signal đã huỷ từ trước: không gửi', async () => {
    const fetch = mockFetch();
    const geo = createEzconGeo({ apiKey: 'k', fetch });
    const ac = new AbortController();
    ac.abort();
    await expect(geo.autocomplete('cafe', { signal: ac.signal })).rejects.toMatchObject({ code: 'aborted' });
    expect(fetch.calls).toHaveLength(0);
  });

  it('xong việc thì dọn timer và listener (không rò rỉ)', async () => {
    const fetch = mockFetch(() => jsonResponse(200, { results: [] }));
    const geo = createEzconGeo({ apiKey: 'k', fetch });
    const ac = new AbortController();
    const remove = vi.spyOn(ac.signal, 'removeEventListener');
    await geo.autocomplete('cafe', { signal: ac.signal });
    expect(vi.getTimerCount()).toBe(0);
    expect(remove).toHaveBeenCalled();
  });
});
