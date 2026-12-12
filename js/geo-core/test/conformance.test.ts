/**
 * Ca kiểm thử chung `sdk/conformance/*.json` (chạy trên mọi SDK). File được đọc lúc chạy test.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createEzconGeo,
  decodePolyline,
  encodePolyline,
  formatDistance,
  formatDuration,
  keyKind,
  type EzconGeo,
  type LatLng,
  type TravelMode,
} from '../src/index.js';
import { catchError, jsonResponse, loadConformance, mockFetch, splitUrl } from './helpers.js';

type Args = Record<string, unknown>;

interface RequestCase {
  call: string;
  args: Args;
  method?: string;
  path?: string;
  query?: Record<string, string>;
  body?: unknown;
  url?: string;
}

interface RequestsFile {
  config: { base_url: string; api_key: string };
  required_headers: Record<string, string>;
  cases: RequestCase[];
  client_side_validation: { call: string; args: Args; expect_code: string }[];
  mobile_rejects_secret_key: { api_key: string; expect_code: string };
}

interface ErrorsFile {
  cases: {
    status: number;
    body: unknown;
    headers: Record<string, string>;
    expect: { code: string; retryable: boolean; key_rejected: boolean; retry_after_s?: number };
  }[];
}

interface PolylineFile {
  cases: { precision: number; encoded: string; points: LatLng[] }[];
}

interface FormatFile {
  distance: { m: number; text: string }[];
  duration: { s: number; text: string }[];
}

interface KeyFormatFile {
  generated: { key: string; kind: 'publishable' | 'secret' }[];
  invalid: { key: string; why: string }[];
}

const requests = loadConformance<RequestsFile>('requests.json');
const errors = loadConformance<ErrorsFile>('errors.json');
const polyline = loadConformance<PolylineFile>('polyline.json');
const format = loadConformance<FormatFile>('format.json');
const keyFormat = loadConformance<KeyFormatFile>('key_format.json');

/** Gọi hàm SDK theo tên và tham số của ca kiểm thử. */
function invoke(geo: EzconGeo, call: string, a: Args): Promise<unknown> | string {
  switch (call) {
    case 'autocomplete':
      return geo.autocomplete(a.text as string, {
        focus: a.focus as LatLng | undefined,
        limit: a.limit as number | undefined,
        session: a.session as string | undefined,
      });
    case 'place':
      return geo.place(a.place_id as string, { session: a.session as string | undefined });
    case 'reverse':
      return geo.reverse(a.lat as number, a.lng as number, { limit: a.limit as number | undefined });
    case 'route':
      return geo.route(a.points as LatLng[], {
        mode: a.mode as TravelMode | undefined,
        steps: a.steps as boolean | undefined,
      });
    case 'matrix':
      return geo.matrix(a.sources as LatLng[], a.destinations as LatLng[], { mode: a.mode as TravelMode | undefined });
    case 'styleUrl':
      return geo.styleUrl(a.style as string | undefined, { app: a.app as string | undefined });
    default:
      throw new Error(`Ca kiểm thử gọi hàm lạ: ${call}`);
  }
}

