import type { EzconGeo } from '@ezcon/geo-core';
import { act, type ReactElement } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { vi } from 'vitest';

export interface Deferred<T> {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(error: unknown): void;
}

export function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export interface PendingCall {
  args: unknown[];
  signal: AbortSignal;
  deferred: Deferred<unknown>;
}

/**
 * Client giả: mỗi lần gọi `autocomplete` / `route` / `reverse` trả một Promise treo, test tự quyết
 * khi nào và theo thứ tự nào thì trả kết quả.
 */
export function fakeGeo() {
  const calls: Record<'autocomplete' | 'route' | 'reverse', PendingCall[]> = {
    autocomplete: [],
    route: [],
    reverse: [],
  };
  const make = (name: keyof typeof calls) =>
    vi.fn((...args: unknown[]) => {
      const opts = args[args.length - 1] as { signal: AbortSignal };
      const d = deferred<unknown>();
      calls[name].push({ args, signal: opts.signal, deferred: d });
      return d.promise;
    });
  const geo = {
    autocomplete: make('autocomplete'),
    route: make('route'),
    reverse: make('reverse'),
  } as unknown as EzconGeo;
  return { geo, calls };
}

/** Render một hook trong component thử, đọc kết quả mới nhất qua `result.current`. */
export function renderHook<P, R>(hook: (props: P) => R, initialProps: NoInfer<P>) {
  const result = { current: undefined as R };
  function Probe({ p }: { p: P }) {
    const value = hook(p);
    // Ghi kết quả ra ngoài để test đọc (chỉ dùng trong test).
    result.current = value;
    return null;
  }
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(<Probe p={initialProps} />);
  });
  return {
    result,
    rerender(p: NoInfer<P>) {
      act(() => renderer.update(<Probe p={p} />));
    },
    unmount() {
      act(() => renderer.unmount());
    },
  };
}

export function render(element: ReactElement): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(element);
  });
  return renderer;
}

/** Chạy hết microtask đang chờ (Promise đã resolve) trong `act`. */
export async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}
