/**
 * Application domain hook encapsulating Cronos, Cycles, Projects & Goals,
 * and Finance Ledger state + Google Drive sync (SoC + SRP).
 */

import { useCallback, useState } from 'react';
import { useDriveDomain } from '../lib/cloud/useDriveDomain';
import type { GoogleAccountConnection } from '../lib/googleCalendar';
import {
  mergeCronosEntries,
  type ActiveCronosSession,
  type CronosTimeEntry,
} from '../lib/cronos';
import {
  mergeCycleRetrospectives,
  type CycleRetrospectivesMap,
} from '../lib/cycles';
import {
  EMPTY_PROJECTS_GOALS_STATE,
  mergeProjectsGoalsState,
  type ProjectsGoalsState,
} from '../lib/projectsGoals';
import {
  EMPTY_FINANCE_LEDGER_STATE,
  mergeFinanceLedgerState,
  type FinanceLedgerState,
} from '../lib/financeLedger';

interface UseWorkspaceDomainsOptions {
  account: GoogleAccountConnection | null;
  enabled: boolean;
}

export function useWorkspaceDomains({ account, enabled }: UseWorkspaceDomainsOptions) {
  const [cronosEntries, setCronosEntries] = useState<CronosTimeEntry[]>([]);
  const [cycleRetrospectives, setCycleRetrospectives] = useState<CycleRetrospectivesMap>({});
  const [projectsGoals, setProjectsGoals] = useState<ProjectsGoalsState>(
    EMPTY_PROJECTS_GOALS_STATE
  );
  const [financeLedger, setFinanceLedger] = useState<FinanceLedgerState>(
    EMPTY_FINANCE_LEDGER_STATE
  );
  const [activeCronosSync, setActiveCronosSync] = useState<{
    session: ActiveCronosSession | null;
    updatedAt: number;
  }>({ session: null, updatedAt: 0 });

  const activeCronosSession = activeCronosSync.session;
  const setActiveCronosSession = useCallback(
    (
      next:
        | ActiveCronosSession
        | null
        | ((prev: ActiveCronosSession | null) => ActiveCronosSession | null)
    ) => {
      setActiveCronosSync((prev) => ({
        session: typeof next === 'function' ? next(prev.session) : next,
        updatedAt: Date.now(),
      }));
    },
    []
  );

  useDriveDomain<CronosTimeEntry[]>({
    domain: 'time-entries.json',
    account,
    enabled,
    state: cronosEntries,
    setState: setCronosEntries,
    merge: (local, remote) => mergeCronosEntries(local, remote),
  });

  useDriveDomain<{ session: ActiveCronosSession | null; updatedAt: number }>({
    domain: 'cronos-active.json',
    account,
    enabled,
    state: activeCronosSync,
    setState: setActiveCronosSync,
    merge: (local, remote) => (local.updatedAt >= remote.updatedAt ? local : remote),
  });

  useDriveDomain<CycleRetrospectivesMap>({
    domain: 'cycles.json',
    account,
    enabled,
    state: cycleRetrospectives,
    setState: setCycleRetrospectives,
    merge: (local, remote) => mergeCycleRetrospectives(local, remote),
  });

  useDriveDomain<ProjectsGoalsState>({
    domain: 'projects-goals.json',
    account,
    enabled,
    state: projectsGoals,
    setState: setProjectsGoals,
    merge: (local, remote) => mergeProjectsGoalsState(local, remote),
  });

  useDriveDomain<FinanceLedgerState>({
    domain: 'finance-ledger.json',
    account,
    enabled,
    state: financeLedger,
    setState: setFinanceLedger,
    merge: (local, remote) => mergeFinanceLedgerState(local, remote),
  });

  return {
    cronosEntries,
    setCronosEntries,
    activeCronosSession,
    setActiveCronosSession,
    cycleRetrospectives,
    setCycleRetrospectives,
    projectsGoals,
    setProjectsGoals,
    financeLedger,
    setFinanceLedger,
  };
}
