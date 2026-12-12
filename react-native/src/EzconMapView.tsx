import type { EzconGeo, StyleName } from '@ezcon/geo-core';
import { Map, type MapProps, type MapRef } from '@maplibre/maplibre-react-native';
import { useState, type ReactNode, type Ref } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { ATTRIBUTION_TEXT } from './attribution.js';

export interface EzconMapViewProps
  extends Omit<MapProps, 'mapStyle' | 'style' | 'ref' | 'children' | 'attribution'> {
  /** Client tạo bằng `createEzconGeoForApp` / `createEzconGeo`. */
  geo: EzconGeo;
  /** Tên style EZCON Geo. Mặc định `streets`. */
  mapStyle?: StyleName;
  /** Style của khung bao ngoài. Mặc định `{ flex: 1 }`. */
  style?: StyleProp<ViewStyle>;
  /** Ref tới `Map` của MapLibre (`getCenter`, `getBounds`, `queryRenderedFeatures`…). */
  ref?: Ref<MapRef>;
  children?: ReactNode;
}

interface ResolvedStyle {
  geo: EzconGeo;
  name: StyleName;
  url: string;
}

/**
 * Bản đồ MapLibre dùng style EZCON Geo, luôn hiện ghi công "EZCON Geo"
 * và nút (i) của MapLibre. Nút (i) mở ghi công của các nguồn khác (Microsoft, Google, Overture Maps Foundation) lấy từ style.
 * Không có prop để tắt cả hai.
 *
 * URL style (kèm khoá) được lấy **một lần khi bản đồ được gắn**: gọi `geo.setApiKey()` không nạp lại
 * bản đồ đang mở; lần mở bản đồ sau (gắn lại component) mới dùng khoá mới.
 */
export function EzconMapView(props: EzconMapViewProps) {
  const { geo, mapStyle = 'streets', style, ref, children, attributionPosition, ...mapProps } = props;

  const [resolved, setResolved] = useState<ResolvedStyle>(() => ({
    geo,
    name: mapStyle,
    url: geo.styleUrl(mapStyle),
  }));
  // Chỉ lấy lại URL khi đổi client hoặc đổi style, không phải khi đổi khoá.
  if (resolved.geo !== geo || resolved.name !== mapStyle) {
    setResolved({ geo, name: mapStyle, url: geo.styleUrl(mapStyle) });
  }

  return (
    <View style={[styles.container, style]}>
      <Map
        {...mapProps}
        ref={ref}
        style={styles.map}
        mapStyle={resolved.url}
        // Nút (i) giữ ghi công đầy đủ; không cho tắt dù khách truyền gì (JS thuần bỏ qua được kiểu).
        attribution
        // Đẩy nút ghi công của MapLibre lên trên dòng ghi công của EZCON Geo.
        attributionPosition={attributionPosition ?? { bottom: 26, right: 8 }}
      >
        {children}
      </Map>
      <View style={styles.attribution} testID="ezcon-geo-attribution">
        <Text style={styles.attributionText} numberOfLines={1} accessibilityRole="text">
          {ATTRIBUTION_TEXT}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, overflow: 'hidden' },
  map: { flex: 1 },
  attribution: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    zIndex: 1000,
    elevation: 1000,
    pointerEvents: 'none',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderTopLeftRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
  },
  attributionText: { fontSize: 10, color: '#333333' },
});
