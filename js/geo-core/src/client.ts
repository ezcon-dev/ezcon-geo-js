import { EzconGeoError, KEY_REJECTED_CODES, invalidArgument } from './errors.js';
import { buildQuery, send, type HttpConfig, type QueryValue } from './http.js';
import { isSecretKey } from './keys.js';
import { globalFetch, isServerRuntime, randomId, type AbortSignalLike, type FetchLike } from './runtime.js';
import { SessionManager } from './session.js';
import type {
  AutocompleteResponse,
  LatLng,
  MatrixResponse,
  Place,
  ReverseResponse,
  RouteResponse,
  StyleName,
  TravelMode,
} from './types.js';
import {
  LIMITS,
  checkBoolean,
  checkId,
  checkLat,
  checkLatLng,
  checkLimit,
  checkLng,
  checkMode,
  checkPoints,
  checkText,
} from './validate.js';
import { SDK_VERSION } from './version.js';

/** Địa chỉ gốc mặc định của API v1. */
export const DEFAULT_BASE_URL = 'https://gateway-geo.ezcon.vn/v1';
export const DEFAULT_TIMEOUT_MS = 10_000;
export const DEFAULT_MAX_RETRIES = 2;

/** Nền tảng của app, dùng cho ràng buộc khoá công khai. */
export interface PlatformInfo {
  type: 'android' | 'ios' | 'web';
  /** Package name (Android), bundle ID (iOS), hoặc tên app web. */
  appId: string;
}

export interface EzconGeoOptions {
  /**
   * Khoá API. App di động và web dùng khoá công khai `ezg_pk_…`, lấy từ server của chính app lúc
   * khởi động; không viết cứng trong mã.
   */
  apiKey: string;
  /** Mặc định `https://gateway-geo.ezcon.vn/v1`. */
  baseUrl?: string;
  /** Gửi header `X-Ezg-Platform` + `X-Ezg-App-Id`; với android/ios còn dùng cho `?app=` của style. */
  platform?: PlatformInfo;
  /** Thời gian chờ mỗi lần gửi (ms). Mặc định 10000. */
  timeoutMs?: number;
  /** Số lần thử lại tối đa cho GET khi lỗi tạm thời. Mặc định 2. */
  maxRetries?: number;
  /** Gọi khi khoá bị từ chối (`invalid_key`, `key_inactive`): app nên lấy lại cấu hình từ server. */
  onKeyRejected?: (error: EzconGeoError) => void;
  /** `fetch` riêng (test, proxy...). Mặc định dùng `fetch` toàn cục. */
  fetch?: FetchLike;
  /**
   * Cho phép khoá bí mật `ezg_sk_…`. Mặc định chỉ `true` khi chạy trên Node (server);
   * trình duyệt và React Native từ chối khoá bí mật.
   */
  allowSecretKey?: boolean;
  /**
   * SDK tự quản phiên gợi ý khi không truyền `session`. Mặc định `true`.
   * Server phục vụ nhiều người dùng nên tắt và tự truyền `session` cho từng người,
   * để phiên của người này không lẫn với người khác.
   */
  autoSession?: boolean;
  /** Tên SDK trong header `X-Ezg-Sdk`. Mặc định `js`. */
  sdkName?: string;
  /** Phiên bản SDK trong header `X-Ezg-Sdk`. Mặc định phiên bản của `@ezcon/geo-core`. */
  sdkVersion?: string;
}

/** Tham số chung: huỷ yêu cầu bằng `AbortSignal`. */
export interface RequestOptions {
  signal?: AbortSignalLike;
}

export interface AutocompleteOptions extends RequestOptions {
  /** Điểm ưu tiên (thường là vị trí người dùng). */
  focus?: LatLng;
  /** 1–10, mặc định của server là 5. */
  limit?: number;
  /** Mã phiên tự quản. Bỏ trống để SDK tự quản phiên. */
  session?: string;
}

export interface PlaceOptions extends RequestOptions {
  /** Mã phiên tự quản. Bỏ trống để SDK gửi phiên gợi ý đang mở rồi đóng nó. */
  session?: string;
}

export interface ReverseOptions extends RequestOptions {
  /** 1–10, mặc định của server là 3. */
  limit?: number;
}

