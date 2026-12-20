import { useEffect, useState } from 'react';
import { deviceSyncEngine } from './syncEngine';
import type { SyncStatusSnapshot } from './types';

export function useDeviceSync(): SyncStatusSnapshot {
  const [snapshot, setSnapshot] = useState<SyncStatusSnapshot>(() =>
    deviceSyncEngine.getSnapshot()
  );

  useEffect(() => {
    void deviceSyncEngine.init();
    return deviceSyncEngine.subscribe(setSnapshot);
  }, []);

  return snapshot;
}
