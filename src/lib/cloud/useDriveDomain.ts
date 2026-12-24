import { useCallback, useEffect, useRef, useState } from 'react';
import {
  GoogleApiDisabledError,
  GoogleInsufficientScopeError,
  GoogleReconnectRequiredError,
  type GoogleAccountConnection,
} from '../googleCalendar';
import {
  getDeviceId,
  readDomainFile,
  writeDomainFile,
  type CloudDomainName,
} from './driveStore';
import { readOfflineDomain, writeOfflineDomain } from './offlineCache';
import { useCloudStatus } from './useCloudStatus';

interface UseDriveDomainOptions<T> {
  domain: CloudDomainName;
  account: GoogleAccountConnection | null;
  enabled: boolean;
  state: T;
  setState: (next: T) => void;
  merge: (local: T, remote: T, remoteUpdatedAt: number) => T;
}

export function canPushDomain(params: {
  enabled: boolean;
  hasAccount: boolean;
  readyForAccount: string | null;
  currentAccountId: string | null;
  hash: string;
  lastPushedHash: string;
  pendingPush: boolean;
}): boolean {
  if (!params.enabled || !params.hasAccount || !params.currentAccountId) return false;
  if (params.readyForAccount !== params.currentAccountId) return false;
  return params.hash !== params.lastPushedHash || params.pendingPush;
}

