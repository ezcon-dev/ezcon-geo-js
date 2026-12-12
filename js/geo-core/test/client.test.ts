import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_BASE_URL,
  EzconGeoError,
  SDK_VERSION,
  createEzconGeo,
  isEzconGeoError,
  routeBounds,
  type AbortSignalLike,
  type FetchLike,
  type RouteResponse,
} from '../src/index.js';
import { catchError, jsonResponse, mockFetch, splitUrl } from './helpers.js';

const ROUTE: RouteResponse = {
  route: {
    distance_m: 1234,
    duration_s: 300,
    polyline: 'oddsRop_vhEwQcmAfbC{m@',
    polyline_precision: 6,
    bbox: [105.759, 10.29, 105.761, 10.2921],
    legs: [],
  },
};

describe('kiểu công khai', () => {
  it('AbortSignal và fetch thật gán được vào kiểu của SDK (không cần lib DOM)', () => {
    const signal: AbortSignalLike = new AbortController().signal;
    const f: FetchLike = fetch;
    expect(signal.aborted).toBe(false);
    expect(typeof f).toBe('function');
  });

  it('SDK_VERSION khớp package.json', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
    expect(SDK_VERSION).toBe(pkg.version);
    expect(SDK_VERSION).toBe('1.0.0');
  });
});

describe('header', () => {
  it('gắn Authorization, Accept, X-Ezg-Sdk mặc định js/1.0.0; không gắn header nền tảng khi không có platform', async () => {
    const fetch = mockFetch(() => jsonResponse(200, { results: [] }));
    await createEzconGeo({ apiKey: 'ezg_pk_test_abc', fetch }).autocomplete('cafe');
    const h = new Headers(fetch.calls[0]!.init.headers);
    expect(h.get('authorization')).toBe('Bearer ezg_pk_test_abc');
    expect(h.get('accept')).toBe('application/json');
    expect(h.get('x-ezg-sdk')).toBe('js/1.0.0');
    expect(h.get('x-ezg-platform')).toBeNull();
    expect(h.get('x-ezg-app-id')).toBeNull();
    expect(h.get('content-type')).toBeNull();
  });

  it('platform → X-Ezg-Platform, X-Ezg-App-Id; sdkName tuỳ chỉnh', async () => {
    const fetch = mockFetch(() => jsonResponse(200, ROUTE));
    const geo = createEzconGeo({
      apiKey: 'k',
      fetch,
      platform: { type: 'android', appId: 'vn.x.driver' },
      sdkName: 'react-native',
    });
    await geo.route([
      { lat: 1, lng: 2 },
      { lat: 3, lng: 4 },
    ]);
    const h = new Headers(fetch.calls[0]!.init.headers);
    expect(h.get('x-ezg-platform')).toBe('android');
    expect(h.get('x-ezg-app-id')).toBe('vn.x.driver');
    expect(h.get('x-ezg-sdk')).toBe('react-native/1.0.0');
    expect(h.get('content-type')).toBe('application/json');
  });
});

describe('khoá', () => {
  it('setApiKey: yêu cầu sau dùng khoá mới', async () => {
    const fetch = mockFetch(() => jsonResponse(200, { results: [] }));
    const geo = createEzconGeo({ apiKey: 'ezg_pk_test_old', fetch });
    await geo.autocomplete('cafe');
    geo.setApiKey('ezg_pk_test_new');
    await geo.autocomplete('cafe');
    expect(geo.apiKey).toBe('ezg_pk_test_new');
    expect(new Headers(fetch.calls[0]!.init.headers).get('authorization')).toBe('Bearer ezg_pk_test_old');
    expect(new Headers(fetch.calls[1]!.init.headers).get('authorization')).toBe('Bearer ezg_pk_test_new');
    expect(geo.styleUrl()).toContain('key=ezg_pk_test_new');
  });

  it('thiếu khoá: missing_key', () => {
    expect(() => createEzconGeo({ apiKey: '', fetch: mockFetch() })).toThrow(
      expect.objectContaining({ code: 'missing_key' }),
    );
    const geo = createEzconGeo({ apiKey: 'k', fetch: mockFetch() });
    expect(() => geo.setApiKey('  ')).toThrow(expect.objectContaining({ code: 'missing_key' }));
  });

  it('onKeyRejected nhận lỗi; lỗi trong callback không làm hỏng luồng trả lỗi', async () => {
    const fetch = mockFetch(() =>
      jsonResponse(401, { error: { code: 'invalid_key', message: 'x' } }, { 'x-request-id': 'req_h' }),
    );
    const onKeyRejected = vi.fn(() => {
      throw new Error('app bug');
    });
    const geo = createEzconGeo({ apiKey: 'k', fetch, onKeyRejected });
    const e = await catchError(geo.place('p1'));
    expect(e).toBeInstanceOf(EzconGeoError);
    expect(e).toMatchObject({ code: 'invalid_key', status: 401, requestId: 'req_h' });
    expect(onKeyRejected).toHaveBeenCalledTimes(1);
  });

  it('styleUrl từ chối khoá bí mật (khoá bí mật không được gửi qua ?key=)', () => {
    const geo = createEzconGeo({ apiKey: 'ezg_sk_test_abc', fetch: mockFetch(), allowSecretKey: true });
    expect(() => geo.styleUrl()).toThrow(expect.objectContaining({ code: 'invalid_key' }));
  });
});

