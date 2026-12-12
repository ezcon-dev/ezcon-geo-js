# @ezcon/geo-core

Client TypeScript cho **EZCON Geo API v1**: gợi ý khi gõ, chi tiết địa điểm, đổi toạ độ ra địa chỉ, chỉ đường xe máy / ô tô, ma trận khoảng cách, style bản đồ MapLibre. Dữ liệu cho Việt Nam.

- Không phụ thuộc thư viện ngoài. Chạy trên Node ≥ 18, trình duyệt, React Native.
- Có sẵn ESM, CommonJS và kiểu TypeScript.
- Với React Native, dùng [`@ezcon/geo-react-native`](../../react-native/README.md): gói này có bản đồ, hook, và xuất lại mọi thứ của `geo-core`.

## Cài đặt

```sh
npm install @ezcon/geo-core
# hoặc
pnpm add @ezcon/geo-core
```

## Khởi tạo

**Không viết cứng khoá trong mã.** App lấy khoá công khai (`ezg_pk_…`) từ server của chính app lúc khởi động, như một giá trị cấu hình. Đổi khoá thì chỉ đổi trên server, không phải phát hành lại app.

```ts
import { createEzconGeo } from '@ezcon/geo-core';

// Khoá lấy từ server của app lúc khởi động, không viết cứng trong mã.
const config = await fetch('https://api.app-cua-ban.vn/config').then((r) => r.json());

const geo = createEzconGeo({
  apiKey: config.mapsKey,
  // Khoá bị từ chối (thu hồi, tạm khoá): lấy lại cấu hình từ server rồi đổi khoá.
  onKeyRejected: async () => {
    const fresh = await fetch('https://api.app-cua-ban.vn/config').then((r) => r.json());
    geo.setApiKey(fresh.mapsKey);
  },
});
```

## Tìm địa điểm và chỉ đường

```ts
import { formatDistance, formatDuration } from '@ezcon/geo-core';

const here = { lat: 10.2918, lng: 105.759 };

// 1. Gợi ý khi gõ (không có toạ độ)
const { results } = await geo.autocomplete('chợ sa đéc', { focus: here, limit: 5 });

// 2. Người dùng chọn một gợi ý → lấy chi tiết (có toạ độ)
const place = await geo.place(results[0].place_id);

// 3. Chỉ đường xe máy (mặc định) hoặc ô tô
const { route } = await geo.route([here, place.location], { mode: 'motorcycle' });

console.log(formatDistance(route.distance_m)); // "1,2 km"
console.log(formatDuration(route.duration_s)); // "5 phút"
for (const step of route.legs[0].steps) console.log(step.instruction);
```

Đổi toạ độ ra địa chỉ và ma trận:

```ts
const { results: addresses } = await geo.reverse(10.2918, 105.759, { limit: 3 });
// hoặc geo.reverse({ lat: 10.2918, lng: 105.759 })

const { rows } = await geo.matrix([depot], [shop1, shop2, shop3], { mode: 'car' });
const e = rows[0].elements[1]; // { status: 'ok', duration_s, distance_m } hoặc 'no_route' / 'unsnappable'
```

Kiểu dữ liệu trả về giữ đúng tên và trường của đặc tả OpenAPI (`AutocompleteResponse`, `Place`, `ReverseResponse`, `RouteResponse`, `MatrixResponse`…, trường dạng `snake_case` như trên dây).

## Bản đồ trên web (maplibre-gl-js)

```ts
import maplibregl from 'maplibre-gl';

const map = new maplibregl.Map({
  container: 'map',
  style: geo.styleUrl('streets'), // https://…/v1/styles/streets.json?key=ezg_pk_…
  center: [105.759, 10.2918],
  zoom: 14,
});
```

