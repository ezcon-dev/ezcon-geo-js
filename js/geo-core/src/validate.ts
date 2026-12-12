import { invalidArgument } from './errors.js';
import type { LatLng, TravelMode } from './types.js';

/** Giới hạn đầu vào của API v1 (docs/API.md mục 4). */
export const LIMITS = {
  textMin: 2,
  textMax: 200,
  limitMin: 1,
  limitMax: 10,
  idMax: 64,
  appMax: 200,
  routePointsMin: 2,
  routePointsMax: 8,
  matrixMin: 1,
  matrixMax: 25,
} as const;

const TRAVEL_MODES: readonly TravelMode[] = ['motorcycle', 'car'];

/** Số ký tự theo điểm mã Unicode (không theo đơn vị UTF-16). */
function charCount(s: string): number {
  let n = 0;
  for (const _ of s) n++;
  return n;
}

export function checkText(text: unknown): string {
  if (typeof text !== 'string') throw invalidArgument('`text` phải là chuỗi');
  const n = charCount(text);
  if (n < LIMITS.textMin || n > LIMITS.textMax || text.trim() === '') {
    throw invalidArgument(`\`text\` phải dài ${LIMITS.textMin}–${LIMITS.textMax} ký tự`);
  }
  return text;
}

export function checkLimit(limit: unknown): number {
  if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < LIMITS.limitMin || limit > LIMITS.limitMax) {
    throw invalidArgument(`\`limit\` phải là số nguyên ${LIMITS.limitMin}–${LIMITS.limitMax}`);
  }
  return limit;
}

export function checkId(value: unknown, field: string): string {
  if (typeof value !== 'string' || value === '' || charCount(value) > LIMITS.idMax) {
    throw invalidArgument(`\`${field}\` phải là chuỗi 1–${LIMITS.idMax} ký tự`);
  }
  return value;
}

export function checkLatLng(value: unknown, field: string): LatLng {
  if (typeof value !== 'object' || value === null) {
    throw invalidArgument(`\`${field}\` phải có dạng { lat, lng }`);
  }
  const { lat, lng } = value as { lat?: unknown; lng?: unknown };
  return { lat: checkLat(lat, `${field}.lat`), lng: checkLng(lng, `${field}.lng`) };
}

export function checkLat(lat: unknown, field = 'lat'): number {
  if (typeof lat !== 'number' || !Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw invalidArgument(`\`${field}\` phải là số trong khoảng -90..90`);
  }
  return lat;
}

export function checkLng(lng: unknown, field = 'lng'): number {
  if (typeof lng !== 'number' || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw invalidArgument(`\`${field}\` phải là số trong khoảng -180..180`);
  }
  return lng;
}

export function checkPoints(points: unknown, field: string, min: number, max: number): LatLng[] {
  if (!Array.isArray(points) || points.length < min || points.length > max) {
    throw invalidArgument(`\`${field}\` phải có ${min}–${max} điểm`);
  }
  // Chỉ gửi lat, lng: bỏ các trường thừa (vd khi truyền cả đối tượng Place.location có thêm dữ liệu).
  return points.map((p, i) => checkLatLng(p, `${field}[${i}]`));
}

export function checkMode(mode: unknown): TravelMode {
  if (typeof mode !== 'string' || !TRAVEL_MODES.includes(mode as TravelMode)) {
    throw invalidArgument('`mode` phải là "motorcycle" hoặc "car"');
  }
  return mode as TravelMode;
}

export function checkBoolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') throw invalidArgument(`\`${field}\` phải là true/false`);
  return value;
}
