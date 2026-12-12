/* Bản giả tối thiểu của react-native cho test trên Node. */
import { createElement, type PropsWithChildren } from 'react';

type AnyProps = PropsWithChildren<Record<string, unknown>>;

export const Platform: { OS: string } = { OS: 'android' };

export const View = (props: AnyProps) => createElement('View', props);
export const Text = (props: AnyProps) => createElement('Text', props);

export const StyleSheet = {
  create: <T,>(styles: T): T => styles,
};
