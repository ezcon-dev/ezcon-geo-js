import { createEzconGeo, type EzconGeo, type EzconGeoOptions, type PlatformInfo } from '@ezcon/geo-core';
import { Platform } from 'react-native';
import { RN_SDK_VERSION } from './version.js';

export interface EzconGeoAppOptions
  extends Omit<EzconGeoOptions, 'platform' | 'sdkName' | 'sdkVersion' | 'allowSecretKey'> {
  /**
   * Package name (Android) hoặc bundle ID (iOS) của app, đúng như đã khai báo khi xin khoá.
   * Bản 1.0.0 chưa có module native tự đọc giá trị này, nên app phải truyền vào.
   */
  appId: string;
}

function platformType(os: string): PlatformInfo['type'] | undefined {
  if (os === 'android' || os === 'ios' || os === 'web') return os;
  return undefined;
}

/**
 * Tạo client EZCON Geo cho app React Native: tự điền `platform` theo `Platform.OS`
 * (header `X-Ezg-Platform` / `X-Ezg-App-Id`, `?app=` của style), header `X-Ezg-Sdk: react-native/…`,
 * và luôn từ chối khoá bí mật.
 *
 * ```ts
 * // Khoá lấy từ server của app lúc khởi động, không viết cứng trong mã.
 * const geo = createEzconGeoForApp({ apiKey: config.mapsKey, appId: 'vn.congty.app' });
 * ```
 */
export function createEzconGeoForApp(options: EzconGeoAppOptions): EzconGeo {
  const { appId, ...rest } = options;
  const type = platformType(Platform.OS);
  return createEzconGeo({
    ...rest,
    platform: type ? { type, appId } : undefined,
    sdkName: 'react-native',
    sdkVersion: RN_SDK_VERSION,
    allowSecretKey: false,
  });
}