- Style, ô và font nhận khoá qua `?key=`, vì MapLibre không gắn header được ở mọi nền tảng. **Chỉ khoá công khai** được gửi qua `?key=`: `styleUrl()` từ chối khoá bí mật.
- Khi khai báo `platform` là `android`/`ios`, `styleUrl()` tự thêm `&app=android:<package>` / `&app=ios:<bundle id>`.
- Bản đồ phải hiện ghi công. Tối thiểu dòng **"EZCON Geo"** luôn hiện, cộng nút (i) của MapLibre mở ghi công của các nguồn khác lấy từ style (Microsoft, Google, Overture Maps Foundation). Không tắt ghi công.

## Khoá

| | Khoá công khai `ezg_pk_…` | Khoá bí mật `ezg_sk_…` |
|---|---|---|
| Dùng ở | App di động, web | Server |
| `geo-core` trên trình duyệt / React Native | Nhận | **Từ chối** ngay khi khởi tạo (`invalid_key`), không gửi đi |
| `geo-core` trên Node | Nhận | Nhận |

- `allowSecretKey` ghi đè cách tự nhận biết môi trường (mặc định chỉ `true` trên Node).
- `setApiKey(key)` đổi khoá lúc chạy: các yêu cầu sau dùng khoá mới. Bản đồ đang mở giữ style và khoá cũ; lần mở bản đồ sau mới dùng khoá mới.
- `onKeyRejected(err)` được gọi khi server trả `invalid_key` (401) hoặc `key_inactive` (403).

## Phiên gợi ý

SDK tự quản phiên gợi ý (chỉ để đếm lượng dùng):

- mở phiên ở lần `autocomplete()` đầu tiên, dùng lại cho các lần gõ tiếp;
- `place()` gửi kèm phiên đang mở rồi đóng nó;
- phiên quá 3 phút thì mở phiên mới.

Muốn tự quản: truyền `session` cho `autocomplete()` và `place()`, hoặc gọi `geo.newSession()` để bắt đầu phiên mới. **Server** dùng chung một client cho nhiều người dùng thì đặt `autoSession: false` và tự truyền `session` cho từng người.

## Lỗi

Mọi hàm ném (hoặc trả Promise bị từ chối với) `EzconGeoError`:

```ts
import { isEzconGeoError } from '@ezcon/geo-core';

try {
  await geo.route([a, b]);
} catch (err) {
  if (isEzconGeoError(err)) {
    err.code; // 'route_unsnappable_point', 'rate_limited', 'network', …
    err.status; // mã HTTP (không có với lỗi mạng / lỗi kiểm đầu vào)
    err.requestId; // gửi kèm khi báo lỗi cho EZCON
    err.retryAfterS; // giây phải chờ (Retry-After)
    err.retryable; // lỗi tạm thời
  }
}
```

| `code` | Khi nào | `retryable` |
|---|---|---|
| `invalid_argument` | Tham số sai. SDK kiểm trước khi gửi (độ dài `text`, `limit`, số điểm…) | không |
| `missing_key`, `invalid_key` | Thiếu khoá, khoá sai. `invalid_key` gọi `onKeyRejected` | không |
| `key_inactive` | Khoá hoặc tổ chức đang tạm khoá, đã thu hồi. Gọi `onKeyRejected` | không |
| `scope_denied`, `key_restricted` | Khoá không có phạm vi; sai nền tảng, `Origin`, IP | không |
| `not_found` | `place_id` không tồn tại | không |
| `route_unsnappable_point`, `route_out_of_bounds` | Điểm quá xa đường; ngoài vùng có dữ liệu | không |
| `rate_limited` | Vượt tốc độ (429) | có, khi có `Retry-After` |
| `quota_exceeded` | Hết hạn mức tháng | không |
| `unavailable` | 503, hoặc 502/503/504 không có body JSON | có |
| `internal` | Lỗi 5xx khác | không |
| `network` | Lỗi mạng, hết thời gian chờ (chỉ SDK) | có |
| `aborted` | Người gọi huỷ bằng `signal` (chỉ SDK) | không |

Mã lỗi mới server thêm sau này được giữ nguyên trong `err.code`.

## Thử lại, thời gian chờ, huỷ

