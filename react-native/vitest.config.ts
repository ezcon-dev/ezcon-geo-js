import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

const here = (p: string) => resolve(import.meta.dirname, p);

export default defineConfig({
  test: {
    include: ['test/**/*.test.{ts,tsx}'],
    environment: 'node',
    setupFiles: ['test/setup.ts'],
  },
  resolve: {
    alias: {
      // Mã nguồn geo-core, để test không cần build geo-core trước.
      '@ezcon/geo-core': here('../js/geo-core/src/index.ts'),
      // Bản giả gọn của react-native và maplibre-react-native (component host dạng chuỗi) để
      // render bằng react-test-renderer trên Node. Kiểu vẫn kiểm theo gói thật (tsconfig.json).
      'react-native': here('test/mocks/react-native.tsx'),
      '@maplibre/maplibre-react-native': here('test/mocks/maplibre.tsx'),
    },
  },
});