export interface RouteOptions extends RequestOptions {
  /** Mặc định `motorcycle`. */
  mode?: TravelMode;
  /** Có trả các bước chỉ đường không. Mặc định `true`. */
  steps?: boolean;
}

export interface MatrixOptions extends RequestOptions {
  /** Mặc định `motorcycle`. */
  mode?: TravelMode;
}

export interface StyleUrlOptions {
  /**
   * `android:<package>` hoặc `ios:<bundle id>`. Mặc định suy từ `platform` (android/ios).
   * Truyền chuỗi rỗng để không gắn `app`.
   */
  app?: string;
}

/** Client EZCON Geo API v1. */
export interface EzconGeo {
  /** Địa chỉ gốc đang dùng (không có `/` ở cuối). */
  readonly baseUrl: string;
  readonly platform: PlatformInfo | undefined;
  /** Khoá đang dùng. */
  readonly apiKey: string;
  /**
   * Đổi khoá lúc chạy. Yêu cầu mới dùng khoá mới; bản đồ đang mở giữ style (và khoá) cũ,
   * lần mở bản đồ sau mới dùng khoá mới.
   */
  setApiKey(key: string): void;
  /** Gợi ý khi gõ (không có toạ độ). Gọi `place()` để lấy toạ độ. */
  autocomplete(text: string, options?: AutocompleteOptions): Promise<AutocompleteResponse>;
  /** Chi tiết địa điểm; đóng phiên gợi ý. */
  place(placeId: string, options?: PlaceOptions): Promise<Place>;
  /** Toạ độ → địa chỉ (nhiều ứng viên, xếp theo khoảng cách). */
  reverse(lat: number, lng: number, options?: ReverseOptions): Promise<ReverseResponse>;
  reverse(point: LatLng, options?: ReverseOptions): Promise<ReverseResponse>;
  /** Chỉ đường qua 2–8 điểm. */
  route(points: readonly LatLng[], options?: RouteOptions): Promise<RouteResponse>;
  /** Ma trận thời gian và quãng đường, tối đa 25×25. */
  matrix(sources: readonly LatLng[], destinations: readonly LatLng[], options?: MatrixOptions): Promise<MatrixResponse>;
  /** URL style MapLibre (`/styles/{style}.json?key=…&app=…`). Chỉ nhận khoá công khai. */
  styleUrl(style?: StyleName, options?: StyleUrlOptions): string;
  /** Mở phiên gợi ý mới (bỏ phiên đang mở) và trả mã phiên. */
  newSession(): string;
}

function fail(message: string): never {
  throw invalidArgument(message);
}

function normalizeBaseUrl(url: unknown): string {
  if (typeof url !== 'string' || !/^https?:\/\/[^/]/i.test(url)) fail('`baseUrl` phải là URL http(s)');
  return url.replace(/\/+$/, '');
}

function normalizePlatform(platform: unknown): PlatformInfo | undefined {
  if (platform === undefined) return undefined;
  const { type, appId } = (typeof platform === 'object' && platform !== null ? platform : {}) as Partial<PlatformInfo>;
  if (type !== 'android' && type !== 'ios' && type !== 'web') {
    fail('`platform.type` phải là "android", "ios" hoặc "web"');
  }
  if (typeof appId !== 'string' || appId.trim() === '') fail('`platform.appId` không được rỗng');
  return { type, appId };
}

class EzconGeoClient implements EzconGeo {
  readonly baseUrl: string;
  readonly platform: PlatformInfo | undefined;
  private key = '';
  private readonly allowSecretKey: boolean;
  private readonly http: HttpConfig;
  private readonly sdkHeader: string;
  private readonly onKeyRejected: ((error: EzconGeoError) => void) | undefined;
  private readonly sessions: SessionManager;
  private readonly autoSession: boolean;

