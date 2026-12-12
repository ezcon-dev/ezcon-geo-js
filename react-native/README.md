# @ezcon/geo-react-native

**EZCON Geo** cho React Native: bản đồ MapLibre dùng style EZCON Geo (luôn có ghi công), vẽ tuyến, đánh dấu điểm, và hook cho gợi ý, chỉ đường, đổi toạ độ ra địa chỉ.

- Bọc [`@maplibre/maplibre-react-native`](https://github.com/maplibre/maplibre-react-native) v11.
- Dùng [`@ezcon/geo-core`](../js/geo-core/README.md) bên trong và **xuất lại toàn bộ** nó (`createEzconGeo`, kiểu dữ liệu, `EzconGeoError`, `decodePolyline`, `formatDistance`…): app chỉ cần import từ `@ezcon/geo-react-native`.

## Cài đặt

```sh
npm install @ezcon/geo-react-native @maplibre/maplibre-react-native
```

Rồi làm theo hướng dẫn cài phần native của `@maplibre/maplibre-react-native` (iOS: `pod install`; Expo: thêm plugin `@maplibre/maplibre-react-native` vào `app.json` và dùng dev build).

| Phụ thuộc ngang hàng | Dải hỗ trợ | Đã kiểm kiểu với |
|---|---|---|
| `react` | ≥ 19.1 | 19.3 |
| `react-native` | ≥ 0.80 | 0.88.1 |
| `@maplibre/maplibre-react-native` | 11.x | 11.5.2 |

## Khởi tạo

**Không viết cứng khoá trong mã.** App lấy khoá công khai (`ezg_pk_…`) từ server của chính app lúc khởi động. Đổi khoá thì chỉ đổi trên server; app bản cũ cũng nhận khoá mới.

```tsx
import { createEzconGeoForApp } from '@ezcon/geo-react-native';

// Khoá lấy từ server của app lúc khởi động, không viết cứng trong mã.
const config = await fetch('https://api.app-cua-ban.vn/mobile/config').then((r) => r.json());

const geo = createEzconGeoForApp({
  apiKey: config.mapsKey,
  appId: 'vn.congty.app', // package name (Android) / bundle ID (iOS) đã khai báo khi xin khoá
  onKeyRejected: async () => {
    // Khoá bị thu hồi / tạm khoá: lấy lại cấu hình. Bản đồ mở lần sau dùng khoá mới.
    const fresh = await fetch('https://api.app-cua-ban.vn/mobile/config').then((r) => r.json());
    geo.setApiKey(fresh.mapsKey);
  },
});
```

`createEzconGeoForApp`:

- điền `platform` theo `Platform.OS` (`android` / `ios` / `web`) và `appId` → header `X-Ezg-Platform`, `X-Ezg-App-Id`, và `?app=android:<package>` / `?app=ios:<bundle id>` cho style;
- gửi header `X-Ezg-Sdk: react-native/1.0.0`;
- **luôn từ chối khoá bí mật** `ezg_sk_…` (`invalid_key`) ngay khi khởi tạo.

Các tuỳ chọn khác (`baseUrl`, `timeoutMs`, `maxRetries`, `onKeyRejected`, `fetch`…) giống `createEzconGeo` của `@ezcon/geo-core`.

> **Bản 1.0.0 chưa có module native.** App phải tự truyền `appId`. SDK chưa tự đọc package/bundle ID và SHA-256 chứng chỉ ký (Android), và chưa gắn header nền tảng vào yêu cầu ô bản đồ của MapLibre; ô bản đồ nhận khoá và `app` qua URL trong style. Tự nhận biết bằng module native sẽ có ở bản 1.x.

Tạo `geo` **một lần** (ngoài component, hoặc giữ trong state/context), không tạo lại mỗi lần render.

## Bản đồ

```tsx
import { EzconMapView, Marker, RouteLine } from '@ezcon/geo-react-native';
import { Camera } from '@maplibre/maplibre-react-native';

<EzconMapView geo={geo} mapStyle="streets">
  <Camera initialViewState={{ center: [105.759, 10.2918], zoom: 14 }} />
  <Marker coordinate={{ lat: 10.2918, lng: 105.759 }} />
</EzconMapView>;
```

- `EzconMapView` nhận mọi prop của `Map` (MapLibre), trừ `mapStyle` (tên style EZCON Geo, mặc định `streets`) và `style` (style của khung ngoài, mặc định `flex: 1`). `ref` trỏ tới `MapRef` của MapLibre.
- **Ghi công** "EZCON Geo" luôn hiện ở góc dưới phải. Nút (i) của MapLibre luôn bật, mở ghi công của các nguồn khác (Microsoft, Google, Overture Maps Foundation) lấy từ style. Không có prop nào tắt hai thứ này; prop `attribution` của MapLibre bị bỏ khỏi `EzconMapViewProps`.
- **Đổi khoá:** URL style (kèm khoá) được lấy một lần khi bản đồ được gắn. `geo.setApiKey()` không nạp lại bản đồ đang mở; lần mở bản đồ sau dùng khoá mới.
- Toạ độ trong SDK luôn là `{ lat, lng }`. Riêng prop của MapLibre (`Camera`…) dùng `[lng, lat]`.

`RouteLine` vẽ tuyến (giải mã polyline theo `polyline_precision`):

```tsx
<RouteLine route={route} color="#1a73e8" width={6} casingColor="#ffffff" />
```

Nhận `RouteResponse` (từ `geo.route()` / `useRoute()`) hoặc trường `route` của nó. Vẽ nhiều tuyến thì đặt `id` khác nhau. `routeToLineString(route)` trả GeoJSON nếu muốn tự vẽ.

`Marker` đặt một view lên bản đồ: `coordinate={{ lat, lng }}`, `children` (view tuỳ chỉnh) hoặc chấm tròn mặc định (`color`), `anchor`, `onPress`.

## Hook

```tsx
import { useAutocomplete, useRoute, useReverse } from '@ezcon/geo-react-native';

function Screen({ here, dest }) {
  const [text, setText] = useState('');

  // Chờ ngừng gõ 250 ms, huỷ yêu cầu cũ, bỏ kết quả về sai thứ tự.
  const { results, loading, error } = useAutocomplete(geo, text, { focus: here, limit: 5 });

  // null (hoặc có điểm null) thì không gửi. Đổi điểm thì huỷ yêu cầu cũ.
  const route = useRoute(geo, dest ? [here, dest] : null, { mode: 'motorcycle' });

  // Đổi toạ độ ra địa chỉ; debounceMs hữu ích khi theo tâm bản đồ.
  const address = useReverse(geo, here, { limit: 1, debounceMs: 300 });
  // …
}
```

| Hook | Trả về | Tuỳ chọn |
|---|---|---|
| `useAutocomplete(geo, text, opts)` | `{ results, loading, error }` | `focus`, `limit`, `debounceMs` (250), `minLength` (2) |
| `useRoute(geo, points \| null, opts)` | `{ data: RouteResponse \| null, loading, error }` | `mode` (`motorcycle`), `steps` (`true`), `debounceMs` (0) |
| `useReverse(geo, latLng \| null, opts)` | `{ data: ReverseResponse \| null, loading, error }` | `limit`, `debounceMs` (0) |

- `error` là `EzconGeoError` (xem mã lỗi trong README của `@ezcon/geo-core`).
- Trong lúc chờ kết quả mới, hook vẫn trả dữ liệu cũ (giao diện không nhấp nháy). Đầu vào về `null` / chuỗi rỗng thì xoá ngay.
- Chọn một gợi ý thì gọi `geo.place(item.place_id)` để lấy toạ độ. SDK tự quản phiên gợi ý (mở khi gõ, đóng khi gọi `place`, hết hạn sau 3 phút).

## Ví dụ đầy đủ

[`example/App.tsx`](example/App.tsx): lấy khoá từ server → gõ tìm → chọn gợi ý → `place()` → vẽ tuyến xe máy, hiện quãng đường và thời gian.

## Tương thích

| `@ezcon/geo-react-native` | `@ezcon/geo-core` | API | React Native | MapLibre RN |
|---|---|---|---|---|
| 1.0.x | ^1.0.0 | v1 | ≥ 0.80 | 11.x |

## Ghi công và giấy phép

- Khối nhà © Microsoft, Google, Overture Maps Foundation (ODbL); địa điểm © Overture Maps Foundation (Overture Places: CDLA-Permissive-2.0, một phần Apache-2.0). `EzconMapView` luôn hiện dòng "EZCON Geo" và nút (i) mở ghi công các nguồn khác.
- Giấy phép mã nguồn SDK: MIT, xem [LICENSE](LICENSE). Mã nguồn: https://github.com/ezcon-dev/ezcon-geo-js. Dữ liệu bản đồ và API không thuộc giấy phép này: cần khoá EZCON Geo và theo [Điều khoản dịch vụ](https://console-geo.ezcon.vn/terms).
