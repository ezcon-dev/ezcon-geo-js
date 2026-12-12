import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SESSION_TTL_MS, createEzconGeo } from '../src/index.js';
import { jsonResponse, mockFetch, splitUrl } from './helpers.js';

const PLACE = {
  place_id: 'osm:n:1',
  name: 'Chợ Sa Đéc',
  address: 'Phường Sa Đéc, Đồng Tháp',
  type: 'poi',
  location: { lat: 10.29, lng: 105.75 },
};

function setup() {
  const fetch = mockFetch((url) =>
    url.includes('/places/') ? jsonResponse(200, PLACE) : jsonResponse(200, { results: [] }),
  );
  const geo = createEzconGeo({ apiKey: 'ezg_pk_test_x', fetch });
  const sessionOf = (i: number): string | undefined => splitUrl(fetch.calls[i]!.url).query.session;
  return { fetch, geo, sessionOf };
}

describe('phiên gợi ý tự quản', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T00:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('mở phiên ở lần gợi ý đầu, dùng lại cho các lần gõ tiếp', async () => {
    const { geo, sessionOf } = setup();
    await geo.autocomplete('ch');
    await geo.autocomplete('chợ');
    await geo.autocomplete('chợ sa');
    const s = sessionOf(0);
    expect(s).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    expect(sessionOf(1)).toBe(s);
    expect(sessionOf(2)).toBe(s);
  });

  it('place() gửi phiên đang mở rồi đóng nó; lần gõ sau mở phiên mới', async () => {
    const { geo, sessionOf } = setup();
    await geo.autocomplete('chợ sa đéc');
    const s1 = sessionOf(0);
    await geo.place('osm:n:1');
    expect(sessionOf(1)).toBe(s1);
    await geo.autocomplete('cafe');
    const s2 = sessionOf(2);
    expect(s2).toBeDefined();
    expect(s2).not.toBe(s1);
    // place() thứ hai không có phiên nào đang mở ngoài s2.
    await geo.place('osm:n:1');
    expect(sessionOf(3)).toBe(s2);
    await geo.place('osm:n:1');
    expect(sessionOf(4)).toBeUndefined();
  });

  it('place() khi chưa gợi ý thì không gửi session', async () => {
    const { geo, fetch, sessionOf } = setup();
    await geo.place('osm:n:1');
    expect(sessionOf(0)).toBeUndefined();
    expect(splitUrl(fetch.calls[0]!.url).rawQuery).toBe('');
  });

  it('phiên hết hạn sau 3 phút kể từ lúc mở', async () => {
    const { geo, sessionOf } = setup();
    await geo.autocomplete('chợ');
    const s1 = sessionOf(0);
    vi.advanceTimersByTime(SESSION_TTL_MS - 1);
    await geo.autocomplete('chợ s');
    expect(sessionOf(1)).toBe(s1);
    vi.advanceTimersByTime(1);
    await geo.autocomplete('chợ sa');
    const s2 = sessionOf(2);
    expect(s2).not.toBe(s1);
    // Phiên đã hết hạn không được gửi kèm place().
    vi.advanceTimersByTime(SESSION_TTL_MS);
    await geo.place('osm:n:1');
    expect(sessionOf(3)).toBeUndefined();
  });

  it('session truyền tay không đụng tới phiên tự quản', async () => {
    const { geo, sessionOf } = setup();
    await geo.autocomplete('chợ');
    const auto = sessionOf(0);
    await geo.autocomplete('chợ sa', { session: 'mine' });
    expect(sessionOf(1)).toBe('mine');
    await geo.place('osm:n:1', { session: 'mine' });
    expect(sessionOf(2)).toBe('mine');
    await geo.autocomplete('chợ sa đ');
    expect(sessionOf(3)).toBe(auto);
  });

  it('place() với session đúng bằng phiên tự quản thì đóng phiên đó', async () => {
    const { geo, sessionOf } = setup();
    await geo.autocomplete('chợ');
    const auto = sessionOf(0)!;
    await geo.place('osm:n:1', { session: auto });
    await geo.autocomplete('chợ');
    expect(sessionOf(2)).not.toBe(auto);
  });

  it('newSession() mở phiên mới và trả mã phiên', async () => {
    const { geo, sessionOf } = setup();
    await geo.autocomplete('chợ');
    const s1 = sessionOf(0);
    const s2 = geo.newSession();
    expect(s2).not.toBe(s1);
    expect(s2).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    await geo.autocomplete('chợ');
    expect(sessionOf(1)).toBe(s2);
  });

  it('lỗi kiểm đầu vào không mở phiên', async () => {
    const { geo, fetch } = setup();
    await expect(geo.autocomplete('a')).rejects.toMatchObject({ code: 'invalid_argument' });
    await geo.place('osm:n:1');
    expect(splitUrl(fetch.calls[0]!.url).query.session).toBeUndefined();
  });

  it('autoSession: false thì không tự gửi session', async () => {
    const fetch = mockFetch(() => jsonResponse(200, { results: [] }));
    const geo = createEzconGeo({ apiKey: 'k', fetch, autoSession: false });
    await geo.autocomplete('chợ');
    expect(splitUrl(fetch.calls[0]!.url).query).toEqual({ text: 'chợ' });
  });

  it('mã phiên dùng crypto.getRandomValues khi có, và khác nhau giữa các phiên', () => {
    const { geo } = setup();
    const spy = vi.spyOn(globalThis.crypto, 'getRandomValues');
    const ids = new Set(Array.from({ length: 200 }, () => geo.newSession()));
    expect(ids.size).toBe(200);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('không có crypto thì vẫn sinh được mã phiên', () => {
    vi.stubGlobal('crypto', undefined);
    try {
      const { geo } = setup();
      expect(geo.newSession()).toMatch(/^[A-Za-z0-9_-]{22}$/);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
