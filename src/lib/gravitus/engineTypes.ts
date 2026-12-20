import type { GravitusAutomationMode, GravitusSystem } from './types';

export type DerivedOrbit = 0 | 1 | 2 | 3;
export type DerivedNoteType = 'sun' | 'evergreen' | 'reference' | 'inbox' | 'archive';
export type DerivedNoteRole = 'sun' | 'planet';

export interface NoteGraphEntry {
  id: string;
  outLinks: string[]; // resolved target note ids (unique)
  backlinks: string[]; // resolved source note ids (unique)
  internalLinks: string[]; // links (in + out) to same system
  crossLinksBySystem: Record<string, number>; // neighbor system -> total in+out links
  ghostTargets: string[];
}

export interface GravitusGraph {
  byId: Record<string, NoteGraphEntry>;
}

export interface DerivedNoteState {
  id: string;
  system: string;
  gravity: number;
  weight: number; // 0..100 normalized to system Gmax
  orbit: DerivedOrbit;
  role: DerivedNoteRole;
  type: DerivedNoteType;
  bridges: string[]; // neighbor system slugs connected to this note
  neighborWeights: Record<string, number>; // neighbor system -> link count
  components: {
    backlinksNorm: number;
    accessNorm: number;
    recencyNorm: number;
  };
}

export interface OrbitHysteresisEntry {
  orbit: DerivedOrbit;
  lastOrbitChangeAt: number;
}

export interface SunCandidateState {
  candidateId: string;
  sinceAt: number;
}

export interface ReclassifyPendingState {
  targetSystem: string;
  confirmations: number;
  lastEvaluatedAt: number;
}

export interface StructuralCounterState {
  lastChangeAt: number;
}

export interface BlockedProposalEntry {
  key: string; // deterministic fingerprint
  blockedUntil: number;
}

export interface AutomationLease {
  deviceId: string;
  expiresAt: number;
}

export interface GravitusDerivedCache {
  evaluatedAt: number;
  orbitsByNote: Record<string, OrbitHysteresisEntry>;
  sunBySystem: Record<string, { sunId: string; candidate?: SunCandidateState }>;
  pendingReclassify: Record<string, ReclassifyPendingState>;
  pendingSupernovaSince: Record<string, number>;
  pendingFrontierSince: Record<string, number>;
  lastStructuralChangeBySystem: Record<string, StructuralCounterState>;
  blockedProposals: BlockedProposalEntry[];
  lease?: AutomationLease | null;
}

export function createEmptyDerivedCache(): GravitusDerivedCache {
  return {
    evaluatedAt: 0,
    orbitsByNote: {},
    sunBySystem: {},
    pendingReclassify: {},
    pendingSupernovaSince: {},
    pendingFrontierSince: {},
    lastStructuralChangeBySystem: {},
    blockedProposals: [],
    lease: null,
  };
}

export interface SystemPairAffinity {
  a: string;
  b: string;
  coreAffinity: number; // links between orbit <= 1 on both sides (Sun-Sun counts 2)
  coreAffinityN: number; // coreAffinity / max(1, min(|core(a)|, |core(b)|))
  edgeContacts: number; // links between orbit >= 2 on both sides
  edgeNoteIdsA: string[];
  edgeNoteIdsB: string[];
  mixedContacts: number; // one core, one edge (used for direction only)
  isBinary: boolean;
  hasOverlapZone: boolean;
}

export interface GravitusReorgLogEntry {
  id: string;
  at: number;
  kind: 'move' | 'new-sun' | 'supernova' | 'frontier-merge';
  affectedNoteIds: string[];
  previousSystems: Record<string, string>; // noteId -> previous system
  createdSystemId?: string;
  previousSunId?: string;
  proposalKey: string;
  reason: string;
  undone?: boolean;
}

export interface GravitusAutomationProposal {
  key: string;
  kind: 'move' | 'new-sun' | 'supernova' | 'frontier-merge';
  targetSystemId: string;
  targetSystemName?: string;
  affectedNoteIds: string[];
  sourceSystemIds: string[];
  reason: string;
}

export interface GravitusEvaluationResult {
  graph: GravitusGraph;
  derivedByNote: Record<string, DerivedNoteState>;
  affinities: SystemPairAffinity[];
  binaries: SystemPairAffinity[];
  overlapZones: SystemPairAffinity[];
  updatedNotesSystem: Array<{ noteId: string; from: string; to: string }>;
  createdSystems: GravitusSystem[];
  newLogEntries: GravitusReorgLogEntry[];
  proposals: GravitusAutomationProposal[];
  cache: GravitusDerivedCache;
  elapsedMs: number;
}

export interface EvaluateGravitusInput {
  notes: Array<{
    id: string;
    title: string;
    body: string;
    system: string;
    systemLocked?: boolean;
    isSun?: boolean;
    createdAt: number;
    lastUsedAt: number;
    accessScore: number;
    deletedAt?: number;
  }>;
  systems: GravitusSystem[];
  cache: GravitusDerivedCache;
  vaultCreatedAt: number;
  deviceId: string;
  mode: GravitusAutomationMode;
  now: number;
  runStructural?: boolean;
}
