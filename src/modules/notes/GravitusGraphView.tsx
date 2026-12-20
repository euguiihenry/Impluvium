import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Chip, ScrollShadow } from '@heroui/react';
import { List, Minus, Orbit, Pause, Play, Plus, RotateCcw, Search, X } from 'lucide-react';
import type {
  DerivedNoteState,
  DerivedOrbit,
  GravitusGraph,
  SystemPairAffinity,
} from '../../lib/gravitus/engineTypes';
import {
  computeGalaxyLayout,
  computeSystemNodePositions,
  type GalaxyLayoutCache,
} from '../../lib/gravitus/graphLayout';
import { extractCleanSnippet, normalizeGravitusText } from '../../lib/gravitus/parser';
import type { GravitusNote, GravitusSystem } from '../../lib/gravitus/types';
import { cn } from '../../lib/utils';

interface GravitusGraphViewProps {
  notes: GravitusNote[];
  systems: GravitusSystem[];
  derivedByNote: Record<string, DerivedNoteState>;
  graph: GravitusGraph;
  affinities: SystemPairAffinity[];
  binaries: SystemPairAffinity[];
  overlapZones: SystemPairAffinity[];
  activeNoteId: string | null;
  onOpenNote: (id: string) => void;
}

const GALAXY_CACHE_KEY = 'impluvium-gravitus-galaxy-cache-v1';

function readCssToken(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return val || fallback;
}