describe('conformance/requests.json', () => {
  const { config } = requests;

  // requests.json không tính tới phiên gợi ý do SDK tự sinh (ca `autocomplete {text}` mong query
  // chỉ có `text`), nên các ca yêu cầu chạy với `autoSession: false`. Ca ngay sau kiểm rằng với
  // mặc định (`autoSession: true`) SDK gửi đúng query đó cộng thêm đúng một `session` tự sinh.

  it.each(requests.cases.map((c, i) => [`${i}: ${c.call} ${c.path ?? c.url ?? ''}`, c] as const))(
    'gửi đúng yêu cầu — %s',
    async (_name, c) => {
      const fetch = mockFetch(() => jsonResponse(200, {}));
      const geo = createEzconGeo({
        apiKey: config.api_key,
        baseUrl: config.base_url,
        fetch,
        maxRetries: 0,
        autoSession: false,
      });

      if (c.url !== undefined) {
        expect(invoke(geo, c.call, c.args)).toBe(c.url);
        expect(fetch.calls).toHaveLength(0);
        return;
      }

      await invoke(geo, c.call, c.args);
      expect(fetch.calls).toHaveLength(1);
      const { url, init } = fetch.calls[0]!;
      expect(init.method).toBe(c.method);

      const { path, query, rawQuery } = splitUrl(url);
      expect(path).toBe(`${config.base_url}${c.path}`);
      expect(query).toEqual(c.query ?? {});
      // Không lặp khoá trong query.
      expect(new URLSearchParams(rawQuery).size).toBe(Object.keys(c.query ?? {}).length);

      const headers = new Headers(init.headers);
      for (const [name, value] of Object.entries(requests.required_headers)) {
        expect(headers.get(name)).toBe(value.replace('KEY', config.api_key));
      }

      if (c.body !== undefined) {
        expect(headers.get('content-type')).toBe('application/json');
        expect(JSON.parse(init.body!)).toEqual(c.body);
      } else {
        expect(init.body).toBeUndefined();
      }
    },
  );

  it.each(
    requests.cases
      .filter((c) => c.call === 'autocomplete' && c.args.session === undefined)
      .map((c, i) => [`${i}: ${JSON.stringify(c.args)}`, c] as const),
  )('autoSession mặc định: query như ca kiểm thử + một `session` tự sinh — %s', async (_name, c) => {
    const fetch = mockFetch(() => jsonResponse(200, { results: [] }));
    const geo = createEzconGeo({ apiKey: config.api_key, baseUrl: config.base_url, fetch });
    await invoke(geo, c.call, c.args);
    const { session, ...rest } = splitUrl(fetch.calls[0]!.url).query;
    expect(rest).toEqual(c.query);
    expect(session).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
  });

  it.each(requests.client_side_validation.map((c, i) => [`${i}: ${c.call}`, c] as const))(
    'kiểm đầu vào phía SDK, không gửi — %s',
    async (_name, c) => {
      const fetch = mockFetch();
      const geo = createEzconGeo({ apiKey: config.api_key, baseUrl: config.base_url, fetch });
      const err = await catchError(invoke(geo, c.call, c.args) as Promise<unknown>);
      expect(err.code).toBe(c.expect_code);
      expect(fetch.calls).toHaveLength(0);
    },
  );

  describe('mobile_rejects_secret_key', () => {
    const { api_key: secretKey, expect_code } = requests.mobile_rejects_secret_key;

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('allowSecretKey=false: từ chối ngay khi khởi tạo, không gửi gì', () => {
      const fetch = mockFetch();
      expect(() => createEzconGeo({ apiKey: secretKey, fetch, allowSecretKey: false })).toThrow(
        expect.objectContaining({ code: expect_code }),
      );
      expect(fetch.calls).toHaveLength(0);
    });

    it('mặc định trong trình duyệt (có window): từ chối', () => {
      vi.stubGlobal('window', {});
      expect(() => createEzconGeo({ apiKey: secretKey, fetch: mockFetch() })).toThrow(
        expect.objectContaining({ code: expect_code }),
      );
    });

    it('mặc định trong React Native (navigator.product): từ chối', () => {
      vi.stubGlobal('navigator', { product: 'ReactNative' });
      expect(() => createEzconGeo({ apiKey: secretKey, fetch: mockFetch() })).toThrow(
        expect.objectContaining({ code: expect_code }),
      );
    });

    it('setApiKey cũng từ chối khoá bí mật trên app', () => {
      const geo = createEzconGeo({ apiKey: 'ezg_pk_test_x', fetch: mockFetch(), allowSecretKey: false });
      expect(() => geo.setApiKey(secretKey)).toThrow(expect.objectContaining({ code: expect_code }));
      expect(geo.apiKey).toBe('ezg_pk_test_x');
    });

    it('mặc định trên Node (server): nhận khoá bí mật', async () => {
      const fetch = mockFetch();
      const geo = createEzconGeo({ apiKey: secretKey, fetch });
      await geo.reverse(10.2918, 105.759);
      expect(new Headers(fetch.calls[0]!.init.headers).get('authorization')).toBe(`Bearer ${secretKey}`);
    });
  });
});

