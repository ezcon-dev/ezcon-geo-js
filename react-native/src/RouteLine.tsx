import { decodePolyline, type Route, type RouteResponse } from '@ezcon/geo-core';
import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';
import { useMemo } from 'react';

/** GeoJSON Feature LineString của một tuyến (toạ độ `[lng, lat]`). */
export interface RouteLineFeature {
  type: 'Feature';
  properties: Record<string, never>;
  geometry: { type: 'LineString'; coordinates: [number, number][] };
}

/** Đổi tuyến thành GeoJSON LineString (toạ độ `[lng, lat]`), giải mã theo `polyline_precision`. */
export function routeToLineString(route: Route | RouteResponse): RouteLineFeature {
  const r = 'route' in route ? route.route : route;
  return polylineToLineString(r.polyline, r.polyline_precision);
}

function polylineToLineString(polyline: string, precision: number): RouteLineFeature {
  return {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'LineString',
      coordinates: decodePolyline(polyline, precision).map((p) => [p.lng, p.lat]),
    },
  };
}

export interface RouteLineProps {
  /** Tuyến từ `geo.route()` / `useRoute()`: nhận cả `RouteResponse` hoặc trường `route` của nó. */
  route: Route | RouteResponse;
  /** Tiền tố id của source và layer. Mặc định `ezcon-route`. Vẽ nhiều tuyến thì đặt id khác nhau. */
  id?: string;
  /** Màu tuyến. Mặc định `#1a73e8`. */
  color?: string;
  /** Độ rộng tuyến (px). Mặc định 6. */
  width?: number;
  /** Màu viền quanh tuyến; `null` để bỏ viền. Mặc định trắng. */
  casingColor?: string | null;
  /** Vẽ tuyến dưới layer có id này (vd để nhãn đường nằm trên tuyến). */
  beforeId?: string;
}

/** Vẽ tuyến lên `EzconMapView` (GeoJSONSource + Layer kiểu `line`). */
export function RouteLine({
  route,
  id = 'ezcon-route',
  color = '#1a73e8',
  width = 6,
  casingColor = '#ffffff',
  beforeId,
}: RouteLineProps) {
  const { polyline, polyline_precision: precision } = 'route' in route ? route.route : route;
  const shape = useMemo(() => polylineToLineString(polyline, precision), [polyline, precision]);

  return (
    <GeoJSONSource id={`${id}-source`} data={shape}>
      {casingColor !== null ? (
        <Layer
          type="line"
          id={`${id}-casing`}
          beforeId={beforeId}
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': casingColor, 'line-width': width + 4 }}
        />
      ) : null}
      <Layer
        type="line"
        id={`${id}-line`}
        beforeId={beforeId}
        layout={{ 'line-cap': 'round', 'line-join': 'round' }}
        paint={{ 'line-color': color, 'line-width': width }}
      />
    </GeoJSONSource>
  );
}
