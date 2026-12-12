# Changelog

Theo [SemVer](https://semver.org/lang/vi/). SDK `1.x` ứng với API `v1`.

## 1.0.0 — 13/12/2026

Bản đầu tiên.

- `createEzconGeoForApp({ apiKey, appId, ... })`: điền `platform` theo `Platform.OS`, header `X-Ezg-Sdk: react-native/1.0.0`, luôn từ chối khoá bí mật.
- `EzconMapView`: `Map` của MapLibre với style EZCON Geo; ghi công "EZCON Geo" luôn hiện, không tắt được; nút (i) của MapLibre (ghi công Microsoft, Google, Overture Maps Foundation) luôn bật, prop `attribution` bị bỏ khỏi kiểu; URL style lấy một lần khi gắn (đổi khoá áp dụng cho lần mở bản đồ sau).
- `RouteLine` (giải mã polyline theo `polyline_precision`, GeoJSONSource + Layer `line`), `Marker` (nhận `{ lat, lng }`), `routeToLineString`.
- Hook `useAutocomplete` (chờ ngừng gõ, huỷ yêu cầu cũ, bỏ kết quả về sai thứ tự), `useRoute`, `useReverse`.
- Xuất lại toàn bộ `@ezcon/geo-core`.
- Chưa có module native: app tự truyền `appId`.
- Yêu cầu: React ≥ 19.1, React Native ≥ 0.80, `@maplibre/maplibre-react-native` 11.x.
