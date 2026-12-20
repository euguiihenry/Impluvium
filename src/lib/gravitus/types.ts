export type GravitusSystemOrigin = 'seed' | 'auto' | 'user';
export type GravitusSystemOrbitType = 'S' | 'P';
export type GravitusAutomationMode = 'auto' | 'notify' | 'off';

/** Persisted core Note entity. Derived fields (orbit, weight, type, role, bridges) are NEVER stored as truth. */
export interface GravitusNote {
  id: string;
  title: string;
  /** Markdown body WITHOUT YAML frontmatter. */
  body: string;
  /** System slug (current assignment). */
  system: string;
  /** True only when user explicitly corrected classification. */
  systemLocked?: boolean;
  /** True when explicitly defined as a Sun (central theme). A system may have multiple Suns. */
  isSun?: boolean;
  /** Optional explicit host Sun ID (used in 'Separados' / Tipo S multi-Sun systems). */
  hostSunId?: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
  lastUsedAt: number;
  /** Exponential moving average of access frequency. */
  accessScore: number;
  deletedAt?: number;
}

/** Lightweight index entry synced on the 60s pull without downloading all note bodies. */
export interface GravitusNoteIndexItem {
  id: string;
  title: string;
  /** Clean plain-text preview (no frontmatter, markdown or separators). */
  snippet: string;
  system: string;
  systemLocked?: boolean;
  isSun?: boolean;
  tags: string[];
  createdAt: number;
  updatedAt: number;
  lastUsedAt: number;
  accessScore: number;
  shard: string;
  deletedAt?: number;
}

export interface GravitusSystem {
  /** Slug identifier. */
  id: string;
  name: string;
  colorIndex: number;
  origin: GravitusSystemOrigin;
  /** Multi-Sun orbital configuration: 'S' = independent mini-systems, 'P' = circumbinary barycenter. */
  orbitType?: GravitusSystemOrbitType;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

export interface GravitusTombstone {
  id: string;
  deletedAt: number;
}

export interface GravitusIndexData {
  notes: GravitusNoteIndexItem[];
  systems: GravitusSystem[];
  noteTombstones: GravitusTombstone[];
  systemTombstones: GravitusTombstone[];
}

export interface GravitusShardEntry {
  body: string;
  updatedAt: number;
  deletedAt?: number;
}

export type GravitusShardData = Record<string, GravitusShardEntry>;

export interface GravitusYamlFrontmatter {
  id?: string;
  title?: string;
  system?: string;
  tags?: string[];
  last_reviewed?: string;
  last_used?: string;
  /** Ignored on import (recalculated in G2), kept only for export snapshot. */
  type?: string;
  role?: string;
  orbit?: number;
  weight?: number;
  bridges?: string[];
}

export interface ParsedNoteFile {
  meta: GravitusYamlFrontmatter;
  body: string;
  warnings: string[];
}

export interface WikiLinkRef {
  raw: string;
  target: string;
  alias?: string;
  section?: string;
}

export interface ResolvedWikiLink extends WikiLinkRef {
  resolvedId: string | null;
  ghost: boolean;
}

export interface GravitusExportSnapshot {
  id: string;
  title: string;
  type: string;
  system: string;
  role: string;
  orbit: number;
  weight: number;
  bridges: string[];
  last_used: string;
  tags: string[];
}
