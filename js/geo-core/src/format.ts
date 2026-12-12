import { invalidArgument } from './errors.js';

/**
 * Định dạng khoảng cách tiếng Việt.
 *
 * - Làm tròn tới 10 m trước; dưới 1000 m: `"850 m"`.
 * - Dưới 10 km: một chữ số thập phân với dấu phẩy, bỏ `,0`: `"1,2 km"`, `"1 km"`.
 * - Còn lại: làm tròn km: `"15 km"`.
 *
 * Số âm coi như 0.
 */
export function formatDistance(meters: number): string {
  if (typeof meters !== 'number' || !Number.isFinite(meters)) {
    throw invalidArgument('Khoảng cách phải là số hữu hạn');
  }
  const m = Math.round(Math.max(0, meters) / 10) * 10;
  if (m < 1000) return `${m} m`;
  if (m < 10_000) {
    const tenths = Math.round(m / 100); // đơn vị 0,1 km
    const whole = Math.floor(tenths / 10);
    const frac = tenths % 10;
    return frac === 0 ? `${whole} km` : `${whole},${frac} km`;
  }
  return `${Math.round(m / 1000)} km`;
}

/**
 * Định dạng thời gian tiếng Việt.
 *
 * - Dưới 60 s: `"dưới 1 phút"`.
 * - Làm tròn tới phút; dưới 60 phút: `"2 phút"`.
 * - Còn lại: `"1 giờ 2 phút"`, bỏ phần phút nếu bằng 0: `"2 giờ"`.
 *
 * Số âm coi như 0.
 */
export function formatDuration(seconds: number): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) {
    throw invalidArgument('Thời gian phải là số hữu hạn');
  }
  const s = Math.max(0, seconds);
  if (s < 60) return 'dưới 1 phút';
  const totalMinutes = Math.round(s / 60);
  if (totalMinutes < 60) return `${totalMinutes} phút`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `${hours} giờ` : `${hours} giờ ${minutes} phút`;
}
