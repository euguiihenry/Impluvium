import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { Button, Drawer } from '@heroui/react';
import { Orbit } from 'lucide-react';
import type { QuickNote } from '../../hooks/usePriorityStore';
import type { GoalItem } from '../../lib/projectsGoals';
import { evaluateGravitus, inferNewNoteSystem, undoReorganization } from '../../lib/gravitus/engine';
import {
  createEmptyDerivedCache,
  type DerivedOrbit,
  type GravitusDerivedCache,
  type GravitusReorgLogEntry,
} from '../../lib/gravitus/engineTypes';
import { renameWikiLinksInBody } from '../../lib/gravitus/links';
import {
  extractBodyTags,
  mergeUniqueTags,
  parseNoteFile,
  slugifySystemId,
} from '../../lib/gravitus/parser';
import {
  createAccessTracker,
  createSeedVault,
  migrateQuickNotesToGravitus,
} from '../../lib/gravitus/store';
import type {
  GravitusAutomationMode,
  GravitusNote,
  GravitusSystem,
  GravitusSystemOrbitType,
} from '../../lib/gravitus/types';
import { ConfirmDialog } from '../../components/dialogs/ConfirmDialog';
import { GravitusConnectionsPanel } from './GravitusConnectionsPanel';
import { GravitusEditor } from './GravitusEditor';
import { GravitusFlashcardsView } from './GravitusFlashcardsView';
import { GravitusGraphView } from './GravitusGraphView';
import {
  extractFlashcardsFromNotes,
  getDueFlashcards,
  reviewFlashcard,
  type FlashcardRating,
  type GravitusFlashcardProgress,
} from '../../lib/gravitus/flashcards';
import { GravitusPreview } from './GravitusPreview';
import { GravitusSidebar } from './GravitusSidebar';
import { memoryStore } from '../../lib/memoryStore';
import { ReorgLogDrawer } from './ReorgLogDrawer';
import { cn } from '../../lib/utils';

interface GravitusModuleProps {
  /** Legacy adapter kept synchronized with App.tsx Drive store (notes.json + gravitus-index.json). */
  notes: QuickNote[];
  setNotes: Dispatch<SetStateAction<QuickNote[]>>;
  automationMode?: GravitusAutomationMode;
  onShowToast?: (text: string, isError?: boolean) => void;
  focusNoteId?: string | null;
  goals?: GoalItem[];
}

const GRAVITUS_LOCAL_KEY = 'impluvium-gravitus-ui-v1';

interface PersistedMeta {
  systems: GravitusSystem[];
  metaByNote: Record<
    string,
    Pick<
      GravitusNote,
      'system' | 'systemLocked' | 'isSun' | 'hostSunId' | 'tags' | 'createdAt' | 'lastUsedAt' | 'accessScore' | 'deletedAt'
    > & { sortOrder?: number; linkedGoalId?: string; linkedCycleId?: string }
  >;
  cache: GravitusDerivedCache;
  reorgLog: GravitusReorgLogEntry[];
  flashcardsProgress?: Record<string, GravitusFlashcardProgress>;
}

function loadMeta(initialNotes: QuickNote[]): PersistedMeta {
  try {
    const raw = memoryStore.getItem(GRAVITUS_LOCAL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedMeta;
      if (Array.isArray(parsed.systems) && parsed.metaByNote) {
        return parsed;
      }
    }
  } catch {
    // fallback to migration
  }
  const migrated = migrateQuickNotesToGravitus(initialNotes);
  const metaByNote: PersistedMeta['metaByNote'] = {};
  for (const n of migrated.notes) {
    metaByNote[n.id] = {
      system: n.system,
      systemLocked: n.systemLocked,
      tags: n.tags,
      createdAt: n.createdAt,
      lastUsedAt: n.lastUsedAt,
      accessScore: n.accessScore,
    };
  }
  return {
    systems: migrated.systems,
    metaByNote,
    cache: createEmptyDerivedCache(),
    reorgLog: [],
  };
}

