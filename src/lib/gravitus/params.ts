/**
 * Single configurable parameters object for Gravitus.
 * Matches the specification in GEMINI.md.
 */
export const DEFAULT_GRAVITUS_PARAMS = {
  // Gravity weights (components normalized 0-1 per system before applying)
  gravity: {
    backlinksWeight: 3,
    accessWeight: 2,
    recencyWeight: 1,
    recencyHalfLifeDays: 30,
    crossSystemBacklinkMultiplier: 1.5,
  },

  // Orbits by percentile within system
  orbits: {
    orbit1TopPercent: 0.1,
    orbit2TopPercent: 0.3,
    hysteresisPercentMargin: 0.03,
    hysteresisDays: 7,
    archiveInactiveDays: 180,
  },

  // Sun election
  sun: {
    minAdvantageRatio: 0.2,
    persistenceDays: 7,
  },

  // Inter-system coupling
  systems: {
    binaryCoreAffinityMin: 3,
    binaryRelativeAffinityMin: 0.15,
    overlapMinBorderNotes: 3,
  },

  // Structural automation
  automation: {
    reclassifyMinCrossRatio: 0.6,
    reclassifyMinResolvedLinks: 2,
    reclassifyConfirmEvaluations: 2,
    reclassifyMinIntervalHours: 24,
    supernovaOrbit1MinCount: 12,
    supernovaOrbit1Percent: 0.15,
    supernovaPersistenceDays: 7,
    supernovaSystemMaxNotes: 150,
    supernovaMinSubcommunityNotes: 5,
    supernovaMinCohesion: 0.6,
    frontierMergeMinBorderNotes: 5,
    frontierMergeMinCrossLinks: 8,
    frontierMergePersistenceDays: 14,
    maxStructuralChangesPerSystemPerWeek: 1,
    vaultWarmupDays: 14,
    vaultMinNotesForAutomation: 30,
  },

  // Access score EMA & batching
  access: {
    emaAlpha: 0.3,
    throttleMs: 60_000,
    pushBatchWindowMs: 5 * 60_000,
  },

  // Sharded Drive persistence
  storage: {
    shardCount: 32,
    tombstoneTtlMs: 30 * 24 * 60 * 60 * 1000,
  },
} as const;

export type GravitusParams = typeof DEFAULT_GRAVITUS_PARAMS;
