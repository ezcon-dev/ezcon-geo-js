import { createEzconGeo, encodePolyline, type FetchInit, type RouteResponse } from '@ezcon/geo-core';
import { act } from 'react';
import { Platform } from 'react-native';
import { afterEach, describe, expect, it } from 'vitest';
import * as pkg from '../src/index.js';
import {
  ATTRIBUTION_TEXT,
  EzconMapView,
  Marker,
  RN_SDK_VERSION,
  RouteLine,
  createEzconGeoForApp,
  routeToLineString,
} from '../src/index.js';
import { render } from './helpers.js';

const noFetch = () => Promise.reject(new Error('không dùng mạng trong test'));

function attributionText(r: ReturnType<typeof render>): string {
  const box = r.root.findByProps({ testID: 'ezcon-geo-attribution' });
  return box.findByType('Text' as never).props.children as string;
}

afterEach(() => {
  Platform.OS = 'android';
});

describe('createEzconGeoForApp', () => {
  it.each([
    ['android', 'android'],
    ['ios', 'ios'],
  ])('Platform.OS=%s → header nền tảng, X-Ezg-Sdk react-native', async (os, type) => {
    Platform.OS = os as typeof Platform.OS;
    const calls: { url: string; init: FetchInit }[] = [];
    const geo = createEzconGeoForApp({
      apiKey: 'ezg_pk_test_abc',
      appId: 'vn.x.driver',
      fetch: (url, init) => {
        calls.push({ url, init });
        return Promise.resolve(new Response('{"results":[]}', { status: 200 }));
      },
    });
    await geo.autocomplete('cafe');
    const h = new Headers(calls[0]!.init.headers);
    expect(h.get('x-ezg-platform')).toBe(type);
    expect(h.get('x-ezg-app-id')).toBe('vn.x.driver');
    expect(h.get('x-ezg-sdk')).toBe(`react-native/${RN_SDK_VERSION}`);
    expect(geo.styleUrl()).toContain(`&app=${type}%3Avn.x.driver`);
  });

  it('luôn từ chối khoá bí mật', () => {
    expect(() =>
      createEzconGeoForApp({ apiKey: 'ezg_sk_test_0000000000000000000000000000', appId: 'a.b', fetch: noFetch }),
    ).toThrow(expect.objectContaining({ code: 'invalid_key' }));
  });

  it('xuất lại toàn bộ @ezcon/geo-core', () => {
    expect(typeof pkg.createEzconGeo).toBe('function');
    expect(typeof pkg.formatDistance).toBe('function');
    expect(typeof pkg.decodePolyline).toBe('function');
    expect(pkg.EzconGeoError).toBeDefined();
    expect(pkg.SDK_VERSION).toBe('1.0.0');
  });
});

describe('EzconMapView', () => {
  const geoFor = (key: string) =>
    createEzconGeoForApp({ apiKey: key, appId: 'vn.x.driver', fetch: noFetch, baseUrl: 'https://api.example.test/v1' });

  it('mapStyle = geo.styleUrl("streets") kèm khoá và app', () => {
    const geo = geoFor('ezg_pk_test_one');
    const r = render(<EzconMapView geo={geo} />);
    const map = r.root.findByType('MLMap' as never);
    expect(map.props.mapStyle).toBe(
      'https://api.example.test/v1/styles/streets.json?key=ezg_pk_test_one&app=android%3Avn.x.driver',
    );
  });

  it('luôn hiện ghi công; không prop nào tắt được', () => {
    const geo = geoFor('ezg_pk_test_one');
    const r = render(
      // @ts-expect-error: prop `attribution` bị bỏ khỏi kiểu; JS thuần vẫn truyền được nên phải bị ghi đè.
      <EzconMapView geo={geo} attribution={false} logo={false} style={{ height: 300 }} testID="map">
        <RouteLine route={{ route: routeOf([]) }} />
      </EzconMapView>,
    );
    expect(attributionText(r)).toBe('EZCON Geo');
    expect(ATTRIBUTION_TEXT).toBe('EZCON Geo');
    // Nút (i) (ghi công đầy đủ: Microsoft, Google, Overture…) luôn bật; props khác của MapLibre vẫn được chuyển tiếp.
    const map = r.root.findByType('MLMap' as never);
    expect(map.props.attribution).toBe(true);
    expect(map.props.logo).toBe(false);
    expect(map.props.testID).toBe('map');
    expect(map.findAllByType('MLGeoJSONSource' as never)).toHaveLength(1);
  });

  it('setApiKey không đổi style của bản đồ đang mở; mở lại (gắn lại) thì dùng khoá mới', () => {
    const geo = geoFor('ezg_pk_test_one');
    const r = render(<EzconMapView geo={geo} />);
    geo.setApiKey('ezg_pk_test_two');
    act(() => r.update(<EzconMapView geo={geo} touchZoom={false} />));
    expect(r.root.findByType('MLMap' as never).props.mapStyle).toContain('key=ezg_pk_test_one');
    act(() => r.unmount());

    const r2 = render(<EzconMapView geo={geo} />);
    expect(r2.root.findByType('MLMap' as never).props.mapStyle).toContain('key=ezg_pk_test_two');
  });

  it('đổi tên style hoặc đổi client thì lấy lại URL', () => {
    const geo = geoFor('ezg_pk_test_one');
    const r = render(<EzconMapView geo={geo} />);
    act(() => r.update(<EzconMapView geo={geo} mapStyle="night" />));
    expect(r.root.findByType('MLMap' as never).props.mapStyle).toContain('/styles/night.json');
    const other = createEzconGeo({ apiKey: 'ezg_pk_test_three', fetch: noFetch, baseUrl: 'https://h/v1' });
    act(() => r.update(<EzconMapView geo={other} mapStyle="night" />));
    expect(r.root.findByType('MLMap' as never).props.mapStyle).toBe('https://h/v1/styles/night.json?key=ezg_pk_test_three');
  });
});

