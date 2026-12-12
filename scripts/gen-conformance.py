#!/usr/bin/env python3
"""Sinh các ca kiểm thử chung trong conformance/ (chạy lại cho ra đúng kết quả cũ).

Chạy: python3 -I scripts/gen-conformance.py
"""
import hashlib
import hmac
import json
import os
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "conformance")
B62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"


def b62(n: int, width: int) -> str:
    s = ""
    while n:
        n, r = divmod(n, 62)
        s = B62[r] + s
    return s.rjust(width, "0")


def make_key(prefix: str, rnd: bytes) -> str:
    body = prefix + b62(int.from_bytes(rnd, "big"), 22)
    return body + b62(zlib.crc32(body.encode()) & 0xFFFFFFFF, 6)


def encode_polyline(points, precision=6):
    factor = 10 ** precision
    out, plat, plng = [], 0, 0
    for lat, lng in points:
        ilat, ilng = round(lat * factor), round(lng * factor)
        for d in (ilat - plat, ilng - plng):
            v = ~(d << 1) if d < 0 else (d << 1)
            while v >= 0x20:
                out.append(chr((0x20 | (v & 0x1F)) + 63))
                v >>= 5
            out.append(chr(v + 63))
        plat, plng = ilat, ilng
    return "".join(out)


def key_format():
    pepper = "conformance-pepper-0123456789abcdef"
    gen = []
    for prefix, seed in [
        ("ezg_pk_test_", bytes(range(16))),
        ("ezg_pk_live_", bytes([0xFF] * 16)),
        ("ezg_sk_test_", bytes([0] * 16)),
        ("ezg_sk_live_", hashlib.sha256(b"ezcon").digest()[:16]),
    ]:
        k = make_key(prefix, seed)
        gen.append({
            "random_hex": seed.hex(),
            "prefix": prefix,
            "key": k,
            "kind": "publishable" if "_pk_" in prefix else "secret",
            "env": "live" if prefix.endswith("live_") else "test",
            "last4": k[-4:],
            "hmac_hex": hmac.new(pepper.encode(), k.encode(), hashlib.sha256).hexdigest(),
        })
    good = gen[0]["key"]
    bad_sum = good[:-1] + ("A" if good[-1] != "A" else "B")
    invalid = [
        {"key": "", "why": "rỗng"},
        {"key": "ezg_pk_test_abc", "why": "quá ngắn"},
        {"key": bad_sum, "why": "sai checksum"},
        {"key": good.replace("ezg_pk_", "ezg_xx_"), "why": "sai loại"},
        {"key": good.replace("_test_", "_prod_"), "why": "sai môi trường"},
        {"key": good[:20] + "!" + good[21:], "why": "ký tự ngoài base62"},
        {"key": good + "0", "why": "quá dài"},
    ]
    return {
        "description": "Định dạng khoá: ezg_<pk|sk>_<test|live>_<22 base62><6 base62 CRC-32>. Xem docs/PLATFORM-API.md mục 3",
        "alphabet": B62,
        "pepper": pepper,
        "generated": gen,
        "invalid": invalid,
    }


def polyline():
    cases = []
    samples = [
        [],
        [(10.291800, 105.759000)],
        [(10.291800, 105.759000), (10.292100, 105.760250), (10.290000, 105.761000)],
        [(21.028511, 105.804817), (16.047079, 108.206230), (10.776889, 106.700806)],
        [(-0.000001, 0.000001), (0.0, 0.0)],
    ]
    for pts in samples:
        cases.append({
            "precision": 6,
            "encoded": encode_polyline(pts, 6),
            "points": [{"lat": a, "lng": b} for a, b in pts],
        })
    cases.append({
        "precision": 5,
        "encoded": encode_polyline([(38.5, -120.2), (40.7, -120.95), (43.252, -126.453)], 5),
        "points": [{"lat": 38.5, "lng": -120.2}, {"lat": 40.7, "lng": -120.95}, {"lat": 43.252, "lng": -126.453}],
    })
    return {"description": "Giải mã polyline theo polyline_precision; so toạ độ với sai số 1e-9", "cases": cases}


