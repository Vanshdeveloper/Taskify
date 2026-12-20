/**
 * Entry point for feature: Device Sync (device-sync)
 * Opt-in, local-only, end-to-end encrypted cross-device sync.
 */
export const FEATURE_META = {
  id: 'device-sync',
  name: 'Device Sync',
  status: 'in-progress' as const,
};

export * from './types';
export * from './merge';
export * from './presence';
export * from './crypto';
export * from './pairing';
export * from './transport';
export { deviceSyncEngine, DeviceSyncEngine } from './syncEngine';
export { useDeviceSync } from './useDeviceSync';
export { PairingSheet } from './PairingSheet';
