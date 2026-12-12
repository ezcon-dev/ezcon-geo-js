/**
 * App ví dụ: lấy khoá từ server của app → gõ tìm địa điểm → chọn gợi ý → vẽ tuyến xe máy lên bản đồ.
 *
 * Chỉ là một màn hình mẫu (không phải dự án RN đầy đủ). Chép vào app RN có cài
 * `@ezcon/geo-react-native`, `@maplibre/maplibre-react-native` (xem README của gói).
 */
import {
  EzconMapView,
  Marker,
  RouteLine,
  createEzconGeoForApp,
  formatDistance,
  formatDuration,
  isEzconGeoError,
  routeBounds,
  useAutocomplete,
  useRoute,
  type EzconGeo,
  type LatLng,
  type Place,
} from '@ezcon/geo-react-native';
import { Camera } from '@maplibre/maplibre-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

/** Đường dẫn cấu hình trên server của CHÍNH app (không phải của EZCON). */
const CONFIG_URL = 'https://api.app-cua-ban.vn/mobile/config';
/** Package name (Android) / bundle ID (iOS) đã khai báo khi xin khoá. Bản 1.0.0 chưa tự đọc được. */
const APP_ID = 'vn.congty.app';
/** Vị trí xuất phát mẫu (Sa Đéc). App thật lấy từ GPS. */
const ORIGIN: LatLng = { lat: 10.2918, lng: 105.759 };

/**
 * Khoá công khai `ezg_pk_…` lấy từ server của app lúc khởi động, như một giá trị cấu hình.
 * Không viết cứng khoá trong mã: đổi khoá chỉ cần đổi trên server, không phải phát hành lại app.
 * (App thật nên lưu khoá trên máy để lần mở sau dùng ngay, rồi cập nhật ngầm.)
 */
async function fetchMapsKey(): Promise<string> {
  const res = await fetch(CONFIG_URL);
  if (!res.ok) throw new Error(`Không lấy được cấu hình: HTTP ${res.status}`);
  const config = (await res.json()) as { mapsKey: string };
  return config.mapsKey;
}

export default function App() {
  const [geo, setGeo] = useState<EzconGeo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchMapsKey().then(
      (apiKey) => {
        if (cancelled) return;
        const client = createEzconGeoForApp({
          apiKey,
          appId: APP_ID,
          // Khoá bị thu hồi / tạm khoá: lấy lại cấu hình. Bản đồ mở lần sau dùng khoá mới.
          onKeyRejected: () => {
            fetchMapsKey().then(
              (fresh) => client.setApiKey(fresh),
              () => undefined,
            );
          },
        });
        setGeo(client);
      },
      (e: unknown) => {
        if (!cancelled) setError(String(e));
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  if (error !== null) return <Text style={styles.message}>{error}</Text>;
  if (geo === null) return <ActivityIndicator style={styles.message} />;
  return <MapScreen geo={geo} />;
}

function MapScreen({ geo }: { geo: EzconGeo }) {
  const [text, setText] = useState('');
  const [destination, setDestination] = useState<Place | null>(null);
  const [placeError, setPlaceError] = useState<string | null>(null);

  // Gợi ý: hook tự chờ ngừng gõ 250 ms, huỷ yêu cầu cũ; phiên gợi ý do SDK tự quản.
  const suggestions = useAutocomplete(geo, text, { focus: ORIGIN, limit: 5 });
  // Chỉ đường: chưa chọn điểm đến thì truyền null, hook không gửi gì.
  const route = useRoute(geo, destination ? [ORIGIN, destination.location] : null, { mode: 'motorcycle' });

  const choose = async (placeId: string) => {
    try {
      // Chi tiết địa điểm (có toạ độ); SDK gửi kèm và đóng phiên gợi ý.
      const place = await geo.place(placeId);
      setDestination(place);
      setText('');
      setPlaceError(null);
    } catch (e) {
      setPlaceError(isEzconGeoError(e) ? `${e.code}: ${e.message}` : String(e));
    }
  };

  const summary = route.data
    ? `${formatDistance(route.data.route.distance_m)} · ${formatDuration(route.data.route.duration_s)}`
    : null;

  return (
    <View style={styles.screen}>
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder="Tìm địa điểm, vd: chợ sa đéc"
        style={styles.input}
        autoCorrect={false}
      />
      {suggestions.loading ? <ActivityIndicator /> : null}
      {suggestions.error ? <Text style={styles.error}>{suggestions.error.message}</Text> : null}
      {placeError ? <Text style={styles.error}>{placeError}</Text> : null}
      {suggestions.results.length > 0 ? (
        <FlatList
          style={styles.list}
          data={suggestions.results}
          keyExtractor={(item) => item.place_id}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <Pressable style={styles.row} onPress={() => void choose(item.place_id)}>
              <Text style={styles.name}>{item.name}</Text>
              <Text style={styles.address}>{item.address}</Text>
            </Pressable>
          )}
        />
      ) : null}

      {/* Ghi công OSM + EZCON Geo luôn hiện, không tắt được. */}
      <EzconMapView geo={geo} mapStyle="streets">
        <Camera
          initialViewState={{ center: [ORIGIN.lng, ORIGIN.lat], zoom: 14 }}
          {...(route.data
            ? { bounds: routeBounds(route.data), padding: { top: 60, right: 40, bottom: 60, left: 40 }, duration: 600 }
            : {})}
        />
        {route.data ? <RouteLine route={route.data} /> : null}
        <Marker id="origin" coordinate={ORIGIN} color="#1a73e8" />
        {destination ? <Marker id="destination" coordinate={destination.location} /> : null}
      </EzconMapView>

      {summary ? <Text style={styles.summary}>{summary}</Text> : null}
      {route.loading ? <ActivityIndicator /> : null}
      {route.error ? <Text style={styles.error}>{`${route.error.code}: ${route.error.message}`}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingTop: 48 },
  message: { flex: 1, textAlign: 'center', textAlignVertical: 'center' },
  input: { marginHorizontal: 12, marginBottom: 8, padding: 10, borderWidth: 1, borderColor: '#cccccc', borderRadius: 8 },
  list: { maxHeight: 240 },
  row: { paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#dddddd' },
  name: { fontWeight: '600' },
  address: { color: '#666666', fontSize: 12 },
  summary: { padding: 12, fontSize: 16, fontWeight: '600' },
  error: { marginHorizontal: 12, color: '#c62828' },
});
