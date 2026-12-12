# EZCON Geo SDK cho JavaScript và React Native

SDK chính thức của [EZCON Geo](https://geo.ezcon.vn): bản đồ, tìm kiếm, đổi toạ độ ra địa chỉ, chỉ đường và ma trận khoảng cách cho Việt Nam.

| Gói | Thư mục | Dùng cho |
|---|---|---|
| `@ezcon/geo-core` | [`js/geo-core`](js/geo-core) | Trình duyệt và Node.js: gọi API (tìm kiếm, địa điểm, đổi toạ độ ra địa chỉ, chỉ đường, ma trận), URL style bản đồ |
| `@ezcon/geo-react-native` | [`react-native`](react-native) | App React Native: bản đồ (MapLibre React Native), lấy khoá công khai từ server, các hook gọi API |

Cách dùng chi tiết nằm trong README của từng gói. Cần khoá API: đăng ký và tạo khoá ở [console-geo.ezcon.vn](https://console-geo.ezcon.vn).

Các gói chưa phát hành lên npm.

## Phát triển

```sh
pnpm install
pnpm -r lint
pnpm -r typecheck
pnpm -r test
pnpm -r build
```

`conformance/` chứa ca kiểm thử dùng chung cho mọi SDK của EZCON Geo (định dạng khoá, request, lỗi, polyline). Sinh lại bằng `python3 -I scripts/gen-conformance.py` (kết quả phải không đổi). SDK Flutter ([ezcon-geo-flutter](https://github.com/ezcon-dev/ezcon-geo-flutter)) giữ một bản sao trong `test/conformance/`: sửa ở đây thì chép sang đó.

Đây là mã nguồn gốc của SDK JavaScript và React Native. Báo lỗi hoặc góp ý qua [Issues](https://github.com/ezcon-dev/ezcon-geo-js/issues).

## Giấy phép

Mã nguồn SDK theo giấy phép MIT, xem [LICENSE](LICENSE). Dữ liệu bản đồ và API không thuộc giấy phép này: cần khoá EZCON Geo và theo [Điều khoản dịch vụ](https://console-geo.ezcon.vn/terms).
