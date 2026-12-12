import { invalidArgument } from './errors.js';
import type { Bbox, LatLng, Route, RouteResponse } from './types.js';

function checkPrecision(precision: number): number {
  if (!Number.isInteger(precision) || precision < 0 || precision > 10) {
    throw invalidArgument('`precision` phải là số nguyên 0–10');
  }
  return 10 ** precision;
}

/**
 * Giải mã Google encoded polyline. Dùng đúng `polyline_precision` của tuyến (API v1 trả 6).
 *
 * @throws EzconGeoError `invalid_argument` nếu chuỗi hỏng.
 */
export function decodePolyline(encoded: string, precision = 6): LatLng[] {
  const factor = checkPrecision(precision);
  if (typeof encoded !== 'string') throw invalidArgument('`encoded` phải là chuỗi');

  const points: LatLng[] = [];
  const len = encoded.length;
  let index = 0;
  let lat = 0;
  let lng = 0;

  const readValue = (): number => {
    let result = 0;
    let shift = 1; // 2^0; dùng phép nhân để không tràn số nguyên 32 bit
    for (;;) {
      if (index >= len) throw invalidArgument('Polyline bị cắt cụt');
      const b = encoded.charCodeAt(index++) - 63;
      if (b < 0 || b > 63) throw invalidArgument('Polyline có ký tự không hợp lệ');
      result += (b & 0x1f) * shift;
      shift *= 32;
      if (b < 0x20) break;
      if (shift > 2 ** 50) throw invalidArgument('Polyline có giá trị quá lớn');
    }
    // Bit thấp nhất là dấu.
    return result % 2 === 1 ? -(result + 1) / 2 : result / 2;
  };

  while (index < len) {
    lat += readValue();
    lng += readValue();
    points.push({ lat: lat / factor, lng: lng / factor });
  }
  return points;
}

function encodeValue(value: number): string {
  // Dịch trái 1 bit, đảo bit nếu âm (dùng số học để không giới hạn 32 bit).
  let v = value < 0 ? -2 * value - 1 : 2 * value;
  let out = '';
  while (v >= 0x20) {
    out += String.fromCharCode((0x20 | (v % 32)) + 63);
    v = Math.floor(v / 32);
  }
  out += String.fromCharCode(v + 63);
  return out;
}

function roundHalfAwayFromZero(x: number): number {
  return x < 0 ? -Math.round(-x) : Math.round(x);
}

/** Mã hoá danh sách điểm thành Google encoded polyline. */
export function encodePolyline(points: readonly LatLng[], precision = 6): string {
  const factor = checkPrecision(precision);
  let prevLat = 0;
  let prevLng = 0;
  let out = '';
  for (const p of points) {
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) {
      throw invalidArgument('Toạ độ phải là số hữu hạn');
    }
    const lat = roundHalfAwayFromZero(p.lat * factor);
    const lng = roundHalfAwayFromZero(p.lng * factor);
    out += encodeValue(lat - prevLat) + encodeValue(lng - prevLng);
    prevLat = lat;
    prevLng = lng;
  }
  return out;
}

function isBbox(value: unknown): value is Bbox {
  return (
    Array.isArray(value) &&
    value.length === 4 &&
    value.every((n) => typeof n === 'number' && Number.isFinite(n)) &&
    value[0] <= value[2] &&
    value[1] <= value[3]
  );
}

/** Khung bao `[min_lng, min_lat, max_lng, max_lat]` của một dãy điểm. */
function boundsOfPoints(points: readonly LatLng[]): Bbox {
  if (points.length === 0) throw invalidArgument('Không có điểm nào để tính khung bao');
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const p of points) {
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
  }
  return [minLng, minLat, maxLng, maxLat];
}

/**
 * Khung bao của tuyến, dạng `[min_lng, min_lat, max_lng, max_lat]` (cùng thứ tự với trường `bbox`
 * của API và `bounds` của MapLibre). Nhận `route`, cả `RouteResponse`, hoặc một dãy điểm.
 * Dùng `bbox` server trả nếu hợp lệ, không thì tính từ polyline.
 */
export function routeBounds(route: Route | RouteResponse | readonly LatLng[]): Bbox {
  if (Array.isArray(route)) return boundsOfPoints(route as readonly LatLng[]);
  const r: Route = 'route' in route ? route.route : (route as Route);
  if (isBbox(r.bbox)) return [r.bbox[0], r.bbox[1], r.bbox[2], r.bbox[3]];
  return boundsOfPoints(decodePolyline(r.polyline, r.polyline_precision));
}