export function GravitusModule({
  notes,
  setNotes,
  automationMode = 'auto',
  onShowToast,
  focusNoteId,
  goals = [],
}: GravitusModuleProps) {
  const [meta, setMeta] = useState<PersistedMeta>(() => loadMeta(notes));
  const [activeNoteId, setActiveNoteId] = useState<string | null>(() => notes[0]?.id ?? null);
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);
  const [activeOrbitFilter, setActiveOrbitFilter] = useState<DerivedOrbit | null>(null);
  const [sectionTab, setSectionTab] = useState<'notes' | 'graph' | 'flashcards'>('notes');
  const [showInspector, setShowInspector] = useState(true);
  const [mobileTab, setMobileTab] = useState<'nav' | 'edit' | 'preview' | 'connections'>('edit');
  const [connectionsDrawerOpen, setConnectionsDrawerOpen] = useState(false);
  const [reorgOpen, setReorgOpen] = useState(false);
  const [confirmDeleteSystemId, setConfirmDeleteSystemId] = useState<string | null>(null);
  const [confirmPermanentDeleteIds, setConfirmPermanentDeleteIds] = useState<string[] | null>(null);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'error'>('saved');

  const accessTrackerRef = useRef(createAccessTracker());
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const skipNextLocalPushRef = useRef(false);
  const firstMetaEffectRef = useRef(true);

  useEffect(() => {
    if (firstMetaEffectRef.current) {
      firstMetaEffectRef.current = false;
      return;
    }
    try {
      memoryStore.setItem(GRAVITUS_LOCAL_KEY, JSON.stringify(meta));
    } catch {
      // ignore quota
    }
    if (skipNextLocalPushRef.current) {
      skipNextLocalPushRef.current = false;
      return;
    }
    window.dispatchEvent(
      new CustomEvent('impluvium:local-data-changed', {
        detail: { domain: 'gravitus-ui.json' },
      }),
    );
  }, [meta]);

  useEffect(() => {
    const onRemoteApplied = (evt: Event) => {
      const domain = (evt as CustomEvent<{ domain?: string }>).detail?.domain;
      if (domain !== 'gravitus-ui.json') return;
      try {
        const raw = memoryStore.getItem(GRAVITUS_LOCAL_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as PersistedMeta;
        if (Array.isArray(parsed.systems) && parsed.metaByNote) {
          skipNextLocalPushRef.current = true;
          setMeta(parsed);
        }
      } catch {
        // ignore invalid remote cache
      }
    };
    window.addEventListener('impluvium:remote-data-applied', onRemoteApplied);
    return () => window.removeEventListener('impluvium:remote-data-applied', onRemoteApplied);
  }, []);

  useEffect(() => {
    if (focusNoteId) {
      setActiveNoteId(focusNoteId);
      setMobileTab('edit');
    }
  }, [focusNoteId]);

  useEffect(() => {
    const onExternalMeta = (evt: Event) => {
      const detail = (
        evt as CustomEvent<{
          noteId: string;
          system: string;
          isSun?: boolean;
          hostSunId?: string;
          createdAt: number;
        }>
      ).detail;
      if (!detail?.noteId || !detail?.system) return;
      setMeta((prev) => ({
        ...prev,
        metaByNote: {
          ...prev.metaByNote,
          [detail.noteId]: {
            system: detail.system,
            ...(detail.isSun ? { isSun: true } : {}),
            ...(detail.hostSunId ? { hostSunId: detail.hostSunId } : {}),
            tags: [],
            createdAt: detail.createdAt,
            lastUsedAt: detail.createdAt,
            accessScore: 0.5,
          },
        },
      }));
      setActiveNoteId(detail.noteId);
    };
    window.addEventListener('impluvium:gravitus-meta-updated', onExternalMeta);
    return () => window.removeEventListener('impluvium:gravitus-meta-updated', onExternalMeta);
  }, []);

  const gravitusNotes = useMemo<GravitusNote[]>(() => {
    const now = Date.now();
    return notes.map((qn) => {
      const m = meta.metaByNote[qn.id];
      const parsed = parseNoteFile(qn.body || '');
      const bodyTags = extractBodyTags(parsed.body);
      const updatedMs = Date.parse(qn.updatedAt || '') || now;
      return {
        id: qn.id,
        title: qn.title,
        body: parsed.body,
        system: m?.system ?? 'inbox',
        systemLocked: m?.systemLocked,
        isSun: m?.isSun,
        hostSunId: m?.hostSunId,
        tags: mergeUniqueTags(m?.tags ?? parsed.meta.tags ?? [], bodyTags),
        createdAt: m?.createdAt ?? updatedMs,
        updatedAt: updatedMs,
        lastUsedAt: m?.lastUsedAt ?? updatedMs,
        accessScore: m?.accessScore ?? 0,
        deletedAt: m?.deletedAt,
      };
    });
  }, [notes, meta.metaByNote]);

  const activeNotes = useMemo(
    () => gravitusNotes.filter((n) => !n.deletedAt),
    [gravitusNotes],
  );
  const trashedNotes = useMemo(() => {
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    return gravitusNotes.filter((n) => n.deletedAt && n.deletedAt >= cutoff);
  }, [gravitusNotes]);

  const evaluation = useMemo(
    () =>
      evaluateGravitus({
        notes: activeNotes,
        systems: meta.systems,
        cache: meta.cache,
        vaultCreatedAt: meta.systems[0]?.createdAt ?? Date.now(),
        deviceId: 'local',
        mode: automationMode,
        now: Date.now(),
        runStructural: false,
      }),
    [activeNotes, meta.systems, meta.cache, automationMode],
  );

  const activeNote =
    activeNotes.find((n) => n.id === activeNoteId) ?? activeNotes[0] ?? null;

  const hasSeedGuide = activeNotes.some((n) => n.id === '20261219-gravitus-manifesto');

  const markSaving = () => {
    setSaveStatus('saving');
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => setSaveStatus('saved'), 900);
  };

  const handleSelectNote = (id: string) => {
    setActiveNoteId(id);
    setMobileTab('edit');
    const target = activeNotes.find((n) => n.id === id);
    if (!target) return;
    const tracked = accessTrackerRef.current(target, Date.now());
    if (tracked.updated) {
      setMeta((prev) => ({
        ...prev,
        metaByNote: {
          ...prev.metaByNote,
          [id]: {
            ...(prev.metaByNote[id] ?? {
              system: target.system,
              tags: target.tags,
              createdAt: target.createdAt,
              lastUsedAt: target.lastUsedAt,
              accessScore: target.accessScore,
            }),
            lastUsedAt: tracked.note.lastUsedAt,
            accessScore: tracked.note.accessScore,
          },
        },
      }));
    }
  };

  const handleCreateNote = (
    contextSystem?: string,
    presetTitle = 'Nova nota',
    asSun = false,
    hostSunId?: string,
  ) => {
    const now = Date.now();
    const id = crypto.randomUUID();
    const targetSys = inferNewNoteSystem({ activeSystem: contextSystem });

    setNotes((prev) => [
      { id, title: presetTitle, body: '', updatedAt: new Date(now).toISOString() },
      ...prev,
    ]);
    setMeta((prev) => {
      const hasSys = prev.systems.some((s) => s.id === targetSys);
      const nextSystems = hasSys
        ? prev.systems
        : [
            ...prev.systems,
            {
              id: targetSys,
              name: targetSys === 'inbox' ? 'Caixa de entrada' : targetSys,
              colorIndex: prev.systems.length % 8,
              origin: 'seed' as const,
              createdAt: now,
              updatedAt: now,
            },
          ];
      return {
        ...prev,
        systems: nextSystems,
        metaByNote: {
          ...prev.metaByNote,
          [id]: {
            system: targetSys,
            ...(asSun ? { isSun: true } : {}),
            ...(hostSunId && !asSun ? { hostSunId } : {}),
            tags: [],
            createdAt: now,
            lastUsedAt: now,
            accessScore: asSun ? 1 : 0.2,
          },
        },
      };
    });
    setActiveNoteId(id);
    setMobileTab('edit');
    markSaving();
  };

  const handleAssignHostSun = (noteId: string, sunId: string) => {
    setMeta((prev) => {
      const existing = prev.metaByNote[noteId];
      return {
        ...prev,
        metaByNote: {
          ...prev.metaByNote,
          [noteId]: {
            ...(existing ?? {
              system: activeNotes.find((n) => n.id === noteId)?.system ?? 'inbox',
              tags: [],
              createdAt: Date.now(),
              lastUsedAt: Date.now(),
              accessScore: 0.2,
            }),
            hostSunId: sunId || undefined,
          },
        },
      };
    });
    onShowToast?.(sunId ? 'Nota associada ao Sol.' : 'Associação ao Sol definida como automática.');
  };

  const handleToggleSun = (noteId: string) => {
    setMeta((prev) => {
      const existing = prev.metaByNote[noteId];
      const nextIsSun = !existing?.isSun;
      return {
        ...prev,
        metaByNote: {
          ...prev.metaByNote,
          [noteId]: {
            ...(existing ?? {
              system: activeNotes.find((n) => n.id === noteId)?.system ?? 'inbox',
              tags: [],
              createdAt: Date.now(),
              lastUsedAt: Date.now(),
              accessScore: 0.5,
            }),
            isSun: nextIsSun,
          },
        },
      };
    });
    onShowToast?.('Status de Sol atualizado.');
  };

  const handleCreateSystem = (
    name: string,
    colorIndex: number,
    orbitType: GravitusSystemOrbitType = 'S',
  ) => {
    const now = Date.now();
    let slug = slugifySystemId(name);
    let suffix = 2;
    while (meta.systems.some((s) => s.id === slug)) {
      slug = `${slugifySystemId(name)}-${suffix++}`;
    }
    setMeta((prev) => ({
      ...prev,
      systems: [
        ...prev.systems,
        { id: slug, name, colorIndex, origin: 'user', orbitType, createdAt: now, updatedAt: now },
      ],
    }));
    onShowToast?.(
      `Sistema "${name}" criado (${orbitType === 'P' ? 'Sóis unidos' : 'Sóis separados'}).`,
    );
  };

  const handleUpdateSystem = (
    id: string,
    name: string,
    colorIndex: number,
    orbitType: GravitusSystemOrbitType = 'S',
  ) => {
    setMeta((prev) => ({
      ...prev,
      systems: prev.systems.map((s) =>
        s.id === id ? { ...s, name, colorIndex, orbitType, updatedAt: Date.now() } : s,
      ),
    }));
    onShowToast?.(
      `Sistema "${name}" atualizado (${orbitType === 'P' ? 'Sóis unidos' : 'Sóis separados'}).`,
    );
  };

  const executeDeleteSystem = (id: string) => {
    setMeta((prev) => {
      if (prev.systems.length <= 1) return prev;
      const nextSystems = prev.systems.filter((s) => s.id !== id);
      const fallbackSys =
        nextSystems.find((s) => s.id === 'inbox') ?? nextSystems[0];
      const nextMeta = { ...prev.metaByNote };
      for (const [nId, entry] of Object.entries(nextMeta)) {
        if (entry.system === id) {
          nextMeta[nId] = {
            ...entry,
            system: fallbackSys.id,
            hostSunId: undefined,
          };
        }
      }
      return { ...prev, systems: nextSystems, metaByNote: nextMeta };
    });
    setConfirmDeleteSystemId(null);
    onShowToast?.('Sistema excluído.');
  };

  const handleDeleteSystem = (id: string) => {
    if (meta.systems.length <= 1) {
      onShowToast?.('Você precisa manter pelo menos um sistema.', true);
      return;
    }
    const sysNotesCount = activeNotes.filter((n) => n.system === id).length;
    if (sysNotesCount === 0) {
      executeDeleteSystem(id);
      return;
    }
    setConfirmDeleteSystemId(id);
  };

  const handleUpdateTitle = (title: string) => {
    if (!activeNote) return;
    setNotes((prev) =>
      prev.map((n) =>
        n.id === activeNote.id ? { ...n, title, updatedAt: new Date().toISOString() } : n,
      ),
    );
    markSaving();
  };

  const handleUpdateBody = (body: string) => {
    if (!activeNote) return;
    setNotes((prev) =>
      prev.map((n) =>
        n.id === activeNote.id ? { ...n, body, updatedAt: new Date().toISOString() } : n,
      ),
    );
    markSaving();
  };

  const handleDeleteNote = (id: string) => {
    const now = Date.now();
    setMeta((prev) => {
      const existing = prev.metaByNote[id];
      return {
        ...prev,
        metaByNote: {
          ...prev.metaByNote,
          [id]: {
            ...(existing ?? {
              system: 'inbox',
              tags: [],
              createdAt: now,
              lastUsedAt: now,
              accessScore: 0,
            }),
            deletedAt: now,
          },
        },
      };
    });
    onShowToast?.('Nota movida para a lixeira (30 dias).');
  };

  const noteSortOrders = useMemo<Record<string, number | undefined>>(() => {
    const map: Record<string, number | undefined> = {};
    for (const [id, entry] of Object.entries(meta.metaByNote)) {
      if (typeof entry.sortOrder === 'number') {
        map[id] = entry.sortOrder;
      }
    }
    return map;
  }, [meta.metaByNote]);

  const handleReorderNotes = (orderedIds: string[]) => {
    if (orderedIds.length === 0) return;
    setMeta((prev) => {
      const nextMeta = { ...prev.metaByNote };
      orderedIds.forEach((id, idx) => {
        const existing = nextMeta[id];
        const fallback = activeNotes.find((n) => n.id === id);
        nextMeta[id] = {
          ...(existing ?? {
            system: fallback?.system ?? 'inbox',
            tags: fallback?.tags ?? [],
            createdAt: fallback?.createdAt ?? Date.now(),
            lastUsedAt: fallback?.lastUsedAt ?? Date.now(),
            accessScore: fallback?.accessScore ?? 0,
          }),
          sortOrder: idx,
        };
      });
      return { ...prev, metaByNote: nextMeta };
    });
  };

  const handleRestoreNote = (id: string) => {
    setMeta((prev) => {
      const existing = prev.metaByNote[id];
      if (!existing) return prev;
      return {
        ...prev,
        metaByNote: {
          ...prev.metaByNote,
          [id]: { ...existing, deletedAt: undefined },
        },
      };
    });
    setActiveNoteId(id);
    onShowToast?.('Nota restaurada!');
  };

  const executePermanentDeleteNotes = (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    setNotes((prev) => prev.filter((n) => !idSet.has(n.id)));
    setMeta((prev) => {
      const nextMetaByNote = { ...prev.metaByNote };
      for (const id of idSet) {
        delete nextMetaByNote[id];
      }
      for (const [key, entry] of Object.entries(nextMetaByNote)) {
        if (entry.hostSunId && idSet.has(entry.hostSunId)) {
          nextMetaByNote[key] = { ...entry, hostSunId: undefined };
        }
      }
      return {
        ...prev,
        metaByNote: nextMetaByNote,
      };
    });
    if (activeNoteId && idSet.has(activeNoteId)) {
      setActiveNoteId(null);
    }
    setConfirmPermanentDeleteIds(null);
    onShowToast?.(
      ids.length === 1
        ? 'Nota excluída permanentemente.'
        : `${ids.length} notas excluídas permanentemente.`,
    );
  };

  const handleRequestPermanentDelete = (ids: string[]) => {
    if (ids.length === 0) return;
    setConfirmPermanentDeleteIds(ids);
  };

  const handleMoveAndLock = (noteId: string, targetSystemId: string) => {
    const prevSys = activeNotes.find((n) => n.id === noteId)?.system ?? 'inbox';
    setMeta((prev) => ({
      ...prev,
      metaByNote: {
        ...prev.metaByNote,
        [noteId]: {
          ...(prev.metaByNote[noteId] ?? {
            system: targetSystemId,
            tags: [],
            createdAt: Date.now(),
            lastUsedAt: Date.now(),
            accessScore: 0,
          }),
          system: targetSystemId,
          systemLocked: true,
        },
      },
      reorgLog: [
        {
          id: `manual-${noteId}-${Date.now()}`,
          at: Date.now(),
          kind: 'move',
          affectedNoteIds: [noteId],
          previousSystems: { [noteId]: prevSys },
          proposalKey: `manual:${noteId}:${targetSystemId}`,
          reason: `Classificação corrigida manualmente para ${targetSystemId}.`,
        },
        ...prev.reorgLog,
      ],
    }));
    onShowToast?.('Nota movida e travada neste sistema.');
  };

  const handleUnlock = (noteId: string) => {
    setMeta((prev) => {
      const existing = prev.metaByNote[noteId];
      if (!existing) return prev;
      return {
        ...prev,
        metaByNote: {
          ...prev.metaByNote,
          [noteId]: { ...existing, systemLocked: false },
        },
      };
    });
    onShowToast?.('Nota destravada para organização automática.');
  };

  const handleRenameLinks = (oldTitle: string, newTitle: string) => {
    let totalReplaced = 0;
    setNotes((prev) =>
      prev.map((n) => {
        const res = renameWikiLinksInBody(n.body, oldTitle, newTitle);
        totalReplaced += res.replacedCount;
        return res.replacedCount > 0
          ? { ...n, body: res.body, updatedAt: new Date().toISOString() }
          : n;
      }),
    );
    onShowToast?.(
      totalReplaced > 0
        ? `${totalReplaced} link(s) atualizado(s).`
        : 'Nenhum link apontava para o título anterior.',
    );
  };

  const handleUndoReorg = (logId: string) => {
    const entry = meta.reorgLog.find((e) => e.id === logId);
    if (!entry || entry.undone) return;
    const undone = undoReorganization({
      notes: activeNotes,
      systems: meta.systems,
      logEntry: entry,
      cache: meta.cache,
      now: Date.now(),
    });
    setMeta((prev) => {
      const nextMetaByNote = { ...prev.metaByNote };
      for (const upd of undone.updatedNotesSystem) {
        if (nextMetaByNote[upd.noteId]) {
          nextMetaByNote[upd.noteId] = { ...nextMetaByNote[upd.noteId], system: upd.to };
        }
      }
      return {
        ...prev,
        systems: undone.removedSystemId
          ? prev.systems.filter((s) => s.id !== undone.removedSystemId)
          : prev.systems,
        metaByNote: nextMetaByNote,
        cache: undone.cache,
        reorgLog: prev.reorgLog.map((l) => (l.id === logId ? undone.undoneEntry : l)),
      };
    });
    onShowToast?.('Reorganização desfeita.');
  };

  const flashcardsProgress = meta.flashcardsProgress ?? {};
  const dueFlashcardsCount = useMemo(() => {
    const cards = extractFlashcardsFromNotes(activeNotes);
    return getDueFlashcards(cards, flashcardsProgress).length;
  }, [activeNotes, flashcardsProgress]);

  const handleReviewFlashcard = (cardId: string, rating: FlashcardRating) => {
    setMeta((prev) => {
      const prevProg = prev.flashcardsProgress?.[cardId];
      const nextProg = reviewFlashcard(cardId, rating, prevProg, Date.now());
      return {
        ...prev,
        flashcardsProgress: {
          ...(prev.flashcardsProgress ?? {}),
          [cardId]: nextProg,
        },
      };
    });
  };

  const handleAddSeedGuide = () => {
    const seed = createSeedVault(Date.now());
    setNotes((prev) => {
      if (prev.some((n) => n.id === seed.note.id)) return prev;
      return [
        {
          id: seed.note.id,
          title: seed.note.title,
          body: seed.note.body,
          updatedAt: new Date(seed.note.updatedAt).toISOString(),
        },
        ...prev,
      ];
    });
    setMeta((prev) => ({
      ...prev,
      systems: prev.systems.some((s) => s.id === seed.system.id)
        ? prev.systems
        : [...prev.systems, seed.system],
      metaByNote: {
        ...prev.metaByNote,
        [seed.note.id]: {
          system: seed.system.id,
          tags: seed.note.tags,
          createdAt: seed.note.createdAt,
          lastUsedAt: seed.note.lastUsedAt,
          accessScore: seed.note.accessScore,
        },
      },
    }));
    setActiveNoteId(seed.note.id);
    onShowToast?.('Guia "Teoria Gravitus" adicionado!');
  };

  return (
    <div className="mx-auto flex h-full w-full max-w-[1680px] flex-col gap-3 px-4 py-4 sm:px-5 lg:px-6 xl:px-8">
      {/* Compact unified top header: mode switch + quick actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg bg-surface p-0.5 shadow-xs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={sectionTab === 'notes'}
            onClick={() => setSectionTab('notes')}
            className={cn(
              'h-8 rounded-md px-3.5 text-xs font-medium transition-colors',
              sectionTab === 'notes'
                ? 'bg-surface-secondary text-foreground'
                : 'text-muted hover:text-foreground',
            )}
          >
            Notas
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sectionTab === 'graph'}
            onClick={() => setSectionTab('graph')}
            className={cn(
              'h-8 rounded-md px-3.5 text-xs font-medium transition-colors',
              sectionTab === 'graph'
                ? 'bg-surface-secondary text-foreground'
                : 'text-muted hover:text-foreground',
            )}
          >
            Grafo
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sectionTab === 'flashcards'}
            onClick={() => setSectionTab('flashcards')}
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-md px-3.5 text-xs font-medium transition-colors',
              sectionTab === 'flashcards'
                ? 'bg-surface-secondary text-foreground'
                : 'text-muted hover:text-foreground',
            )}
          >
            <span>Flashcards</span>
            {dueFlashcardsCount > 0 && (
              <span className="rounded-full bg-accent/20 px-1.5 text-[11px] font-semibold text-foreground tabular-nums">
                {dueFlashcardsCount}
              </span>
            )}
          </button>
        </div>

        {sectionTab === 'notes' && (
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              onPress={() => setReorgOpen(true)}
              className="h-8 gap-1.5 rounded-lg px-2.5 text-xs text-muted hover:text-foreground"
            >
              <span>Registro</span>
              {meta.reorgLog.filter((l) => !l.undone).length > 0 && (
                <span className="rounded-full bg-accent/20 px-1.5 text-[11px] font-semibold text-foreground tabular-nums">
                  {meta.reorgLog.filter((l) => !l.undone).length}
                </span>
              )}
            </Button>

            <Button
              size="sm"
              variant="secondary"
              onPress={() => setShowInspector((v) => !v)}
              className="hidden h-8 gap-1.5 rounded-lg px-2.5 text-xs lg:inline-flex"
            >
              <Orbit size={14} className={showInspector ? 'text-accent' : 'text-muted'} />
              <span>{showInspector ? 'Ocultar conexões' : 'Conexões'}</span>
            </Button>

            <Button
              size="sm"
              variant="secondary"
              onPress={() => setConnectionsDrawerOpen(true)}
              className="hidden h-8 gap-1.5 rounded-lg px-2.5 text-xs md:inline-flex lg:hidden"
            >
              <Orbit size={14} />
              <span>Conexões</span>
            </Button>
          </div>
        )}
      </div>

      {sectionTab === 'flashcards' ? (
        <div className="min-h-0 flex-1">
          <GravitusFlashcardsView
            notes={activeNotes}
            systems={meta.systems}
            progressByCard={flashcardsProgress}
            onReviewCard={handleReviewFlashcard}
            onOpenNote={(id) => {
              handleSelectNote(id);
              setSectionTab('notes');
            }}
            onCreateCards={(targetNoteId, newCards) => {
              if (newCards.length === 0) return;
              const block = newCards
                .map((c) => `${c.front} #card\n  ${c.back.replace(/\r?\n/g, '\n  ')}`)
                .join('\n\n');
              setNotes((prev) =>
                prev.map((n) => {
                  if (n.id !== targetNoteId) return n;
                  const sep = n.body.trim().length > 0 ? '\n\n' : '';
                  return {
                    ...n,
                    body: `${n.body}${sep}${block}`,
                    updatedAt: new Date().toISOString(),
                  };
                }),
              );
              markSaving();
              onShowToast?.(`${newCards.length} flashcard(s) adicionado(s)!`);
            }}
          />
        </div>
      ) : sectionTab === 'graph' ? (
        <div className="min-h-0 flex-1">
          <GravitusGraphView
            notes={activeNotes}
            systems={meta.systems}
            derivedByNote={evaluation.derivedByNote}
            graph={evaluation.graph}
            affinities={evaluation.affinities}
            binaries={evaluation.binaries}
            overlapZones={evaluation.overlapZones}
            activeNoteId={activeNote?.id ?? null}
            onOpenNote={(id) => {
              handleSelectNote(id);
              setSectionTab('notes');
            }}
          />
        </div>
      ) : (
        <>
          {/* Mobile tabs */}
          <div className="flex items-center justify-between gap-2 md:hidden">
            <div className="inline-flex w-full rounded-lg bg-surface p-1">
              {([
                ['nav', 'Notas'],
                ['edit', 'Editar'],
                ['preview', 'Pré-visualizar'],
                ['connections', 'Conexões'],
              ] as const).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setMobileTab(tab)}
                  className={cn(
                    'flex-1 rounded-md py-1.5 text-xs font-medium transition-colors',
                    mobileTab === tab ? 'bg-surface-secondary text-foreground' : 'text-muted',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

      {/* Main 3-column desktop (collapsible inspector) / 2-column tablet / stacked mobile grid */}
      <div
        className={cn(
          'grid min-h-0 flex-1 grid-cols-1 gap-3 md:grid-cols-[260px_1fr] md:gap-4',
          showInspector
            ? 'lg:grid-cols-[260px_minmax(0,1fr)_280px]'
            : 'lg:grid-cols-[260px_minmax(0,1fr)]',
        )}
      >
        <div className={cn('min-h-0', mobileTab !== 'nav' && 'hidden md:block')}>
          <GravitusSidebar
            notes={activeNotes}
            trashedNotes={trashedNotes}
            systems={meta.systems}
            derivedByNote={evaluation.derivedByNote}
            activeNoteId={activeNote?.id ?? null}
            activeTagFilter={activeTagFilter}
            activeOrbitFilter={activeOrbitFilter}
            onSelectNote={handleSelectNote}
            onCreateNote={(sys, title, asSun, hostSunId) =>
              handleCreateNote(sys, title, asSun, hostSunId)
            }
            onAssignHostSun={handleAssignHostSun}
            onCreateSystem={handleCreateSystem}
            onUpdateSystem={handleUpdateSystem}
            onDeleteSystem={handleDeleteSystem}
            onReorderSystems={(nextSystems) => {
              setMeta((prev) => ({ ...prev, systems: nextSystems }));
            }}
            noteSortOrders={noteSortOrders}
            onReorderNotes={handleReorderNotes}
            onRenameNote={(noteId, nextTitle) => {
              setNotes((prev) =>
                prev.map((n) =>
                  n.id === noteId
                    ? { ...n, title: nextTitle, updatedAt: new Date().toISOString() }
                    : n,
                ),
              );
              markSaving();
            }}
            onToggleSun={handleToggleSun}
            onDeleteNote={handleDeleteNote}
            onMoveNote={handleMoveAndLock}
            onRestoreNote={handleRestoreNote}
            onPermanentDeleteNotes={handleRequestPermanentDelete}
            onSetTagFilter={setActiveTagFilter}
            onSetOrbitFilter={setActiveOrbitFilter}
            onAddSeedGuide={handleAddSeedGuide}
            hasSeedGuide={hasSeedGuide}
          />
        </div>

        <div
          className={cn(
            'min-h-0 min-w-0',
            mobileTab !== 'edit' && mobileTab !== 'preview' && 'hidden md:block',
          )}
        >
          {activeNote ? (
            mobileTab === 'preview' ? (
              <div className="h-full overflow-y-auto rounded-xl bg-surface p-4 md:hidden">
                <GravitusPreview
                  body={activeNote.body}
                  sourceSystem={activeNote.system}
                  notesIndex={activeNotes}
                  onOpenNoteById={handleSelectNote}
                  onCreateGhostNote={(t, s) => handleCreateNote(s, t)}
                  onFilterByTag={(tag) => {
                    setActiveTagFilter(tag);
                    setMobileTab('nav');
                  }}
                  onToggleCheckboxLine={() => undefined}
                />
              </div>
            ) : (
              <GravitusEditor
                note={activeNote}
                allNotes={activeNotes}
                systems={meta.systems}
                saveStatus={saveStatus}
                isSun={Boolean(activeNote.isSun || evaluation.derivedByNote[activeNote.id]?.role === 'sun')}
                onToggleSun={handleToggleSun}
                goals={goals}
                linkedGoalId={meta.metaByNote[activeNote.id]?.linkedGoalId}
                linkedCycleId={meta.metaByNote[activeNote.id]?.linkedCycleId}
                onChangeLinkedGoal={(noteId, goalId) => {
                  setMeta((prev) => ({
                    ...prev,
                    metaByNote: {
                      ...prev.metaByNote,
                      [noteId]: {
                        ...(prev.metaByNote[noteId] ?? {
                          system: activeNote.system,
                          systemLocked: false,
                          tags: activeNote.tags,
                          createdAt: activeNote.createdAt,
                          lastUsedAt: activeNote.lastUsedAt,
                          accessScore: activeNote.accessScore,
                        }),
                        linkedGoalId: goalId,
                      },
                    },
                  }));
                }}
                onChangeLinkedCycle={(noteId, cycleId) => {
                  setMeta((prev) => ({
                    ...prev,
                    metaByNote: {
                      ...prev.metaByNote,
                      [noteId]: {
                        ...(prev.metaByNote[noteId] ?? {
                          system: activeNote.system,
                          systemLocked: false,
                          tags: activeNote.tags,
                          createdAt: activeNote.createdAt,
                          lastUsedAt: activeNote.lastUsedAt,
                          accessScore: activeNote.accessScore,
                        }),
                        linkedCycleId: cycleId,
                      },
                    },
                  }));
                }}
                onChangeTitle={handleUpdateTitle}
                onChangeBody={handleUpdateBody}
                onForceSave={() => setSaveStatus('saved')}
                onDeleteNote={handleDeleteNote}
                onOpenNoteById={handleSelectNote}
                onCreateGhostNote={(t, s) => handleCreateNote(s, t)}
                onFilterByTag={(tag) => setActiveTagFilter(tag)}
                onRenameLinksRequest={handleRenameLinks}
              />
            )
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 rounded-xl bg-surface p-6 text-center">
              <Orbit size={24} className="text-accent" />
              <p className="text-sm font-semibold text-foreground">
                Nenhuma nota aberta
              </p>
              <Button
                size="sm"
                variant="primary"
                onPress={() => handleCreateNote('inbox')}
                className="rounded-lg"
              >
                Criar primeira nota
              </Button>
            </div>
          )}
        </div>

        {showInspector && (
          <div className={cn('min-h-0', mobileTab !== 'connections' && 'hidden lg:block')}>
            <GravitusConnectionsPanel
              note={activeNote}
              allNotes={activeNotes}
              systems={meta.systems}
              derived={activeNote ? evaluation.derivedByNote[activeNote.id] : undefined}
              graph={evaluation.graph}
              binaries={evaluation.binaries}
              overlapZones={evaluation.overlapZones}
              onOpenNoteById={handleSelectNote}
              onCreateGhostNote={(t, s) => handleCreateNote(s, t)}
              onMoveAndLock={handleMoveAndLock}
              onUnlock={handleUnlock}
              onAssignHostSun={handleAssignHostSun}
            />
          </div>
        )}
      </div>
        </>
      )}

      {/* Tablet Drawer for Connections */}
      <Drawer isOpen={connectionsDrawerOpen} onOpenChange={setConnectionsDrawerOpen}>
        <Drawer.Backdrop>
          <Drawer.Content placement="right">
            <Drawer.Dialog className="w-[340px] max-w-[92vw] bg-overlay text-overlay-foreground">
              <Drawer.CloseTrigger />
              <Drawer.Body className="p-3">
                <GravitusConnectionsPanel
                  note={activeNote}
                  allNotes={activeNotes}
                  systems={meta.systems}
                  derived={activeNote ? evaluation.derivedByNote[activeNote.id] : undefined}
                  graph={evaluation.graph}
                  binaries={evaluation.binaries}
                  overlapZones={evaluation.overlapZones}
                  onOpenNoteById={(id) => {
                    handleSelectNote(id);
                    setConnectionsDrawerOpen(false);
                  }}
                  onCreateGhostNote={(t, s) => {
                    handleCreateNote(s, t);
                    setConnectionsDrawerOpen(false);
                  }}
                  onMoveAndLock={handleMoveAndLock}
                  onUnlock={handleUnlock}
                />
              </Drawer.Body>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>

      <ReorgLogDrawer
        open={reorgOpen}
        onOpenChange={setReorgOpen}
        entries={meta.reorgLog}
        onUndo={handleUndoReorg}
      />

      <ConfirmDialog
        isOpen={Boolean(confirmDeleteSystemId)}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteSystemId(null);
        }}
        title="Excluir sistema"
        message={(() => {
          const targetSys = meta.systems.find((s) => s.id === confirmDeleteSystemId);
          const count = activeNotes.filter((n) => n.system === confirmDeleteSystemId).length;
          const remaining = meta.systems.filter((s) => s.id !== confirmDeleteSystemId);
          const fallback = remaining.find((s) => s.id === 'inbox') ?? remaining[0];
          return `Tem certeza que deseja excluir "${targetSys?.name ?? ''}"? As ${count} nota(s) serão movidas com segurança para "${fallback?.name ?? 'Caixa de entrada'}".`;
        })()}
        confirmLabel="Excluir sistema"
        cancelLabel="Cancelar"
        variant="danger"
        onConfirm={() => {
          if (confirmDeleteSystemId) executeDeleteSystem(confirmDeleteSystemId);
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(confirmPermanentDeleteIds && confirmPermanentDeleteIds.length > 0)}
        onOpenChange={(open) => {
          if (!open) setConfirmPermanentDeleteIds(null);
        }}
        title={
          confirmPermanentDeleteIds && confirmPermanentDeleteIds.length === trashedNotes.length && trashedNotes.length > 1
            ? 'Limpar toda a lixeira'
            : confirmPermanentDeleteIds?.length === 1
              ? 'Excluir nota permanentemente'
              : `Excluir ${confirmPermanentDeleteIds?.length ?? 0} notas permanentemente`
        }
        message={(() => {
          const count = confirmPermanentDeleteIds?.length ?? 0;
          if (count === 1) {
            const target = trashedNotes.find((n) => n.id === confirmPermanentDeleteIds?.[0]);
            return `A nota "${target?.title || 'Sem título'}" será apagada definitivamente. Esta ação não pode ser desfeita.`;
          }
          return `${count} notas serão apagadas definitivamente. Esta ação não pode ser desfeita.`;
        })()}
        confirmLabel="Excluir definitivamente"
        cancelLabel="Cancelar"
        variant="danger"
        onConfirm={() => {
          if (confirmPermanentDeleteIds) {
            executePermanentDeleteNotes(confirmPermanentDeleteIds);
          }
        }}
      />
    </div>
  );
}
