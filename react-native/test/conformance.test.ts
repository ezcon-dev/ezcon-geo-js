/**
 * Ca kiểm thử chung `sdk/conformance/*.json`, chạy qua đường dùng của app React Native
 * (`createEzconGeoForApp` + các tiện ích xuất lại). File được đọc lúc chạy test.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  createEzconGeoForApp,
  decodePolyline,
  formatDistance,
  formatDuration,
  keyKind,
  type EzconGeo,
  type FetchInit,
  type LatLng,
  type TravelMode,
} from '../src/index.js';

function load<T>(name: string): T {
  return JSON.parse(readFileSync(resolve(import.meta.dirname, '../../conformance', name), 'utf8')) as T;
}

type Args = Record<string, unknown>;
const requests = load<{
  config: { base_url: string; api_key: string };
  required_headers: Record<string, string>;
  cases: { call: string; args: Args; method?: string; path?: string; query?: Record<string, string>; body?: unknown; url?: string }[];
  client_side_validation: { call: string; args: Args; expect_code: string }[];
  mobile_rejects_secret_key: { api_key: string; expect_code: string };
}>('requests.json');
const errors = load<{
  cases: { status: number; body: unknown; headers: Record<string, string>; expect: { code: string; retryable: boolean; key_rejected: boolean; retry_after_s?: number } }[];
}>('errors.json');
const polyline = load<{ cases: { precision: number; encoded: string; points: LatLng[] }[] }>('polyline.json');
const format = load<{ distance: { m: number; text: string }[]; duration: { s: number; text: string }[] }>('format.json');
const keyFormat = load<{ generated: { key: string; kind: string }[] }>('key_format.json');

function recordingFetch(status = 200, body: unknown = {}, headers: Record<string, string> = {}) {
  const calls: { url: string; init: FetchInit }[] = [];
  const fetch = (url: string, init: FetchInit) => {
    calls.push({ url, init });
    return Promise.resolve(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers }));
  };
  return { fetch, calls };
}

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
      return geo.route(a.points as LatLng[], { mode: a.mode as TravelMode | undefined, steps: a.steps as boolean | undefined });
    case 'matrix':
      return geo.matrix(a.sources as LatLng[], a.destinations as LatLng[], { mode: a.mode as TravelMode | undefined });
    case 'styleUrl':
      return geo.styleUrl(a.style as string | undefined, { app: a.app as string | undefined });
    default:
      throw new Error(`Hàm lạ: ${call}`);
  }
}

describe('conformance qua createEzconGeoForApp', () => {
  const { config } = requests;

  // Như ở geo-core: requests.json không tính phiên gợi ý tự sinh, nên tắt autoSession cho các ca này.
  it.each(requests.cases.map((c, i) => [`${i}: ${c.call}`, c] as const))('requests.json — %s', async (_n, c) => {
    const { fetch, calls } = recordingFetch();
    const geo = createEzconGeoForApp({
      apiKey: config.api_key,
      appId: 'vn.x.driver',
      baseUrl: config.base_url,
      fetch,
      maxRetries: 0,
      autoSession: false,
    });
    if (c.url !== undefined) {
      expect(invoke(geo, c.call, c.args)).toBe(c.url);
      return;
    }
    await invoke(geo, c.call, c.args);
    const { url, init } = calls[0]!;
    expect(init.method).toBe(c.method);
    const [path, qs = ''] = url.split('?') as [string, string?];
    expect(path).toBe(`${config.base_url}${c.path}`);
    expect(Object.fromEntries(new URLSearchParams(qs))).toEqual(c.query ?? {});
    const h = new Headers(init.headers);
    for (const [name, value] of Object.entries(requests.required_headers)) {
      expect(h.get(name)).toBe(value.replace('KEY', config.api_key));
    }
    if (c.body !== undefined) expect(JSON.parse(init.body!)).toEqual(c.body);
  });

  it.each(requests.client_side_validation.map((c, i) => [`${i}: ${c.call}`, c] as const))(
    'client_side_validation — %s',
    async (_n, c) => {
      const { fetch, calls } = recordingFetch();
      const geo = createEzconGeoForApp({ apiKey: config.api_key, appId: 'a.b', baseUrl: config.base_url, fetch });
      await expect(invoke(geo, c.call, c.args)).rejects.toMatchObject({ code: c.expect_code });
      expect(calls).toHaveLength(0);
    },
  );

  it('mobile_rejects_secret_key (kể cả khi chạy trên Node)', () => {
    const { api_key, expect_code } = requests.mobile_rejects_secret_key;
    const { fetch, calls } = recordingFetch();
    expect(() => createEzconGeoForApp({ apiKey: api_key, appId: 'a.b', fetch })).toThrow(
      expect.objectContaining({ code: expect_code }),
    );
    expect(calls).toHaveLength(0);
  });

  it.each(errors.cases.map((c) => [`${c.status} ${c.expect.code}`, c] as const))('errors.json — %s', async (_n, c) => {
    const { fetch } = recordingFetch(c.status, c.body, c.headers);
    const onKeyRejected = vi.fn();
    const geo = createEzconGeoForApp({ apiKey: 'KEY', appId: 'a.b', fetch, onKeyRejected, maxRetries: 0 });
    const err = await geo.autocomplete('cafe').then(
      () => null,
      (e: unknown) => e as Record<string, unknown>,
    );
    expect(err).toMatchObject({ code: c.expect.code, retryable: c.expect.retryable, status: c.status });
    expect(err!.retryAfterS).toBe(c.expect.retry_after_s);
    expect(onKeyRejected).toHaveBeenCalledTimes(c.expect.key_rejected ? 1 : 0);
  });

  it('polyline.json', () => {
    for (const c of polyline.cases) {
      const pts = decodePolyline(c.encoded, c.precision);
      expect(pts).toHaveLength(c.points.length);
      pts.forEach((p, i) => {
        expect(Math.abs(p.lat - c.points[i]!.lat)).toBeLessThanOrEqual(1e-9);
        expect(Math.abs(p.lng - c.points[i]!.lng)).toBeLessThanOrEqual(1e-9);
      });
    }
  });

  it('format.json', () => {
    for (const c of format.distance) expect(formatDistance(c.m)).toBe(c.text);
    for (const c of format.duration) expect(formatDuration(c.s)).toBe(c.text);
  });

  it('key_format.json (tiền tố): app nhận khoá công khai, từ chối khoá bí mật', () => {
    for (const c of keyFormat.generated) {
      expect(keyKind(c.key)).toBe(c.kind);
      const create = () => createEzconGeoForApp({ apiKey: c.key, appId: 'a.b', fetch: recordingFetch().fetch });
      if (c.kind === 'secret') expect(create).toThrow(expect.objectContaining({ code: 'invalid_key' }));
      else expect(create().apiKey).toBe(c.key);
    }
  });
});