- Mỗi lần gửi chờ tối đa `timeoutMs` (mặc định 10 000 ms).
- **Chỉ GET** (`autocomplete`, `place`, `reverse`) được tự thử lại, tối đa `maxRetries` lần (mặc định 2), khi lỗi có `retryable: true`. Giãn cách luỹ thừa có jitter: lần 1 chờ 150–300 ms, lần 2 chờ 300–600 ms, …, tối đa 2–4 s.
- Có `Retry-After` thì chờ đúng thời gian đó (cộng ≤ 250 ms jitter). Server bảo chờ **quá 10 s** thì SDK không chờ mà trả lỗi ngay, kèm `retryAfterS` để app tự quyết.
- **Không bao giờ** tự thử lại POST (`route`, `matrix`) hay các lỗi 4xx khác.
- Huỷ bằng `AbortSignal`:

```ts
const ac = new AbortController();
const p = geo.autocomplete('cafe', { signal: ac.signal });
ac.abort(); // p bị từ chối với err.code === 'aborted'
```

## Tiện ích

```ts
import { decodePolyline, encodePolyline, routeBounds, formatDistance, formatDuration } from '@ezcon/geo-core';

const points = decodePolyline(route.polyline, route.polyline_precision); // [{ lat, lng }, …]
const [minLng, minLat, maxLng, maxLat] = routeBounds(route); // nhận cả RouteResponse hoặc dãy điểm

formatDistance(853); // "850 m"
formatDistance(1234); // "1,2 km"
formatDistance(15400); // "15 km"
formatDuration(45); // "dưới 1 phút"
formatDuration(3720); // "1 giờ 2 phút"
```

## Tuỳ chọn `createEzconGeo`

| Tuỳ chọn | Mặc định | Ghi chú |
|---|---|---|
| `apiKey` | (bắt buộc) | Lấy từ server của app |
| `baseUrl` | `https://gateway-geo.ezcon.vn/v1` | |
| `platform` | không | `{ type: 'android' \| 'ios' \| 'web', appId }` → header `X-Ezg-Platform`, `X-Ezg-App-Id` và `?app=` của style |
| `timeoutMs` | `10000` | Cho từng lần gửi |
| `maxRetries` | `2` | Chỉ GET |
| `onKeyRejected` | không | `(err) => void` |
| `fetch` | `fetch` toàn cục | Tiêm `fetch` riêng (test, proxy) |
| `allowSecretKey` | `true` trên Node, `false` ở trình duyệt / React Native | |
| `autoSession` | `true` | Tắt trên server nhiều người dùng |
| `sdkName` | `js` | Header `X-Ezg-Sdk: js/1.0.0` |

Mọi yêu cầu gắn `Authorization: Bearer <khoá>`, `Accept: application/json`, `X-Ezg-Sdk`. SDK không thu thập hay gửi dữ liệu nào khác ngoài nội dung của chính yêu cầu.

## Tương thích

| `@ezcon/geo-core` | API | Môi trường |
|---|---|---|
| 1.x | v1 | Node ≥ 18, trình duyệt có `fetch` + `AbortController`, React Native ≥ 0.80 |

Trình duyệt: `gateway` phải cho phép (CORS) các header `Authorization`, `X-Ezg-Sdk`, `X-Ezg-Platform`, `X-Ezg-App-Id` cho origin đã gắn với khoá.

## Ghi công và giấy phép

- Khối nhà © Microsoft, Google, Overture Maps Foundation (ODbL); địa điểm © Overture Maps Foundation (Overture Places: CDLA-Permissive-2.0, một phần Apache-2.0). Bản đồ hiển thị cho người dùng phải có ghi công.
- Giấy phép mã nguồn SDK: MIT, xem [LICENSE](LICENSE). Mã nguồn: https://github.com/ezcon-dev/ezcon-geo-js. Dữ liệu bản đồ và API không thuộc giấy phép này: cần khoá EZCON Geo và theo [Điều khoản dịch vụ](https://console-geo.ezcon.vn/terms).
