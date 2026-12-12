# Changelog

Theo [SemVer](https://semver.org/lang/vi/). SDK `1.x` ứng với API `v1`.

## 1.0.0 — 13/12/2026

Bản đầu tiên.

- `createEzconGeo()`: `autocomplete`, `place`, `reverse`, `route`, `matrix`, `styleUrl`, `setApiKey`, `newSession`.
- Kiểu dữ liệu theo `api/openapi/v1.yaml`.
- Phiên gợi ý tự quản (mở khi gõ, đóng khi gọi `place`, hết hạn sau 3 phút); tắt được bằng `autoSession: false`.
- Kiểm đầu vào phía SDK theo giới hạn của API (`invalid_argument`, không gửi yêu cầu).
- Từ chối khoá bí mật `ezg_sk_…` trên trình duyệt và React Native.
- `EzconGeoError` với `code`, `status`, `requestId`, `retryAfterS`, `retryable`; `onKeyRejected` cho `invalid_key` / `key_inactive`.
- Thời gian chờ (mặc định 10 s), huỷ bằng `AbortSignal`, tự thử lại GET khi lỗi tạm thời (giãn cách luỹ thừa có jitter, theo `Retry-After` tới 10 s). Không thử lại POST.
- Header `Authorization`, `Accept`, `X-Ezg-Sdk`, và `X-Ezg-Platform` / `X-Ezg-App-Id` khi có `platform`.
- Tiện ích: `decodePolyline`, `encodePolyline`, `routeBounds`, `formatDistance`, `formatDuration`, `keyKind`.
- Đạt toàn bộ ca kiểm thử chung `sdk/conformance/`.
