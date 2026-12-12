import { describe, expect, it } from 'vitest';
import {
  decodePolyline,
  encodePolyline,
  formatDistance,
  formatDuration,
  routeBounds,
  type LatLng,
  type Route,
} from '../src/index.js';

describe('polyline', () => {
  it('mã hoá rồi giải mã giữ nguyên toạ độ (precision 6 và 5)', () => {
    const pts: LatLng[] = [
      { lat: 23.392, lng: 102.144 },
      { lat: 8.18, lng: 109.469 },
      { lat: -33.8688, lng: 151.2093 },
      { lat: 89.999999, lng: -179.999999 },
    ];
    for (const precision of [5, 6]) {
      const back = decodePolyline(encodePolyline(pts, precision), precision);
      back.forEach((p, i) => {
        expect(p.lat).toBeCloseTo(pts[i]!.lat, precision);
        expect(p.lng).toBeCloseTo(pts[i]!.lng, precision);
      });
    }
  });

  it('mặc định precision 6', () => {
    expect(decodePolyline('oddsRop_vhE')).toEqual([{ lat: 10.2918, lng: 105.759 }]);
  });

  it.each([
    ['cắt cụt', 'oddsRop_vh'],
    ['thiếu lng', 'oddsR'],
    ['ký tự ngoài bảng', 'odd sR'],
  ])('chuỗi hỏng (%s) → invalid_argument', (_n, s) => {
    expect(() => decodePolyline(s)).toThrow(expect.objectContaining({ code: 'invalid_argument' }));
  });

  it('precision sai → invalid_argument', () => {
    expect(() => decodePolyline('', 1.5)).toThrow(expect.objectContaining({ code: 'invalid_argument' }));
  });
});

describe('routeBounds', () => {
  const route: Route = {
    distance_m: 0,
    duration_s: 0,
    polyline: 'oddsRop_vhEwQcmAfbC{m@',
    polyline_precision: 6,
    bbox: [105.759, 10.29, 105.761, 10.2921],
    legs: [],
  };

  it('dùng bbox của server', () => {
    expect(routeBounds(route)).toEqual([105.759, 10.29, 105.761, 10.2921]);
    expect(routeBounds({ route })).toEqual([105.759, 10.29, 105.761, 10.2921]);
  });

  it('bbox thiếu hoặc sai thì tính từ polyline', () => {
    const b = routeBounds({ ...route, bbox: undefined as never });
    expect(b[0]).toBeCloseTo(105.759, 9);
    expect(b[1]).toBeCloseTo(10.29, 9);
    expect(b[2]).toBeCloseTo(105.761, 9);
    expect(b[3]).toBeCloseTo(10.2921, 9);
    expect(routeBounds({ ...route, bbox: [1, 1, 0, 0] })).toEqual(b);
  });

  it('nhận dãy điểm; dãy rỗng → invalid_argument', () => {
    expect(
      routeBounds([
        { lat: 1, lng: 5 },
        { lat: -2, lng: 7 },
      ]),
    ).toEqual([5, -2, 7, 1]);
    expect(() => routeBounds([])).toThrow(expect.objectContaining({ code: 'invalid_argument' }));
  });
});

describe('định dạng', () => {
  it('khoảng cách: số âm coi như 0, NaN → invalid_argument', () => {
    expect(formatDistance(-5)).toBe('0 m');
    expect(formatDistance(9944)).toBe('9,9 km');
    expect(formatDistance(9949)).toBe('10 km');
    expect(formatDistance(10_000)).toBe('10 km');
    expect(() => formatDistance(Number.NaN)).toThrow(expect.objectContaining({ code: 'invalid_argument' }));
  });

  it('thời gian: biên làm tròn', () => {
    expect(formatDuration(-1)).toBe('dưới 1 phút');
    expect(formatDuration(59.9)).toBe('dưới 1 phút');
    expect(formatDuration(7170)).toBe('2 giờ');
    expect(formatDuration(3600 + 29)).toBe('1 giờ');
    expect(() => formatDuration(Infinity)).toThrow(expect.objectContaining({ code: 'invalid_argument' }));
  });
});