export function useDriveDomain<T>({
  domain,
  account,
  enabled,
  state,
  setState,
  merge,
}: UseDriveDomainOptions<T>): {
  ready: boolean;
  pullNow: () => Promise<void>;
  flushNow: (override?: T) => Promise<boolean>;
} {
  const { setGlobalStatus, markDomainSynced, syncNonce } = useCloudStatus();
  const [ready, setReady] = useState(false);

  const stateRef = useRef(state);
  stateRef.current = state;
  const setStateRef = useRef(setState);
  setStateRef.current = setState;
  const mergeRef = useRef(merge);
  mergeRef.current = merge;

  const readyForAccountRef = useRef<string | null>(null);
  const lastPushedHashRef = useRef<string>('');
  const pendingPushRef = useRef<boolean>(false);

  const pullNow = useCallback(async () => {
    if (!enabled || !account) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setGlobalStatus('offline');
      return;
    }

    setGlobalStatus('syncing');
    try {
      const remoteEnv = await readDomainFile<T>(account, domain, true);
      if (remoteEnv) {
        const merged = mergeRef.current(
          stateRef.current,
          remoteEnv.data,
          remoteEnv.updatedAt
        );
        const mergedHash = JSON.stringify(merged);
        const remoteHash = JSON.stringify(remoteEnv.data);
        const hadPendingOffline = pendingPushRef.current;

        setStateRef.current(merged);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('impluvium:remote-data-applied', { detail: { domain } })
          );
        }

        if (hadPendingOffline && mergedHash !== remoteHash) {
          const written = await writeDomainFile(account, domain, merged);
          lastPushedHashRef.current = mergedHash;
          pendingPushRef.current = false;
          void writeOfflineDomain(account.id, domain, written, false);
        } else {
          lastPushedHashRef.current = mergedHash;
          pendingPushRef.current = false;
          void writeOfflineDomain(
            account.id,
            domain,
            {
              v: 1,
              updatedAt: remoteEnv.updatedAt,
              deviceId: remoteEnv.deviceId,
              data: merged,
            },
            false
          );
        }
      } else {
        const written = await writeDomainFile(account, domain, stateRef.current);
        lastPushedHashRef.current = JSON.stringify(stateRef.current);
        pendingPushRef.current = false;
        void writeOfflineDomain(account.id, domain, written, false);
      }
      readyForAccountRef.current = account.id;
      setReady(true);
      markDomainSynced(domain);
      setGlobalStatus('synced');
    } catch (err) {
      if (err instanceof GoogleApiDisabledError) {
        setGlobalStatus('error', err.message);
      } else if (
        err instanceof GoogleInsufficientScopeError ||
        err instanceof GoogleReconnectRequiredError
      ) {
        setGlobalStatus('needs-reauth', err.message);
      } else {
        setGlobalStatus(
          'error',
          err instanceof Error ? err.message : `Erro ao sincronizar ${domain}.`
        );
      }
    }
  }, [account, domain, enabled, markDomainSynced, setGlobalStatus]);

  // Initial offline-first hydration + remote pull on login / account switch
  useEffect(() => {
    if (!enabled || !account) {
      readyForAccountRef.current = null;
      setReady(false);
      return;
    }
    if (readyForAccountRef.current === account.id) return;
    let cancelled = false;

    const hydrateAndPull = async () => {
      const cached = await readOfflineDomain<T>(account.id, domain);
      if (cancelled) return;
      if (cached) {
        setStateRef.current(cached.envelope.data);
        lastPushedHashRef.current = cached.dirty ? '' : JSON.stringify(cached.envelope.data);
        pendingPushRef.current = cached.dirty;
        readyForAccountRef.current = account.id;
        setReady(true);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('impluvium:remote-data-applied', { detail: { domain } })
          );
        }
      }
      await pullNow();
    };

    void hydrateAndPull();
    return () => {
      cancelled = true;
    };
  }, [account, domain, enabled, pullNow]);

  // Manual sync trigger
  useEffect(() => {
    if (syncNonce === 0) return;
    void pullNow();
  }, [syncNonce, pullNow]);

  const pushState = useCallback(
    async (payload: T): Promise<boolean> => {
      if (!enabled || !account || readyForAccountRef.current !== account.id) return false;
      const hash = JSON.stringify(payload);
      if (hash === lastPushedHashRef.current) return true;

      const localEnvelope = {
        v: 1 as const,
        updatedAt: Date.now(),
        deviceId: getDeviceId(),
        data: payload,
      };

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        pendingPushRef.current = true;
        await writeOfflineDomain(account.id, domain, localEnvelope, true);
        setGlobalStatus('offline');
        return false;
      }

      setGlobalStatus('syncing');
      try {
        const written = await writeDomainFile(account, domain, payload);
        lastPushedHashRef.current = hash;
        pendingPushRef.current = false;
        void writeOfflineDomain(account.id, domain, written, false);
        markDomainSynced(domain);
        setGlobalStatus('synced');
        return true;
      } catch (err) {
        pendingPushRef.current = true;
        await writeOfflineDomain(account.id, domain, localEnvelope, true);
        if (err instanceof GoogleApiDisabledError) {
          setGlobalStatus('error', err.message);
        } else if (
          err instanceof GoogleInsufficientScopeError ||
          err instanceof GoogleReconnectRequiredError
        ) {
          setGlobalStatus('needs-reauth', err.message);
        } else {
          setGlobalStatus(
            'error',
            err instanceof Error ? err.message : `Erro ao salvar ${domain}.`
          );
        }
        return false;
      }
    },
    [account, domain, enabled, markDomainSynced, setGlobalStatus]
  );

  // Debounced push (800ms) only after ready
  useEffect(() => {
    const hash = JSON.stringify(state);
    if (
      !canPushDomain({
        enabled,
        hasAccount: Boolean(account),
        readyForAccount: readyForAccountRef.current,
        currentAccountId: account?.id ?? null,
        hash,
        lastPushedHash: lastPushedHashRef.current,
        pendingPush: pendingPushRef.current,
      })
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      void pushState(stateRef.current);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [account, enabled, pushState, state]);

  // Flush on visibilitychange=hidden / pagehide; pull on focus/online/60s interval
  useEffect(() => {
    if (!enabled || !account) return;

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        void pushState(stateRef.current);
      } else if (document.visibilityState === 'visible') {
        void pullNow();
      }
    };
    const onPageHide = () => {
      void pushState(stateRef.current);
    };
    const onFocus = () => {
      void pullNow();
    };
    const onOnline = () => {
      if (pendingPushRef.current) {
        void pushState(stateRef.current);
      } else {
        void pullNow();
      }
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void pullNow();
      }
    }, 60_000);

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
    };
  }, [account, enabled, pullNow, pushState]);

  const flushNow = useCallback(
    (override?: T) => pushState(override !== undefined ? override : stateRef.current),
    [pushState]
  );

  return { ready, pullNow, flushNow };
}