def errors():
    def body(code):
        return {"error": {"code": code, "message": "x", "request_id": "req_1"}}

    return {
        "description": "Ánh xạ response lỗi sang lỗi SDK. retryable: SDK được thử lại (chỉ với GET). key_rejected: gọi onKeyRejected. rate_limited chỉ thử lại khi có Retry-After ≤ 10 s. Response lỗi không có body JSON (vd từ proxy): 401 → invalid_key, 403 → key_restricted, 429 → rate_limited, 502/503/504 → unavailable, 5xx khác → internal",
        "cases": [
            {"status": 400, "body": body("invalid_argument"), "headers": {}, "expect": {"code": "invalid_argument", "retryable": False, "key_rejected": False}},
            {"status": 401, "body": body("missing_key"), "headers": {}, "expect": {"code": "missing_key", "retryable": False, "key_rejected": False}},
            {"status": 401, "body": body("invalid_key"), "headers": {}, "expect": {"code": "invalid_key", "retryable": False, "key_rejected": True}},
            {"status": 403, "body": body("key_inactive"), "headers": {}, "expect": {"code": "key_inactive", "retryable": False, "key_rejected": True}},
            {"status": 403, "body": body("scope_denied"), "headers": {}, "expect": {"code": "scope_denied", "retryable": False, "key_rejected": False}},
            {"status": 403, "body": body("key_restricted"), "headers": {}, "expect": {"code": "key_restricted", "retryable": False, "key_rejected": False}},
            {"status": 404, "body": body("not_found"), "headers": {}, "expect": {"code": "not_found", "retryable": False, "key_rejected": False}},
            {"status": 422, "body": body("route_unsnappable_point"), "headers": {}, "expect": {"code": "route_unsnappable_point", "retryable": False, "key_rejected": False}},
            {"status": 429, "body": body("rate_limited"), "headers": {"retry-after": "2"}, "expect": {"code": "rate_limited", "retryable": True, "retry_after_s": 2, "key_rejected": False}},
            {"status": 429, "body": body("quota_exceeded"), "headers": {}, "expect": {"code": "quota_exceeded", "retryable": False, "key_rejected": False}},
            {"status": 503, "body": body("unavailable"), "headers": {"retry-after": "1"}, "expect": {"code": "unavailable", "retryable": True, "retry_after_s": 1, "key_rejected": False}},
            {"status": 502, "body": "<html>Bad gateway</html>", "headers": {}, "expect": {"code": "unavailable", "retryable": True, "key_rejected": False}},
            {"status": 500, "body": {"unexpected": True}, "headers": {}, "expect": {"code": "internal", "retryable": False, "key_rejected": False}},
        ],
    }


