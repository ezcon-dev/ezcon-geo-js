import type { LatLng } from '@ezcon/geo-core';
import { Marker as MapLibreMarker, type Anchor, type MarkerProps as MapLibreMarkerProps } from '@maplibre/maplibre-react-native';
import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';

export interface MarkerProps {
  /** Vị trí, dạng `{ lat, lng }` như mọi chỗ khác của SDK. */
  coordinate: LatLng;
  /** Mã định danh duy nhất của marker. */
  id?: string;
  /** View tuỳ chỉnh (một phần tử). Bỏ trống để dùng chấm tròn mặc định. */
  children?: ReactElement;
  /** Màu chấm tròn mặc định. Mặc định `#e53935`. */
  color?: string;
  /** Điểm của view đặt trùng toạ độ. Mặc định `center`. */
  anchor?: Anchor;
  /** Lệch theo pixel so với `anchor`. */
  offset?: MapLibreMarkerProps['offset'];
  onPress?: MapLibreMarkerProps['onPress'];
  testID?: string;
}

/** Đánh dấu một điểm trên `EzconMapView` (bọc `Marker` của MapLibre, nhận `{ lat, lng }`). */
export function Marker({ coordinate, children, color = '#e53935', anchor = 'center', ...rest }: MarkerProps) {
  return (
    <MapLibreMarker {...rest} lngLat={[coordinate.lng, coordinate.lat]} anchor={anchor}>
      {children ?? <View style={[styles.dot, { backgroundColor: color }]} />}
    </MapLibreMarker>
  );
}

const styles = StyleSheet.create({
  dot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 3,
    borderColor: '#ffffff',
  },
});
