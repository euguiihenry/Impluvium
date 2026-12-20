import { Button, Chip, ScrollShadow } from '@heroui/react';
import { ArrowUpRight, Lock, Orbit, Unlock } from 'lucide-react';
import type {
  DerivedNoteState,
  GravitusGraph,
  SystemPairAffinity,
} from '../../lib/gravitus/engineTypes';
import type { GravitusNote, GravitusSystem } from '../../lib/gravitus/types';

interface GravitusConnectionsPanelProps {
  note: GravitusNote | null;
  allNotes: GravitusNote[];
  systems: GravitusSystem[];
  derived?: DerivedNoteState;
  graph: GravitusGraph;
  binaries: SystemPairAffinity[];
  overlapZones: SystemPairAffinity[];
  onOpenNoteById: (id: string) => void;
  onCreateGhostNote: (title: string, sourceSystem: string) => void;
  onMoveAndLock: (noteId: string, targetSystemId: string) => void;
  onUnlock: (noteId: string) => void;
  onToggleSun?: (noteId: string) => void;
  onAssignHostSun?: (noteId: string, sunId: string) => void;
}

export function GravitusConnectionsPanel({
  note,
  allNotes,
  systems,
  derived,
  graph,
  binaries,
  overlapZones,
  onOpenNoteById,
  onCreateGhostNote,
  onMoveAndLock,
  onUnlock,
  onToggleSun,
  onAssignHostSun,
}: GravitusConnectionsPanelProps) {
  if (!note || !derived) {
    return (
      <aside className="flex h-full flex-col rounded-xl bg-surface p-4">
        <p className="text-sm font-semibold text-foreground">Órbita e conexões</p>
        <p className="mt-2 text-xs text-muted">
          Selecione uma nota para ver sua gravidade, órbita e conexões derivadas.
        </p>
      </aside>
    );
  }

  const sysName = (id: string) => systems.find((s) => s.id === id)?.name ?? id;
  const noteTitle = (id: string) => allNotes.find((n) => n.id === id)?.title ?? id;
  const graphEntry = graph.byId[note.id];

  const activeBinaries = binaries.filter(
    (b) => b.a === note.system || b.b === note.system,
  );
  const activeOverlaps = overlapZones.filter(
    (z) => z.a === note.system || z.b === note.system,
  );

  const daysSinceUse = Math.max(
    0,
    Math.floor((Date.now() - note.lastUsedAt) / (24 * 60 * 60 * 1000)),
  );
  const crossBacklinksCount = Object.values(derived.neighborWeights).reduce((a, b) => a + b, 0);

  return (
    <aside
      aria-label="Órbita e conexões"
      className="flex h-full flex-col gap-3 rounded-xl bg-surface p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Orbit size={16} className="text-accent shrink-0" />
          <h3 className="text-sm font-semibold text-foreground">Órbita e conexões</h3>
        </div>
        <Chip size="sm" variant="soft" className="h-5 rounded-full text-xs tabular-nums">
          Peso {derived.weight}
        </Chip>
      </div>

      <ScrollShadow className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
        {/* Read-only derived status */}
        <div className="space-y-2.5 rounded-xl bg-surface-secondary p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted">Sistema</span>
            <span className="font-semibold text-foreground">{sysName(note.system)}</span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted">Órbita</span>
            <span className="font-semibold text-foreground">
              {derived.orbit === 0 ? 'Sol (0)' : `Órbita ${derived.orbit}`}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted">Classificação</span>
            <span className="capitalize text-foreground">{derived.type}</span>
          </div>
          <div className="space-y-1 pt-0.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted">Relevância no sistema</span>
              <span className="font-semibold text-foreground tabular-nums">{derived.weight}%</span>
            </div>
            <div
              className="h-1.5 w-full overflow-hidden rounded-full bg-surface-tertiary"
              aria-hidden="true"
            >
              <div
                style={{ '--w': `${Math.max(4, Math.min(100, derived.weight))}%` } as React.CSSProperties}
                className="h-full w-(--w) rounded-full bg-accent transition-all"
              />
            </div>
          </div>
          {onToggleSun && (
            <Button
              size="sm"
              variant={note.isSun ? 'primary' : 'secondary'}
              onPress={() => onToggleSun(note.id)}
              className="mt-1 h-8 w-full rounded-lg text-xs"
            >
              {note.isSun ? 'Remover de Sol (tema central)' : 'Definir como Sol (tema central)'}
            </Button>
          )}
          {onAssignHostSun && !note.isSun && derived.orbit > 0 && (() => {
            const sysSuns = allNotes.filter(
              (n) => n.system === note.system && n.id !== note.id && Boolean(n.isSun),
            );
            if (sysSuns.length < 1) return null;
            return (
              <div className="space-y-1 pt-1">
                <label className="block text-xs text-muted">Sol desta nota</label>
                <select
                  aria-label="Escolher Sol desta nota"
                  value={note.hostSunId ?? ''}
                  onChange={(e) => onAssignHostSun(note.id, e.target.value)}
                  className="h-8 w-full rounded-lg border border-field-border bg-field px-2 text-xs text-foreground"
                >
                  <option value="">Automático</option>
                  {sysSuns.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </div>
            );
          })()}
        </div>

        {/* Inter-system badges */}
        {(activeBinaries.length > 0 || activeOverlaps.length > 0) && (
          <div className="flex flex-wrap gap-1.5">
            {activeBinaries.map((b) => {
              const other = b.a === note.system ? b.b : b.a;
              return (
                <Chip
                  key={`bin-${other}`}
                  size="sm"
                  variant="soft"
                  className="h-5 rounded-full bg-accent/15 text-xs text-foreground"
                >
                  Binário com {sysName(other)}
                </Chip>
              );
            })}
            {activeOverlaps.map((z) => {
              const other = z.a === note.system ? z.b : z.a;
              return (
                <Chip
                  key={`ov-${other}`}
                  size="sm"
                  variant="soft"
                  className="h-5 rounded-full bg-surface-secondary text-xs text-foreground"
                >
                  Sobreposição com {sysName(other)}
                </Chip>
              );
            })}
          </div>
        )}

        {/* Why this orbit? */}
        <div className="space-y-1">
          <p className="text-xs font-semibold text-foreground">Por que esta órbita?</p>
          <p className="text-xs leading-relaxed text-muted">
            {graphEntry?.backlinks.length ?? 0} link(s) recebidos ({crossBacklinksCount} de outros sistemas),{' '}
            acesso {Math.round(derived.components.accessNorm * 100)}% do topo local e último uso{' '}
            {daysSinceUse === 0 ? 'hoje' : `há ${daysSinceUse} dia(s)`}.
          </p>
        </div>

        {/* Backlinks */}
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-foreground">
            Backlinks ({graphEntry?.backlinks.length ?? 0})
          </p>
          {(graphEntry?.backlinks.length ?? 0) === 0 ? (
            <p className="text-xs text-muted">Nenhuma nota aponta para esta.</p>
          ) : (
            <ul className="divide-y divide-separator">
              {graphEntry!.backlinks.map((id) => (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => onOpenNoteById(id)}
                    className="flex min-h-[34px] w-full items-center justify-between gap-2 py-1 text-left text-xs text-foreground hover:text-accent"
                  >
                    <span className="truncate">{noteTitle(id)}</span>
                    <ArrowUpRight size={13} className="shrink-0 text-muted" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Outgoing links */}
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-foreground">
            Links de saída ({graphEntry?.outLinks.length ?? 0})
          </p>
          {(graphEntry?.outLinks.length ?? 0) === 0 ? (
            <p className="text-xs text-muted">Nenhum link resolvido.</p>
          ) : (
            <ul className="divide-y divide-separator">
              {graphEntry!.outLinks.map((id) => (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => onOpenNoteById(id)}
                    className="flex min-h-[34px] w-full items-center justify-between gap-2 py-1 text-left text-xs text-foreground hover:text-accent"
                  >
                    <span className="truncate">{noteTitle(id)}</span>
                    <ArrowUpRight size={13} className="shrink-0 text-muted" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Ghost links */}
        {(graphEntry?.ghostTargets.length ?? 0) > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-foreground">
              Fantasmas ({graphEntry!.ghostTargets.length})
            </p>
            <ul className="space-y-1">
              {Array.from(new Set(graphEntry!.ghostTargets)).map((target) => (
                <li key={target}>
                  <button
                    type="button"
                    onClick={() => onCreateGhostNote(target, note.system)}
                    className="w-full rounded-lg bg-surface-secondary px-2.5 py-1.5 text-left text-xs text-muted hover:text-foreground"
                  >
                    Criar &ldquo;{target}&rdquo;
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Connections to other systems */}
        {Object.keys(derived.neighborWeights).length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-foreground">Outros sistemas</p>
            <ul className="divide-y divide-separator">
              {Object.entries(derived.neighborWeights).map(([sysId, count]) => (
                <li key={sysId} className="flex items-center justify-between py-1 text-xs">
                  <span className="text-foreground">{sysName(sysId)}</span>
                  <span className="text-muted tabular-nums">{count} link(s)</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* ONLY manual gesture: Corrigir classificação */}
        <div className="space-y-2 border-t border-separator pt-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">
              Corrigir classificação
            </span>
            {note.systemLocked && (
              <span className="inline-flex items-center gap-1 text-xs text-muted">
                <Lock size={12} /> Travada
              </span>
            )}
          </div>
          <select
            aria-label="Mover nota para outro sistema"
            value={note.system}
            onChange={(e) => {
              const target = e.target.value;
              if (target && target !== note.system) {
                onMoveAndLock(note.id, target);
              }
            }}
            className="h-9 w-full rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
          >
            {systems.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {note.systemLocked && (
            <Button
              size="sm"
              variant="ghost"
              onPress={() => onUnlock(note.id)}
              className="h-8 gap-1.5 rounded-lg px-2 text-xs text-muted"
            >
              <Unlock size={13} />
              <span>Destravar</span>
            </Button>
          )}
        </div>
      </ScrollShadow>
    </aside>
  );
}