def requests():
    base = "https://api.example.test/v1"
    key = "KEY"
    return {
        "description": "Yêu cầu SDK phải gửi. base_url và api_key lấy từ config; query so theo tập (không theo thứ tự); số in ở dạng ngắn nhất (10.5 chứ không 10.50). Ca không có `session` trong args thì so query bỏ qua tham số `session` (SDK tự quản phiên được thêm vào)",
        "config": {"base_url": base, "api_key": key},
        "required_headers": {"authorization": "Bearer KEY", "accept": "application/json"},
        "cases": [
            {"call": "autocomplete", "args": {"text": "chợ sa đéc", "focus": {"lat": 10.2918, "lng": 105.759}, "limit": 5, "session": "s1"},
             "method": "GET", "path": "/autocomplete", "query": {"text": "chợ sa đéc", "focus": "10.2918,105.759", "limit": "5", "session": "s1"}},
            {"call": "autocomplete", "args": {"text": "cafe"},
             "method": "GET", "path": "/autocomplete", "query": {"text": "cafe"}},
            {"call": "place", "args": {"place_id": "osm:n:123", "session": "s1"},
             "method": "GET", "path": "/places/osm%3An%3A123", "query": {"session": "s1"}},
            {"call": "reverse", "args": {"lat": 10.2918, "lng": 105.759, "limit": 3},
             "method": "GET", "path": "/reverse", "query": {"lat": "10.2918", "lng": "105.759", "limit": "3"}},
            {"call": "route", "args": {"points": [{"lat": 10.29, "lng": 105.75}, {"lat": 10.3, "lng": 105.76}], "mode": "motorcycle"},
             "method": "POST", "path": "/route", "query": {}, "body": {"points": [{"lat": 10.29, "lng": 105.75}, {"lat": 10.3, "lng": 105.76}], "mode": "motorcycle", "steps": True}},
            {"call": "matrix", "args": {"sources": [{"lat": 10.29, "lng": 105.75}], "destinations": [{"lat": 10.3, "lng": 105.76}], "mode": "car"},
             "method": "POST", "path": "/matrix", "query": {}, "body": {"sources": [{"lat": 10.29, "lng": 105.75}], "destinations": [{"lat": 10.3, "lng": 105.76}], "mode": "car"}},
            {"call": "styleUrl", "args": {"style": "streets", "app": "android:vn.x.driver"},
             "url": base + "/styles/streets.json?key=KEY&app=android%3Avn.x.driver"},
        ],
        "client_side_validation": [
            {"call": "autocomplete", "args": {"text": "a"}, "expect_code": "invalid_argument"},
            {"call": "autocomplete", "args": {"text": "x" * 201}, "expect_code": "invalid_argument"},
            {"call": "autocomplete", "args": {"text": "cafe", "limit": 11}, "expect_code": "invalid_argument"},
            {"call": "route", "args": {"points": [{"lat": 10.29, "lng": 105.75}]}, "expect_code": "invalid_argument"},
            {"call": "route", "args": {"points": [{"lat": 10.29, "lng": 105.75}] * 9}, "expect_code": "invalid_argument"},
            {"call": "matrix", "args": {"sources": [{"lat": 10.29, "lng": 105.75}] * 26, "destinations": [{"lat": 10.3, "lng": 105.76}]}, "expect_code": "invalid_argument"},
        ],
        "mobile_rejects_secret_key": {"api_key": "ezg_sk_test_0000000000000000000000000000", "expect_code": "invalid_key",
                                       "note": "SDK di động và trình duyệt từ chối khoá ezg_sk_ ngay khi khởi tạo, không gửi đi"},
    }


def fmt():
    return {
        "description": "Định dạng tiếng Việt. Khoảng cách: < 1000 m làm tròn tới 10 m ('850 m'); < 10 km một chữ số thập phân với dấu phẩy ('1,2 km', bỏ ',0'); còn lại làm tròn km ('15 km'). Thời gian: < 60 s 'dưới 1 phút'; < 1 giờ làm tròn phút ('2 phút'); còn lại 'X giờ Y phút' (bỏ phần phút nếu 0). Làm tròn trước rồi mới chọn đơn vị: 995 m → '1 km', 3570 s → '1 giờ'",
        "distance": [
            {"m": 0, "text": "0 m"}, {"m": 4, "text": "0 m"}, {"m": 5, "text": "10 m"}, {"m": 853, "text": "850 m"},
            {"m": 995, "text": "1 km"}, {"m": 1000, "text": "1 km"}, {"m": 1234, "text": "1,2 km"}, {"m": 9960, "text": "10 km"},
            {"m": 15400, "text": "15 km"}, {"m": 1234567, "text": "1235 km"},
        ],
        "duration": [
            {"s": 0, "text": "dưới 1 phút"}, {"s": 59, "text": "dưới 1 phút"}, {"s": 60, "text": "1 phút"}, {"s": 89, "text": "1 phút"},
            {"s": 90, "text": "2 phút"}, {"s": 3569, "text": "59 phút"}, {"s": 3570, "text": "1 giờ"}, {"s": 3720, "text": "1 giờ 2 phút"},
            {"s": 7200, "text": "2 giờ"}, {"s": 90061, "text": "25 giờ 1 phút"},
        ],
    }


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, data in [
        ("key_format.json", key_format()),
        ("polyline.json", polyline()),
        ("errors.json", errors()),
        ("requests.json", requests()),
        ("format.json", fmt()),
    ]:
        with open(os.path.join(OUT, name), "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.write("\n")
        print("wrote", name)


if __name__ == "__main__":
    main()