  constructor(options: EzconGeoOptions) {
    if (typeof options !== 'object' || options === null) fail('Thiếu tuỳ chọn khởi tạo');
    this.baseUrl = normalizeBaseUrl(options.baseUrl ?? DEFAULT_BASE_URL);
    this.platform = normalizePlatform(options.platform);
    this.allowSecretKey = options.allowSecretKey ?? isServerRuntime();

    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    if (typeof timeoutMs !== 'number' || !Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      fail('`timeoutMs` phải là số dương');
    }
    const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    if (!Number.isInteger(maxRetries) || maxRetries < 0 || maxRetries > 10) {
      fail('`maxRetries` phải là số nguyên 0–10');
    }
    const fetchImpl = options.fetch ?? globalFetch();
    if (typeof fetchImpl !== 'function') fail('Môi trường không có `fetch`; truyền `fetch` vào tuỳ chọn');

    this.http = { fetch: fetchImpl, timeoutMs, maxRetries, now: () => Date.now(), random: () => Math.random() };
    this.sdkHeader = `${options.sdkName ?? 'js'}/${options.sdkVersion ?? SDK_VERSION}`;
    this.onKeyRejected = options.onKeyRejected;
    this.sessions = new SessionManager(() => Date.now(), () => randomId());
    this.autoSession = options.autoSession ?? true;
    this.setApiKey(options.apiKey);
  }

  get apiKey(): string {
    return this.key;
  }

  setApiKey(key: string): void {
    if (typeof key !== 'string' || key.trim() === '') {
      throw new EzconGeoError({ code: 'missing_key', message: 'Thiếu khoá API' });
    }
    if (!this.allowSecretKey && isSecretKey(key)) {
      throw new EzconGeoError({
        code: 'invalid_key',
        message: 'Khoá bí mật (ezg_sk_…) chỉ dùng ở server; app và trình duyệt phải dùng khoá công khai (ezg_pk_…)',
      });
    }
    this.key = key;
  }

  newSession(): string {
    return this.sessions.start().id;
  }

  autocomplete(text: string, options: AutocompleteOptions = {}): Promise<AutocompleteResponse> {
    return this.run(() => {
      const query: Record<string, QueryValue> = { text: checkText(text) };
      if (options.focus !== undefined) {
        const f = checkLatLng(options.focus, 'focus');
        query.focus = `${f.lat},${f.lng}`;
      }
      if (options.limit !== undefined) query.limit = checkLimit(options.limit);
      if (options.session !== undefined) query.session = checkId(options.session, 'session');
      else if (this.autoSession) query.session = this.sessions.forAutocomplete();
      return this.get<AutocompleteResponse>('/autocomplete', query, options.signal);
    });
  }

  place(placeId: string, options: PlaceOptions = {}): Promise<Place> {
    return this.run(() => {
      const id = checkId(placeId, 'placeId');
      let session: string | undefined;
      if (options.session !== undefined) {
        session = checkId(options.session, 'session');
        this.sessions.closeIfCurrent(session);
      } else if (this.autoSession) {
        session = this.sessions.takeForPlace();
      }
      return this.get<Place>(`/places/${encodeURIComponent(id)}`, { session }, options.signal);
    });
  }

  reverse(lat: number, lng: number, options?: ReverseOptions): Promise<ReverseResponse>;
  reverse(point: LatLng, options?: ReverseOptions): Promise<ReverseResponse>;
  reverse(a: number | LatLng, b?: number | ReverseOptions, c?: ReverseOptions): Promise<ReverseResponse> {
    return this.run(() => {
      let lat: number;
      let lng: number;
      let options: ReverseOptions;
      if (typeof a === 'object' && a !== null) {
        ({ lat, lng } = checkLatLng(a, 'point'));
        options = (b as ReverseOptions | undefined) ?? {};
      } else {
        lat = checkLat(a);
        lng = checkLng(b);
        options = c ?? {};
      }
      const query: Record<string, QueryValue> = { lat, lng };
      if (options.limit !== undefined) query.limit = checkLimit(options.limit);
      return this.get<ReverseResponse>('/reverse', query, options.signal);
    });
  }

  route(points: readonly LatLng[], options: RouteOptions = {}): Promise<RouteResponse> {
    return this.run(() => {
      const body = {
        points: checkPoints(points, 'points', LIMITS.routePointsMin, LIMITS.routePointsMax),
        mode: checkMode(options.mode ?? 'motorcycle'),
        steps: checkBoolean(options.steps ?? true, 'steps'),
      };
      return this.post<RouteResponse>('/route', body, options.signal);
    });
  }