describe('conformance/errors.json', () => {
  it.each(errors.cases.map((c) => [`${c.status} ${c.expect.code}`, c] as const))('ánh xạ lỗi — %s', async (_n, c) => {
    for (const call of ['GET', 'POST'] as const) {
      const fetch = mockFetch(() => jsonResponse(c.status, c.body, c.headers));
      const onKeyRejected = vi.fn();
      const geo = createEzconGeo({ apiKey: 'KEY', fetch, onKeyRejected, maxRetries: 0 });
      const p =
        call === 'GET'
          ? geo.autocomplete('cafe')
          : geo.route([
              { lat: 10.29, lng: 105.75 },
              { lat: 10.3, lng: 105.76 },
            ]);
      const err = await catchError(p);

      expect(err.name).toBe('EzconGeoError');
      expect(err.code).toBe(c.expect.code);
      expect(err.retryable).toBe(c.expect.retryable);
      expect(err.status).toBe(c.status);
      expect(err.retryAfterS).toBe(c.expect.retry_after_s);
      const body = c.body as { error?: { request_id?: string } };
      if (typeof body === 'object' && body.error?.request_id) expect(err.requestId).toBe(body.error.request_id);
      if (c.expect.key_rejected) {
        expect(onKeyRejected).toHaveBeenCalledTimes(1);
        expect(onKeyRejected).toHaveBeenCalledWith(err);
      } else {
        expect(onKeyRejected).not.toHaveBeenCalled();
      }
      expect(fetch.calls).toHaveLength(1);
    }
  });
});

describe('conformance/polyline.json', () => {
  it.each(polyline.cases.map((c) => [JSON.stringify(c.encoded), c] as const))('giải mã %s', (_n, c) => {
    const points = decodePolyline(c.encoded, c.precision);
    expect(points).toHaveLength(c.points.length);
    points.forEach((p, i) => {
      expect(Math.abs(p.lat - c.points[i]!.lat)).toBeLessThanOrEqual(1e-9);
      expect(Math.abs(p.lng - c.points[i]!.lng)).toBeLessThanOrEqual(1e-9);
    });
  });

  it.each(polyline.cases.map((c) => [JSON.stringify(c.encoded), c] as const))('mã hoá ngược %s', (_n, c) => {
    expect(encodePolyline(c.points, c.precision)).toBe(c.encoded);
  });
});

describe('conformance/format.json', () => {
  it.each(format.distance.map((c) => [c.m, c.text] as const))('formatDistance(%d) = %s', (m, text) => {
    expect(formatDistance(m)).toBe(text);
  });
  it.each(format.duration.map((c) => [c.s, c.text] as const))('formatDuration(%d) = %s', (s, text) => {
    expect(formatDuration(s)).toBe(text);
  });
});

describe('conformance/key_format.json (chỉ phần tiền tố)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(keyFormat.generated.map((c) => [c.key, c] as const))('%s', (_k, c) => {
    expect(keyKind(c.key)).toBe(c.kind);
    // Trên app/trình duyệt: nhận khoá công khai, từ chối khoá bí mật.
    vi.stubGlobal('window', {});
    const create = () => createEzconGeo({ apiKey: c.key, fetch: mockFetch() });
    if (c.kind === 'secret') {
      expect(create).toThrow(expect.objectContaining({ code: 'invalid_key' }));
    } else {
      expect(create().apiKey).toBe(c.key);
    }
  });

  it('tiền tố lạ không phải khoá công khai hay bí mật', () => {
    const wrongKind = keyFormat.invalid.find((c) => c.key.startsWith('ezg_xx_'));
    expect(wrongKind).toBeDefined();
    expect(keyKind(wrongKind!.key)).toBe('unknown');
  });
});
