import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { CloudDomainName } from './driveStore';

export type CloudSyncState =
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'error'
  | 'needs-reauth';

interface CloudStatusContextValue {
  status: CloudSyncState;
  lastError: string | null;
  domainSyncTimes: Partial<Record<CloudDomainName, number>>;
  setGlobalStatus: (next: CloudSyncState, error?: string | null) => void;
  markDomainSynced: (domain: CloudDomainName, ts?: number) => void;
  syncNonce: number;
  triggerSyncNow: () => void;
}

const CloudStatusContext = createContext<CloudStatusContextValue | null>(null);

export function CloudStatusProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<CloudSyncState>(() =>
    typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'idle'
  );
  const [lastError, setLastError] = useState<string | null>(null);
  const [domainSyncTimes, setDomainSyncTimes] = useState<
    Partial<Record<CloudDomainName, number>>
  >({});
  const [syncNonce, setSyncNonce] = useState(0);

  const setGlobalStatus = useCallback((next: CloudSyncState, error?: string | null) => {
    setStatus(next);
    setLastError(error ?? null);
  }, []);

  const markDomainSynced = useCallback((domain: CloudDomainName, ts = Date.now()) => {
    setDomainSyncTimes((prev) => ({ ...prev, [domain]: ts }));
  }, []);

  const triggerSyncNow = useCallback(() => {
    setSyncNonce((n) => n + 1);
  }, []);

  const value = useMemo(
    () => ({
      status,
      lastError,
      domainSyncTimes,
      setGlobalStatus,
      markDomainSynced,
      syncNonce,
      triggerSyncNow,
    }),
    [status, lastError, domainSyncTimes, setGlobalStatus, markDomainSynced, syncNonce, triggerSyncNow]
  );

  return (
    <CloudStatusContext.Provider value={value}>{children}</CloudStatusContext.Provider>
  );
}

export function useCloudStatus(): CloudStatusContextValue {
  const ctx = useContext(CloudStatusContext);
  if (!ctx) {
    throw new Error('useCloudStatus deve ser usado dentro de CloudStatusProvider.');
  }
  return ctx;
}