function routeOf(points: { lat: number; lng: number }[], precision = 6): RouteResponse['route'] {
  return {
    distance_m: 0,
    duration_s: 0,
    polyline: encodePolyline(points, precision),
    polyline_precision: precision,
    bbox: [0, 0, 0, 0],
    legs: [],
  };
}

describe('RouteLine', () => {
  const pts = [
    { lat: 10.2918, lng: 105.759 },
    { lat: 10.2921, lng: 105.76025 },
  ];

  it.each([6, 5])('giải mã polyline theo polyline_precision=%d, toạ độ [lng, lat]', (precision) => {
    const r = render(<RouteLine route={{ route: routeOf(pts, precision) }} />);
    const source = r.root.findByType('MLGeoJSONSource' as never);
    const coords = (source.props.data as { geometry: { coordinates: number[][] } }).geometry.coordinates;
    expect(coords).toHaveLength(2);
    expect(coords[0]![0]).toBeCloseTo(105.759, 9);
    expect(coords[0]![1]).toBeCloseTo(10.2918, 9);
    expect(source.props.id).toBe('ezcon-route-source');
    const layers = source.findAllByType('MLLayer' as never);
    expect(layers.map((l) => l.props.id)).toEqual(['ezcon-route-casing', 'ezcon-route-line']);
    expect(layers.every((l) => l.props.type === 'line')).toBe(true);
  });

  it('nhận cả trường route; tuỳ chỉnh màu, độ rộng, bỏ viền', () => {
    const r = render(<RouteLine route={routeOf(pts)} id="alt" color="#ff0000" width={4} casingColor={null} beforeId="labels" />);
    const layers = r.root.findAllByType('MLLayer' as never);
    expect(layers).toHaveLength(1);
    expect(layers[0]!.props).toMatchObject({
      id: 'alt-line',
      beforeId: 'labels',
      paint: { 'line-color': '#ff0000', 'line-width': 4 },
    });
  });

  it('routeToLineString', () => {
    const f = routeToLineString({ route: routeOf(pts) });
    expect(f.type).toBe('Feature');
    expect(f.geometry.type).toBe('LineString');
    expect(f.geometry.coordinates[1]![0]).toBeCloseTo(105.76025, 9);
  });
});

describe('Marker', () => {
  it('nhận { lat, lng }, đổi sang lngLat [lng, lat]; có chấm mặc định', () => {
    const r = render(<Marker coordinate={{ lat: 10.29, lng: 105.75 }} id="m1" />);
    const m = r.root.findByType('MLMarker' as never);
    expect(m.props.lngLat).toEqual([105.75, 10.29]);
    expect(m.props.id).toBe('m1');
    expect(m.props.anchor).toBe('center');
    expect(m.findAllByType('View' as never)).toHaveLength(1);
  });
});