  matrix(
    sources: readonly LatLng[],
    destinations: readonly LatLng[],
    options: MatrixOptions = {},
  ): Promise<MatrixResponse> {
    return this.run(() => {
      const body = {
        sources: checkPoints(sources, 'sources', LIMITS.matrixMin, LIMITS.matrixMax),
        destinations: checkPoints(destinations, 'destinations', LIMITS.matrixMin, LIMITS.matrixMax),
        mode: checkMode(options.mode ?? 'motorcycle'),
      };
      return this.post<MatrixResponse>('/matrix', body, options.signal);
    });
  }

  styleUrl(style: StyleName = 'streets', options: StyleUrlOptions = {}): string {
    if (typeof style !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(style)) {
      fail('`style` không hợp lệ');
    }
    const key = this.key;
    if (isSecretKey(key)) {
      throw new EzconGeoError({
        code: 'invalid_key',
        message: 'Khoá bí mật không được gửi qua `?key=`; style, ô, font chỉ nhận khoá công khai',
      });
    }
    let app = options.app;
    if (app === undefined && this.platform && this.platform.type !== 'web') {
      app = `${this.platform.type}:${this.platform.appId}`;
    }
    if (app !== undefined && (typeof app !== 'string' || app.length > LIMITS.appMax)) {
      fail(`\`app\` phải là chuỗi tối đa ${LIMITS.appMax} ký tự`);
    }
    return `${this.baseUrl}/styles/${encodeURIComponent(style)}.json?${buildQuery({ key, app: app || undefined })}`;
  }

  /** Chạy phần kiểm tra đầu vào đồng bộ nhưng trả lỗi qua Promise, để mọi lỗi đến cùng một đường. */
  private run<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return fn();
    } catch (e) {
      return Promise.reject(e instanceof Error ? e : new Error(String(e)));
    }
  }

  private headers(key: string, json: boolean): Record<string, string> {
    const h: Record<string, string> = {
      Authorization: `Bearer ${key}`,
      Accept: 'application/json',
      'X-Ezg-Sdk': this.sdkHeader,
    };
    if (this.platform) {
      h['X-Ezg-Platform'] = this.platform.type;
      h['X-Ezg-App-Id'] = this.platform.appId;
    }
    if (json) h['Content-Type'] = 'application/json';
    return h;
  }

  private get<T>(path: string, query: Record<string, QueryValue>, signal?: AbortSignalLike): Promise<T> {
    const qs = buildQuery(query);
    return this.send<T>('GET', `${this.baseUrl}${path}${qs ? `?${qs}` : ''}`, undefined, signal);
  }

  private post<T>(path: string, body: unknown, signal?: AbortSignalLike): Promise<T> {
    return this.send<T>('POST', `${this.baseUrl}${path}`, JSON.stringify(body), signal);
  }

  private send<T>(method: 'GET' | 'POST', url: string, body: string | undefined, signal?: AbortSignalLike): Promise<T> {
    const headers = this.headers(this.key, body !== undefined);
    return send<T>({ method, url, headers, body, signal }, this.http, (err) => this.handleError(err));
  }

  private handleError(err: EzconGeoError): void {
    if (this.onKeyRejected && KEY_REJECTED_CODES.has(err.code)) {
      try {
        this.onKeyRejected(err);
      } catch {
        // Lỗi trong callback của app không được làm hỏng luồng trả lỗi.
      }
    }
  }
}

/**
 * Tạo client EZCON Geo.
 *
 * ```ts
 * // Khoá lấy từ server của app lúc khởi động, không viết cứng trong mã.
 * const geo = createEzconGeo({ apiKey: appConfig.mapsKey });
 * const { results } = await geo.autocomplete('chợ sa đéc');
 * ```
 *
 * @throws EzconGeoError `missing_key` nếu thiếu khoá; `invalid_key` nếu là khoá bí mật trong
 *   trình duyệt / React Native; `invalid_argument` nếu tuỳ chọn sai.
 */
export function createEzconGeo(options: EzconGeoOptions): EzconGeo {
  return new EzconGeoClient(options);
}
