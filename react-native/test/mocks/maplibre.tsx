/* Bản giả tối thiểu của @maplibre/maplibre-react-native: render thành component host để test đọc props. */
import { createElement, type PropsWithChildren } from 'react';

type AnyProps = PropsWithChildren<Record<string, unknown>>;

export const Map = (props: AnyProps) => createElement('MLMap', props);
export const GeoJSONSource = (props: AnyProps) => createElement('MLGeoJSONSource', props);
export const Layer = (props: AnyProps) => createElement('MLLayer', props);
export const Marker = (props: AnyProps) => createElement('MLMarker', props);