describe('styleUrl', () => {
  it('mặc định streets, baseUrl mặc định', () => {
    const geo = createEzconGeo({ apiKey: 'ezg_pk_test_abc', fetch: mockFetch() });
    expect(geo.baseUrl).toBe(DEFAULT_BASE_URL);
    expect(geo.styleUrl()).toBe('https://gateway-geo.ezcon.vn/v1/styles/streets.json?key=ezg_pk_test_abc');
  });

  it.each([
    ['android', 'vn.x.driver', '&app=android%3Avn.x.driver'],
    ['ios', 'vn.x.Driver', '&app=ios%3Avn.x.Driver'],
    ['web', 'console', ''],
  ] as const)('app mặc định theo platform %s', (type, appId, suffix) => {
    const geo = createEzconGeo({ apiKey: 'K', fetch: mockFetch(), baseUrl: 'https://h/v1/', platform: { type, appId } });
    expect(geo.styleUrl('streets')).toBe(`https://h/v1/styles/streets.json?key=K${suffix}`);
  });

  it('app truyền tay thắng platform; chuỗi rỗng thì bỏ app', () => {
    const geo = createEzconGeo({ apiKey: 'K', fetch: mockFetch(), platform: { type: 'ios', appId: 'a.b' } });
    expect(geo.styleUrl('streets', { app: 'ios:c.d' })).toContain('&app=ios%3Ac.d');
    expect(geo.styleUrl('streets', { app: '' })).not.toContain('app=');
  });

  it('tên style lạ bị từ chối', () => {
    const geo = createEzconGeo({ apiKey: 'K', fetch: mockFetch() });
    expect(() => geo.styleUrl('../x')).toThrow(expect.objectContaining({ code: 'invalid_argument' }));
  });
});

