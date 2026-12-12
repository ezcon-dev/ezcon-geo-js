/**
 * Kiểu dữ liệu của EZCON Geo API v1, viết tay theo `api/openapi/v1.yaml`.
 * Tên kiểu và tên trường giữ đúng như trong đặc tả (trường dạng snake_case như trên dây).
 */

/** Toạ độ WGS84, độ thập phân. Schema `LatLng`. */
export interface LatLng {
  lat: number;
  lng: number;
}

/** Loại kết quả. Schema `PlaceType`. */
export type PlaceType = 'poi' | 'street' | 'address' | 'locality' | 'commune' | 'province';

/** Đơn vị hành chính. Schema `AdminUnit`. */
export interface AdminUnit {
  name: string;
  /** Mã theo QĐ 19/2025 nếu có. */
  code?: string;
}

/** Schema `AdminHierarchy`. */
export interface AdminHierarchy {
  commune?: AdminUnit;
  province?: AdminUnit;
}

/** Một gợi ý (không có toạ độ). Schema `AutocompleteItem`. */
export interface AutocompleteItem {
  /** Mã mờ, chỉ dùng để gọi `place()`. */
  place_id: string;
  name: string;
  /** Địa chỉ đầy đủ, dạng hiển thị. */
  address: string;
  type: PlaceType;
  /** Nhóm địa điểm, vd `cafe`, `school`. */
  category?: string;
  /** Khoảng cách tới `focus` nếu có. */
  distance_m?: number;
}

/** Schema `AutocompleteResponse`. */
export interface AutocompleteResponse {
  results: AutocompleteItem[];
}

/** Chi tiết địa điểm. Schema `Place`. */
export interface Place {
  place_id: string;
  name: string;
  address: string;
  type: PlaceType;
  category?: string;
  location: LatLng;
  house_number?: string;
  street?: string;
  admin?: AdminHierarchy;
}

/** Schema `ReverseItem`. */
export interface ReverseItem extends Place {
  distance_m: number;
}

/** Schema `ReverseResponse`. */
export interface ReverseResponse {
  results: ReverseItem[];
  admin?: AdminHierarchy;
}

/** Schema `TravelMode`. */
export type TravelMode = 'motorcycle' | 'car';

/** Schema `RouteRequest`. */
export interface RouteRequest {
  points: LatLng[];
  mode?: TravelMode;
  steps?: boolean;
}

/** Schema `Maneuver`. */
export type Maneuver =
  | 'depart'
  | 'continue'
  | 'slight_left'
  | 'left'
  | 'sharp_left'
  | 'slight_right'
  | 'right'
  | 'sharp_right'
  | 'uturn'
  | 'roundabout'
  | 'ferry'
  | 'waypoint'
  | 'arrive';

/** Schema `RouteStep`. */
export interface RouteStep {
  maneuver: Maneuver;
  /** Câu chỉ dẫn tiếng Việt, vd "Rẽ phải vào Đường Nguyễn Huệ". */
  instruction: string;
  /** Tên đường đi tiếp. */
  name?: string;
  distance_m: number;
  duration_s: number;
  /** Chỉ số đỉnh polyline nơi bước bắt đầu. */
  polyline_index: number;
}

/** Schema `RouteLeg`. */
export interface RouteLeg {
  distance_m: number;
  duration_s: number;
  steps: RouteStep[];
}

/** `[min_lng, min_lat, max_lng, max_lat]`. */
export type Bbox = [number, number, number, number];

/** Trường `route` của `RouteResponse`. */
export interface Route {
  distance_m: number;
  duration_s: number;
  /** Google encoded polyline, giải mã bằng `decodePolyline(polyline, polyline_precision)`. */
  polyline: string;
  polyline_precision: number;
  /** `[min_lng, min_lat, max_lng, max_lat]`. */
  bbox: Bbox;
  legs: RouteLeg[];
}

/** Schema `RouteResponse`. */
export interface RouteResponse {
  route: Route;
  /** Điểm đã gắn vào đường, cùng thứ tự với `points`. */
  snapped?: LatLng[];
}

/** Schema `MatrixRequest`. */
export interface MatrixRequest {
  sources: LatLng[];
  destinations: LatLng[];
  mode?: TravelMode;
}

/** Trạng thái từng phần tử ma trận. */
export type MatrixElementStatus = 'ok' | 'no_route' | 'unsnappable';

/** Schema `MatrixElement`. */
export interface MatrixElement {
  status: MatrixElementStatus;
  duration_s?: number;
  distance_m?: number;
}

/** Một hàng của ma trận (một nguồn). */
export interface MatrixRow {
  elements: MatrixElement[];
}

/** Schema `MatrixResponse`. */
export interface MatrixResponse {
  /** Mỗi nguồn một hàng, mỗi đích một phần tử. */
  rows: MatrixRow[];
}

/** Mã lỗi API (schema `ErrorResponse.error.code`). */
export type ApiErrorCode =
  | 'invalid_argument'
  | 'missing_key'
  | 'invalid_key'
  | 'key_inactive'
  | 'scope_denied'
  | 'key_restricted'
  | 'not_found'
  | 'route_unsnappable_point'
  | 'route_out_of_bounds'
  | 'rate_limited'
  | 'quota_exceeded'
  | 'unavailable'
  | 'internal';

/** Schema `ErrorResponse`. */
export interface ErrorResponse {
  error: {
    code: ApiErrorCode;
    message: string;
    request_id?: string;
  };
}

/** Tên style bản đồ. v1 có `streets`; style mới thêm sau không phá vỡ API. */
export type StyleName = 'streets' | (string & {});