export function GravitusGraphView({
  notes,
  systems,
  derivedByNote,
  graph,
  affinities,
  binaries,
  overlapZones,
  activeNoteId,
  onOpenNote,
}: GravitusGraphViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [viewMode, setViewMode] = useState<'canvas' | 'list'>('canvas');
  const [searchQuery, setSearchQuery] = useState('');
  const [showArchive, setShowArchive] = useState(true);
  const [showGhosts, setShowGhosts] = useState(true);
  const [animateOrbits, setAnimateOrbits] = useState(true);
  const [visibleOrbits, setVisibleOrbits] = useState<Record<DerivedOrbit, boolean>>({
    0: true,
    1: true,
    2: true,
    3: true,
  });

  const [camera, setCamera] = useState<{ x: number; y: number; zoom: number }>({
    x: 0,
    y: 0,
    zoom: 0.9,
  });
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(activeNoteId);
  const [overlapTooltip, setOverlapTooltip] = useState<string | null>(null);

  const dragRef = useRef<{ active: boolean; pointerId: number | null; startX: number; startY: number; camX: number; camY: number }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    camX: 0,
    camY: 0,
  });
  const livePositionsRef = useRef<Record<string, { x: number; y: number; radius: number }>>({});
  const lastFocusedNoteIdRef = useRef<string | null>(null);
  const animElapsedMsRef = useRef(0);
  const lastFrameMsRef = useRef<number | null>(null);
  const pinchDistRef = useRef<number | null>(null);
  const cacheRef = useRef<GalaxyLayoutCache | null>(null);
  if (!cacheRef.current) {
    try {
      const raw = localStorage.getItem(GALAXY_CACHE_KEY);
      if (raw) cacheRef.current = JSON.parse(raw) as GalaxyLayoutCache;
    } catch {
      cacheRef.current = null;
    }
  }

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const galaxy = useMemo(() => {
    const res = computeGalaxyLayout({
      systems,
      affinities,
      cache: cacheRef.current,
    });
    cacheRef.current = res.cache;
    try {
      localStorage.setItem(GALAXY_CACHE_KEY, JSON.stringify(res.cache));
    } catch {
      // ignore
    }
    return res;
  }, [systems, affinities]);

  const hostSunByNote = useMemo(() => {
    const map: Record<string, string | undefined> = {};
    for (const n of notes) {
      if (n.hostSunId) map[n.id] = n.hostSunId;
    }
    return map;
  }, [notes]);

  const nodePositions = useMemo(
    () =>
      computeSystemNodePositions({
        derivedByNote,
        systemPositions: galaxy.positions,
        systems,
        graph,
        hostSunByNote,
      }),
    [derivedByNote, galaxy.positions, systems, graph, hostSunByNote],
  );

  const noteById = useMemo(() => new Map(notes.map((n) => [n.id, n])), [notes]);
  const sysById = useMemo(() => new Map(systems.map((s) => [s.id, s])), [systems]);

  const filteredNotes = useMemo(
    () =>
      notes.filter((n) => {
        const d = derivedByNote[n.id];
        if (!d) return false;
        if (!visibleOrbits[d.orbit]) return false;
        if (!showArchive && d.type === 'archive') return false;
        return true;
      }),
    [notes, derivedByNote, visibleOrbits, showArchive],
  );

  // Auto-focus on active note system ONLY when activeNoteId actually changes
  useEffect(() => {
    if (!activeNoteId || activeNoteId === lastFocusedNoteIdRef.current) return;
    const n = noteById.get(activeNoteId);
    if (!n) return;
    const pos = galaxy.positions[n.system];
    if (pos) {
      lastFocusedNoteIdRef.current = activeNoteId;
      setCamera((c) => ({ ...c, x: pos.x, y: pos.y }));
    }
  }, [activeNoteId, noteById, galaxy.positions]);

  const handleSearchFocus = () => {
    const q = normalizeGravitusText(searchQuery);
    if (!q) return;
    const match = notes.find((n) => normalizeGravitusText(n.title).includes(q));
    if (!match) return;
    const pos = nodePositions[match.id];
    if (!pos) return;
    setSelectedId(match.id);
    setCamera({ x: pos.x, y: pos.y, zoom: Math.max(camera.zoom, 1.35) });
  };

  // Canvas 2D render loop (viewport culling + semantic LOD + layered drawing)
  useEffect(() => {
    if (viewMode !== 'canvas') return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let rafId = 0;
    lastFrameMsRef.current = null;

    const draw = (timeMs: number) => {
      if (animateOrbits && !prefersReducedMotion) {
        if (lastFrameMsRef.current !== null) {
          animElapsedMsRef.current += Math.min(100, timeMs - lastFrameMsRef.current);
        }
        lastFrameMsRef.current = timeMs;
      } else {
        lastFrameMsRef.current = null;
      }

      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);

      const bgColor = readCssToken('--background', '#f6f3ed');
      const fgColor = readCssToken('--foreground', '#231f1a');
      const mutedColor = readCssToken('--muted', '#6e665c');
      const accentColor = readCssToken('--accent', '#e4ad1c');
      const sepColor = readCssToken('--separator', '#e8e2d7');
      const systemColors = Array.from({ length: 8 }, (_, idx) =>
        readCssToken(`--system-${idx + 1}`, accentColor),
      );

      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, rect.width, rect.height);

      const cx = rect.width / 2;
      const cy = rect.height / 2;
      ctx.translate(cx, cy);
      ctx.scale(camera.zoom, camera.zoom);
      ctx.translate(-camera.x, -camera.y);

      const halfW = cx / camera.zoom + 80;
      const halfH = cy / camera.zoom + 80;
      const inView = (x: number, y: number, pad = 0) =>
        x >= camera.x - halfW - pad &&
        x <= camera.x + halfW + pad &&
        y >= camera.y - halfH - pad &&
        y <= camera.y + halfH + pad;

      const animPhase =
        animateOrbits && !prefersReducedMotion ? animElapsedMsRef.current * 0.00018 : 0;

      // Single source of truth for live node positions (shared by tethers, edges, nodes, ghosts, hitTest)
      const livePosById: Record<string, { x: number; y: number; radius: number }> = {};
      for (const [id, p] of Object.entries(nodePositions)) {
        const sys = sysById.get(p.system);
        const orbitType = sys?.orbitType ?? 'S';
        const shouldOrbit =
          animPhase > 0 &&
          ((p.orbit > 0 && p.orbitRadius > 0) ||
            (p.orbit === 0 && orbitType === 'P' && p.orbitRadius > 0));
        if (shouldOrbit) {
          const angle = p.angle + animPhase / (p.orbit === 0 ? 0.8 : Math.max(1, p.orbit));
          livePosById[id] = {
            x: p.centerX + Math.cos(angle) * p.orbitRadius,
            y: p.centerY + Math.sin(angle) * p.orbitRadius,
            radius: p.radius,
          };
        } else {
          livePosById[id] = { x: p.x, y: p.y, radius: p.radius };
        }
      }
      livePositionsRef.current = livePosById;

      // Layer 1: Overlap zones
      for (const zone of overlapZones) {
        const pa = galaxy.positions[zone.a];
        const pb = galaxy.positions[zone.b];
        if (!pa || !pb) continue;
        const mx = (pa.x + pb.x) / 2;
        const my = (pa.y + pb.y) / 2;
        if (!inView(mx, my, 120)) continue;
        ctx.save();
        ctx.beginPath();
        ctx.arc(mx, my, 86, 0, Math.PI * 2);
        ctx.fillStyle = sepColor;
        ctx.globalAlpha = 0.25;
        ctx.fill();
        ctx.restore();
      }

      // Layer 2: Orbit rings (respects Tipo S mini-systems & Tipo P circumbinary barycenter)
      if (camera.zoom > 0.35) {
        ctx.save();
        ctx.strokeStyle = sepColor;
        ctx.lineWidth = 1 / camera.zoom;
        const drawnRings = new Set<string>();
        for (const p of Object.values(nodePositions)) {
          if (p.orbitRadius <= 0) continue;
          if (p.orbit > 0 && !visibleOrbits[p.orbit]) continue;
          const rKey = `${Math.round(p.centerX)}:${Math.round(p.centerY)}:${p.orbitRadius}`;
          if (drawnRings.has(rKey)) continue;
          drawnRings.add(rKey);
          if (!inView(p.centerX, p.centerY, p.orbitRadius)) continue;
          ctx.beginPath();
          if (p.orbit === 0) ctx.setLineDash([4 / camera.zoom, 4 / camera.zoom]);
          else ctx.setLineDash([]);
          ctx.arc(p.centerX, p.centerY, p.orbitRadius, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Layer 3: Binary system links
      for (const bin of binaries) {
        const pa = galaxy.positions[bin.a];
        const pb = galaxy.positions[bin.b];
        if (!pa || !pb) continue;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.strokeStyle = accentColor;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = Math.max(2, 3 / camera.zoom);
        ctx.stroke();
        ctx.restore();
      }

      // Layer 3b: Subtle host-Sun tether lines (explicit parent Sun association)
      for (const [id, p] of Object.entries(nodePositions)) {
        if (!p.hostSunId || p.orbit === 0) continue;
        const sunPos = livePosById[p.hostSunId];
        const nodePos = livePosById[id];
        if (!sunPos || !nodePos) continue;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(sunPos.x, sunPos.y);
        ctx.lineTo(nodePos.x, nodePos.y);
        ctx.strokeStyle = sepColor;
        ctx.globalAlpha = 0.5;
        ctx.lineWidth = 1 / camera.zoom;
        ctx.stroke();
        ctx.restore();
      }

      const focusId = hoveredId ?? selectedId;
      const focusNeighbors = new Set<string>();
      if (focusId && graph.byId[focusId]) {
        for (const id of graph.byId[focusId].outLinks) focusNeighbors.add(id);
        for (const id of graph.byId[focusId].backlinks) focusNeighbors.add(id);
      }

      // Layer 4: Edges (internal straight lines, cross-system curved arcs)
      for (const n of filteredNotes) {
        const base1 = nodePositions[n.id];
        const p1 = livePosById[n.id];
        const entry = graph.byId[n.id];
        if (!base1 || !p1 || !entry) continue;

        for (const targetId of entry.outLinks) {
          const base2 = nodePositions[targetId];
          const p2 = livePosById[targetId];
          if (!base2 || !p2) continue;
          const isHighlighted = focusId && (n.id === focusId || targetId === focusId);
          if (focusId && !isHighlighted && camera.zoom > 0.6) continue;

          ctx.save();
          ctx.beginPath();
          const isCross = base1.system !== base2.system;
          if (isCross) {
            const mx = (p1.x + p2.x) / 2;
            const my = (p1.y + p2.y) / 2 - 42;
            ctx.moveTo(p1.x, p1.y);
            ctx.quadraticCurveTo(mx, my, p2.x, p2.y);
            ctx.strokeStyle = isHighlighted ? accentColor : mutedColor;
            ctx.globalAlpha = isHighlighted ? 0.85 : 0.25;
            ctx.lineWidth = (isHighlighted ? 2 : 1.1) / camera.zoom;
          } else {
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.strokeStyle = isHighlighted ? accentColor : sepColor;
            ctx.globalAlpha = isHighlighted ? 0.9 : 0.55;
            ctx.lineWidth = (isHighlighted ? 1.8 : 0.9) / camera.zoom;
          }
          ctx.stroke();
          ctx.restore();
        }
      }

      // Layer 5: Nodes (uses live positions synced with tethers & edges)
      const isGalaxyZoom = camera.zoom < 0.45;
      for (const n of filteredNotes) {
        const basePos = nodePositions[n.id];
        const live = livePosById[n.id];
        if (!basePos || !live) continue;
        const sys = sysById.get(n.system);

        if (isGalaxyZoom && basePos.orbit > 0) continue;

        const { x, y } = live;
        if (!inView(x, y, basePos.radius + 20)) continue;

        const isSelected = n.id === selectedId;
        const isHovered = n.id === hoveredId;
        const isNeighbor = focusNeighbors.has(n.id);
        const dim = Boolean(focusId && !isSelected && !isHovered && !isNeighbor);
        const sysColor = sys ? systemColors[sys.colorIndex % 8] : mutedColor;

        ctx.save();
        ctx.globalAlpha = dim ? 0.25 : 1;
        ctx.beginPath();
        ctx.arc(x, y, basePos.radius, 0, Math.PI * 2);
        ctx.fillStyle = basePos.orbit === 0 ? accentColor : sysColor;
        ctx.fill();

        if (isSelected || isHovered) {
          ctx.lineWidth = 2.5 / camera.zoom;
          ctx.strokeStyle = fgColor;
          ctx.stroke();
        }

        // Semantic LOD labels with clean halo and Sun label ABOVE node to avoid planet collisions
        if (basePos.orbit === 0 || camera.zoom >= 0.85 || isSelected || isHovered) {
          const isSunNode = basePos.orbit === 0;
          const labelText =
            isGalaxyZoom && isSunNode
              ? sys?.name || n.title
              : n.title.slice(0, 26);
          const fontSize = Math.max(10, (isSunNode ? 13 : 11.5) / camera.zoom);
          const labelY = isSunNode
            ? y - basePos.radius - 10 / camera.zoom
            : y + basePos.radius + 14 / camera.zoom;

          ctx.font = `${isSunNode ? '600' : '400'} ${fontSize}px "Geist Variable", sans-serif`;
          ctx.textAlign = 'center';
          ctx.lineJoin = 'round';
          ctx.lineWidth = 4 / camera.zoom;
          ctx.strokeStyle = bgColor;
          ctx.strokeText(labelText, x, labelY);
          ctx.fillStyle = fgColor;
          ctx.fillText(labelText, x, labelY);

          if (!isGalaxyZoom && isSunNode && sys?.name) {
            const subFontSize = Math.max(9, 10 / camera.zoom);
            const subY = labelY - fontSize - 3 / camera.zoom;
            ctx.font = `500 ${subFontSize}px "Geist Variable", sans-serif`;
            ctx.lineWidth = 3 / camera.zoom;
            ctx.strokeStyle = bgColor;
            ctx.strokeText(sys.name, x, subY);
            ctx.fillStyle = mutedColor;
            ctx.fillText(sys.name, x, subY);
          }
        }
        ctx.restore();
      }

      // Layer 6: Ghost nodes (hollow circles)
      if (showGhosts && camera.zoom >= 0.65) {
        const drawn = new Set<string>();
        for (const n of filteredNotes) {
          const entry = graph.byId[n.id];
          const p = livePosById[n.id] ?? nodePositions[n.id];
          if (!entry || !p || !inView(p.x, p.y, 40)) continue;
          entry.ghostTargets.slice(0, 2).forEach((gt, idx) => {
            const gKey = `${n.id}:${gt}`;
            if (drawn.has(gKey)) return;
            drawn.add(gKey);
            const gx = p.x + Math.cos(idx * 1.4 + 0.5) * 24;
            const gy = p.y + Math.sin(idx * 1.4 + 0.5) * 24;
            ctx.save();
            ctx.beginPath();
            ctx.setLineDash([2, 2]);
            ctx.arc(gx, gy, 4, 0, Math.PI * 2);
            ctx.strokeStyle = mutedColor;
            ctx.lineWidth = 1 / camera.zoom;
            ctx.stroke();
            ctx.restore();
          });
        }
      }

      ctx.restore();

      if (animateOrbits && !prefersReducedMotion) {
        rafId = requestAnimationFrame(draw);
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [
    viewMode,
    camera,
    systems,
    filteredNotes,
    galaxy.positions,
    nodePositions,
    graph,
    binaries,
    overlapZones,
    hoveredId,
    selectedId,
    visibleOrbits,
    showGhosts,
    animateOrbits,
    prefersReducedMotion,
    sysById,
  ]);

  const screenToWorld = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - rect.width / 2) / camera.zoom + camera.x,
      y: (clientY - rect.top - rect.height / 2) / camera.zoom + camera.y,
    };
  };

  const hitTest = (wx: number, wy: number): string | null => {
    for (let i = filteredNotes.length - 1; i >= 0; i--) {
      const n = filteredNotes[i];
      const p = livePositionsRef.current[n.id] ?? nodePositions[n.id];
      if (!p) continue;
      if (Math.hypot(wx - p.x, wy - p.y) <= p.radius + 6 / camera.zoom) {
        return n.id;
      }
    }
    return null;
  };

  const selectedNote = selectedId ? noteById.get(selectedId) ?? null : null;

  return (
    <div className="flex h-full min-h-[420px] flex-col gap-3 rounded-xl bg-surface p-3 md:p-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-separator pb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-surface-secondary p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('canvas')}
              className={cn(
                'inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-medium',
                viewMode === 'canvas' ? 'bg-surface text-foreground shadow-xs' : 'text-muted',
              )}
            >
              <Orbit size={13} /> Grafo
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={cn(
                'inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-medium',
                viewMode === 'list' ? 'bg-surface text-foreground shadow-xs' : 'text-muted',
              )}
            >
              <List size={13} /> Lista
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSearchFocus();
            }}
            className="relative flex w-44 items-center sm:w-52"
          >
            <Search size={13} className="pointer-events-none absolute left-2.5 text-muted" />
            <input
              type="search"
              aria-label="Centralizar nota no grafo"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Localizar nó…"
              className="h-8 w-full rounded-lg border border-field-border bg-field pl-8 pr-6 text-xs text-foreground placeholder:text-muted focus:outline-none focus:ring-1 focus:ring-accent"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Limpar busca"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 text-muted hover:text-foreground"
              >
                <X size={12} />
              </button>
            )}
          </form>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
          {([0, 1, 2, 3] as DerivedOrbit[]).map((orb) => (
            <button
              key={orb}
              type="button"
              onClick={() => setVisibleOrbits((prev) => ({ ...prev, [orb]: !prev[orb] }))}
              className={cn(
                'min-h-[34px] shrink-0 rounded-full px-2.5 text-xs font-medium sm:min-h-0 sm:h-6 sm:px-2',
                visibleOrbits[orb] ? 'bg-surface-secondary text-foreground' : 'text-muted opacity-50',
              )}
            >
              {orb === 0 ? 'Sol' : `Órb. ${orb}`}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowArchive((v) => !v)}
            className={cn(
              'min-h-[34px] shrink-0 rounded-full px-2.5 text-xs font-medium sm:min-h-0 sm:h-6 sm:px-2',
              showArchive ? 'bg-surface-secondary text-foreground' : 'text-muted opacity-50',
            )}
          >
            Arquivo
          </button>
          <button
            type="button"
            onClick={() => setShowGhosts((v) => !v)}
            className={cn(
              'min-h-[34px] shrink-0 rounded-full px-2.5 text-xs font-medium sm:min-h-0 sm:h-6 sm:px-2',
              showGhosts ? 'bg-surface-secondary text-foreground' : 'text-muted opacity-50',
            )}
          >
            Fantasmas
          </button>
          {!prefersReducedMotion && (
            <Button
              size="sm"
              variant={animateOrbits ? 'secondary' : 'ghost'}
              onPress={() => setAnimateOrbits((v) => !v)}
              className={cn(
                'min-h-[34px] shrink-0 gap-1 rounded-lg px-2.5 text-xs sm:min-h-0 sm:h-7 sm:px-2',
                animateOrbits && 'text-accent',
              )}
              aria-pressed={animateOrbits}
            >
              {animateOrbits ? <Pause size={13} /> : <Play size={13} />}
              <span>{animateOrbits ? 'Pausar' : 'Animar'}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Main view */}
      {viewMode === 'list' ? (
        <ScrollShadow className="min-h-0 flex-1 overflow-y-auto pr-1">
          <div className="space-y-4" role="region" aria-label="Lista equivalente do grafo">
            {systems.map((sys) => {
              const sysNotes = filteredNotes.filter((n) => n.system === sys.id);
              return (
                <div key={sys.id} className="space-y-1">
                  <h4 className="text-xs font-semibold text-foreground">
                    {sys.name} ({sysNotes.length})
                  </h4>
                  <ul className="divide-y divide-separator">
                    {sysNotes.map((n) => {
                      const d = derivedByNote[n.id];
                      return (
                        <li key={n.id}>
                          <button
                            type="button"
                            onClick={() => onOpenNote(n.id)}
                            className="flex min-h-[38px] w-full items-center justify-between gap-2 py-1.5 text-left text-xs hover:text-accent"
                          >
                            <span className="truncate font-medium text-foreground">
                              {n.title}
                            </span>
                            <span className="shrink-0 text-muted tabular-nums">
                              {d?.orbit === 0 ? 'Sol' : `Órbita ${d?.orbit}`} · Peso {d?.weight ?? 0}
                              {d && d.bridges.length > 0 ? ` · ${d.bridges.length} ponte(s)` : ''}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        </ScrollShadow>
      ) : (
        <div
          ref={containerRef}
          className="relative min-h-[360px] flex-1 overflow-hidden rounded-xl bg-background"
          tabIndex={0}
          aria-label="Mapa gravitacional de notas. Use setas para mover e +/- para zoom."
          onKeyDown={(e) => {
            if (e.key === '+' || e.key === '=') setCamera((c) => ({ ...c, zoom: Math.min(2.5, c.zoom * 1.15) }));
            else if (e.key === '-') setCamera((c) => ({ ...c, zoom: Math.max(0.25, c.zoom / 1.15) }));
            else if (e.key === '0') setCamera({ x: 0, y: 0, zoom: 0.9 });
            else if (e.key === 'ArrowLeft') setCamera((c) => ({ ...c, x: c.x - 40 / c.zoom }));
            else if (e.key === 'ArrowRight') setCamera((c) => ({ ...c, x: c.x + 40 / c.zoom }));
            else if (e.key === 'ArrowUp') setCamera((c) => ({ ...c, y: c.y - 40 / c.zoom }));
            else if (e.key === 'ArrowDown') setCamera((c) => ({ ...c, y: c.y + 40 / c.zoom }));
          }}
        >
          <canvas
            ref={canvasRef}
            className="block h-full w-full cursor-grab active:cursor-grabbing touch-none"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              dragRef.current = {
                active: true,
                pointerId: e.pointerId,
                startX: e.clientX,
                startY: e.clientY,
                camX: camera.x,
                camY: camera.y,
              };
            }}
            onPointerMove={(e) => {
              const world = screenToWorld(e.clientX, e.clientY);
              if (dragRef.current.active && dragRef.current.pointerId === e.pointerId) {
                const dx = (e.clientX - dragRef.current.startX) / camera.zoom;
                const dy = (e.clientY - dragRef.current.startY) / camera.zoom;
                setCamera((c) => ({
                  ...c,
                  x: dragRef.current.camX - dx,
                  y: dragRef.current.camY - dy,
                }));
                return;
              }
              setHoveredId(hitTest(world.x, world.y));

              // Overlap zone tooltip check
              const zone = overlapZones.find((z) => {
                const pa = galaxy.positions[z.a];
                const pb = galaxy.positions[z.b];
                if (!pa || !pb) return false;
                return Math.hypot(world.x - (pa.x + pb.x) / 2, world.y - (pa.y + pb.y) / 2) <= 86;
              });
              if (zone) {
                const count = new Set([...zone.edgeNoteIdsA, ...zone.edgeNoteIdsB]).size;
                setOverlapTooltip(
                  `${count} nota(s) de ${sysById.get(zone.a)?.name ?? zone.a} e ${sysById.get(zone.b)?.name ?? zone.b} se tocam aqui`,
                );
              } else {
                setOverlapTooltip(null);
              }
            }}
            onPointerUp={(e) => {
              if (dragRef.current.pointerId === e.pointerId) {
                try {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                } catch {
                  // ignore if not captured
                }
              }
              const moved =
                Math.hypot(e.clientX - dragRef.current.startX, e.clientY - dragRef.current.startY);
              dragRef.current.active = false;
              dragRef.current.pointerId = null;
              if (moved < 6) {
                const world = screenToWorld(e.clientX, e.clientY);
                const hit = hitTest(world.x, world.y);
                setSelectedId(hit ?? null);
              }
            }}
            onPointerCancel={(e) => {
              if (dragRef.current.pointerId === e.pointerId) {
                try {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
              }
              dragRef.current.active = false;
              dragRef.current.pointerId = null;
            }}
            onLostPointerCapture={() => {
              dragRef.current.active = false;
              dragRef.current.pointerId = null;
            }}
            onWheel={(e) => {
              e.preventDefault();
              const factor = e.deltaY < 0 ? 1.12 : 0.9;
              setCamera((c) => ({ ...c, zoom: Math.max(0.25, Math.min(2.5, c.zoom * factor)) }));
            }}
            onTouchMove={(e) => {
              if (e.touches.length === 2) {
                const d = Math.hypot(
                  e.touches[0].clientX - e.touches[1].clientX,
                  e.touches[0].clientY - e.touches[1].clientY,
                );
                if (pinchDistRef.current !== null) {
                  const ratio = d / pinchDistRef.current;
                  setCamera((c) => ({
                    ...c,
                    zoom: Math.max(0.25, Math.min(2.5, c.zoom * ratio)),
                  }));
                }
                pinchDistRef.current = d;
              }
            }}
            onTouchEnd={() => {
              pinchDistRef.current = null;
            }}
          />

          {/* Zoom controls */}
          <div className="absolute right-3 bottom-3 flex items-center gap-1 rounded-xl bg-surface/95 p-1 shadow-md backdrop-blur-sm">
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label="Aumentar zoom"
              onPress={() => setCamera((c) => ({ ...c, zoom: Math.min(2.5, c.zoom * 1.2) }))}
              className="min-h-[40px] min-w-[40px] rounded-lg sm:min-h-0 sm:min-w-0 sm:h-7 sm:w-7"
            >
              <Plus size={15} />
            </Button>
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label="Diminuir zoom"
              onPress={() => setCamera((c) => ({ ...c, zoom: Math.max(0.25, c.zoom / 1.2) }))}
              className="min-h-[40px] min-w-[40px] rounded-lg sm:min-h-0 sm:min-w-0 sm:h-7 sm:w-7"
            >
              <Minus size={15} />
            </Button>
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label="Resetar visualização"
              onPress={() => setCamera({ x: 0, y: 0, zoom: 0.9 })}
              className="min-h-[40px] min-w-[40px] rounded-lg sm:min-h-0 sm:min-w-0 sm:h-7 sm:w-7"
            >
              <RotateCcw size={15} />
            </Button>
          </div>

          {overlapTooltip && (
            <div className="pointer-events-none absolute left-3 top-3 rounded-lg bg-overlay px-2.5 py-1.5 text-xs text-foreground shadow-sm">
              {overlapTooltip}
            </div>
          )}

          {/* Selected note card / bottom sheet */}
          {selectedNote && (
            <div className="absolute inset-x-3 bottom-14 sm:inset-x-auto sm:left-3 sm:bottom-3 sm:w-72 rounded-xl bg-overlay p-3 shadow-lg">
              <div className="flex items-start justify-between gap-2">
                <p className="truncate text-sm font-semibold text-foreground">
                  {selectedNote.title}
                </p>
                <Chip size="sm" variant="soft" className="h-5 shrink-0 rounded-full text-xs">
                  {derivedByNote[selectedNote.id]?.orbit === 0
                    ? 'Sol'
                    : `Órb. ${derivedByNote[selectedNote.id]?.orbit}`}
                </Chip>
              </div>
              <p className="mt-1 line-clamp-2 text-xs text-muted">
                {extractCleanSnippet(selectedNote.body, 110) || 'Sem conteúdo.'}
              </p>
              <div className="mt-2.5 flex items-center justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onPress={() => setSelectedId(null)}
                  className="h-7 rounded-lg text-xs"
                >
                  Fechar
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  onPress={() => onOpenNote(selectedNote.id)}
                  className="h-7 rounded-lg text-xs font-semibold"
                >
                  Abrir nota
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