describe('yêu cầu', () => {
  it('reverse nhận cả (lat, lng) và { lat, lng }', async () => {
    const fetch = mockFetch(() => jsonResponse(200, { results: [] }));
    const geo = createEzconGeo({ apiKey: 'k', fetch });
    await geo.reverse(10.5, 105.25, { limit: 2 });
    await geo.reverse({ lat: 10.5, lng: 105.25 }, { limit: 2 });
    expect(splitUrl(fetch.calls[0]!.url).query).toEqual({ lat: '10.5', lng: '105.25', limit: '2' });
    expect(fetch.calls[1]!.url).toBe(fetch.calls[0]!.url);
  });

  it('route: mặc định motorcycle + steps, chỉ gửi lat/lng của từng điểm', async () => {
    const fetch = mockFetch(() => jsonResponse(200, ROUTE));
    const geo = createEzconGeo({ apiKey: 'k', fetch });
    const res = await geo.route([{ lat: 1, lng: 2, name: 'A' } as never, { lat: 3, lng: 4 }], { steps: false });
    expect(JSON.parse(fetch.calls[0]!.init.body!)).toEqual({
      points: [
        { lat: 1, lng: 2 },
        { lat: 3, lng: 4 },
      ],
      mode: 'motorcycle',
      steps: false,
    });
    expect(routeBounds(res)).toEqual(ROUTE.route.bbox);
  });

  it('khoảng trắng trong query mã hoá thành %20; place_id mã hoá trong path', async () => {
    const fetch = mockFetch(() => jsonResponse(200, {}));
    const geo = createEzconGeo({ apiKey: 'k', fetch, baseUrl: 'https://api.example.test/v1', autoSession: false });
    await geo.autocomplete('chợ sa đéc');
    await geo.place('a/b?c');
    expect(fetch.calls[0]!.url).toBe('https://api.example.test/v1/autocomplete?text=ch%E1%BB%A3%20sa%20%C4%91%C3%A9c');
    expect(fetch.calls[1]!.url).toBe('https://api.example.test/v1/places/a%2Fb%3Fc');
  });

  it.each([
    ['autocomplete limit 0', (g: ReturnType<typeof createEzconGeo>) => g.autocomplete('cafe', { limit: 0 })],
    ['autocomplete limit 2.5', (g: ReturnType<typeof createEzconGeo>) => g.autocomplete('cafe', { limit: 2.5 })],
    ['autocomplete toàn khoảng trắng', (g: ReturnType<typeof createEzconGeo>) => g.autocomplete('   ')],
    ['autocomplete focus sai', (g: ReturnType<typeof createEzconGeo>) => g.autocomplete('cafe', { focus: { lat: 91, lng: 0 } })],
    ['place rỗng', (g: ReturnType<typeof createEzconGeo>) => g.place('')],
    ['place quá dài', (g: ReturnType<typeof createEzconGeo>) => g.place('x'.repeat(65))],
    ['reverse lat NaN', (g: ReturnType<typeof createEzconGeo>) => g.reverse(Number.NaN, 105)],
    ['reverse lng 181', (g: ReturnType<typeof createEzconGeo>) => g.reverse(10, 181)],
    ['reverse limit 11', (g: ReturnType<typeof createEzconGeo>) => g.reverse(10, 105, { limit: 11 })],
    ['route mode lạ', (g: ReturnType<typeof createEzconGeo>) => g.route([{ lat: 1, lng: 1 }, { lat: 2, lng: 2 }], { mode: 'bike' as never })],
    ['matrix không có đích', (g: ReturnType<typeof createEzconGeo>) => g.matrix([{ lat: 1, lng: 1 }], [])],
    ['matrix 26 đích', (g: ReturnType<typeof createEzconGeo>) => g.matrix([{ lat: 1, lng: 1 }], Array(26).fill({ lat: 1, lng: 1 }))],
  ])('kiểm đầu vào: %s', async (_n, call) => {
    const fetch = mockFetch();
    const e = await catchError(call(createEzconGeo({ apiKey: 'k', fetch })));
    expect(e).toMatchObject({ code: 'invalid_argument', retryable: false, status: undefined });
    expect(fetch.calls).toHaveLength(0);
  });

  it('text đếm theo ký tự Unicode: 200 ký tự có dấu vẫn hợp lệ', async () => {
    const fetch = mockFetch(() => jsonResponse(200, { results: [] }));
    const geo = createEzconGeo({ apiKey: 'k', fetch });
    await geo.autocomplete('đ'.repeat(200));
    await geo.autocomplete('😀😀');
    expect(fetch.calls).toHaveLength(2);
    await expect(geo.autocomplete('đ'.repeat(201))).rejects.toMatchObject({ code: 'invalid_argument' });
  });

  it('200 không phải JSON: internal', async () => {
    const fetch = mockFetch(() => jsonResponse(200, '<html>captive portal</html>'));
    const e = await catchError(createEzconGeo({ apiKey: 'k', fetch }).autocomplete('cafe'));
    expect(e).toMatchObject({ code: 'internal', status: 200 });
  });

  it.each([
    [400, 'invalid_argument'],
    [401, 'invalid_key'],
    [403, 'key_restricted'],
    [404, 'not_found'],
    [413, 'invalid_argument'],
    [429, 'rate_limited'],
    [500, 'internal'],
    [503, 'unavailable'],
    [504, 'unavailable'],
  ] as const)('body không có error.code: suy từ HTTP %d → %s', async (status, code) => {
    const fetch = mockFetch(() => jsonResponse(status, 'oops'));
    const e = await catchError(createEzconGeo({ apiKey: 'k', fetch, maxRetries: 0 }).autocomplete('cafe'));
    expect(e).toMatchObject({ code, status });
  });

  it('mã lỗi lạ từ server được giữ nguyên', async () => {
    const fetch = mockFetch(() => jsonResponse(403, { error: { code: 'future_code', message: 'm' } }));
    const e = await catchError(createEzconGeo({ apiKey: 'k', fetch }).autocomplete('cafe'));
    expect(e).toMatchObject({ code: 'future_code', message: 'm', retryable: false });
    expect(isEzconGeoError(e)).toBe(true);
  });
});

describe('tuỳ chọn khởi tạo', () => {
  it.each([
    ['baseUrl không phải http(s)', { baseUrl: 'ftp://x' }],
    ['timeoutMs âm', { timeoutMs: -1 }],
    ['maxRetries lẻ', { maxRetries: 1.5 }],
    ['platform lạ', { platform: { type: 'windows', appId: 'x' } }],
    ['appId rỗng', { platform: { type: 'ios', appId: '' } }],
  ])('%s → invalid_argument', (_n, extra) => {
    expect(() => createEzconGeo({ apiKey: 'k', fetch: mockFetch(), ...(extra as object) })).toThrow(
      expect.objectContaining({ code: 'invalid_argument' }),
    );
  });

  it('mặc định dùng fetch toàn cục lúc gọi', async () => {
    const fetch = mockFetch(() => jsonResponse(200, { results: [] }));
    vi.stubGlobal('fetch', fetch);
    try {
      await createEzconGeo({ apiKey: 'k' }).autocomplete('cafe');
      expect(fetch.calls).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('isEzconGeoError', () => {
  it('nhận cả lỗi từ bản sao gói khác (theo name + code)', () => {
    const foreign = Object.assign(new Error('x'), { name: 'EzconGeoError', code: 'network' });
    expect(isEzconGeoError(foreign)).toBe(true);
    expect(isEzconGeoError(new Error('x'))).toBe(false);
    expect(isEzconGeoError(null)).toBe(false);
  });
});
