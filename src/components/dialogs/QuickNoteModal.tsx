import { useEffect, useMemo, useState } from 'react';
import { Button, Checkbox, Input, TextArea } from '@heroui/react';
import type { QuickNote } from '../../hooks/usePriorityStore';
import type { GravitusNote, GravitusSystem } from '../../lib/gravitus/types';
import { memoryStore } from '../../lib/memoryStore';
import { ResponsiveModal } from './ResponsiveModal';

const GRAVITUS_LOCAL_KEY = 'impluvium-gravitus-ui-v1';

interface StoredGravitusMeta {
  systems?: GravitusSystem[];
  metaByNote?: Record<
    string,
    Pick<
      GravitusNote,
      | 'system'
      | 'systemLocked'
      | 'isSun'
      | 'hostSunId'
      | 'tags'
      | 'createdAt'
      | 'lastUsedAt'
      | 'accessScore'
      | 'deletedAt'
    >
  >;
}

export interface QuickNoteSubmitPayload {
  title: string;
  body: string;
  systemId: string;
  hostSunId?: string;
  isSun: boolean;
}

interface QuickNoteModalProps {
  open: boolean;
  notes: QuickNote[];
  onClose: () => void;
  onCreateNote: (payload: QuickNoteSubmitPayload) => void;
}

function readStoredMeta(): StoredGravitusMeta {
  try {
    const raw = memoryStore.getItem(GRAVITUS_LOCAL_KEY);
    if (!raw) return {};
    return (JSON.parse(raw) as StoredGravitusMeta) ?? {};
  } catch {
    return {};
  }
}

export function QuickNoteModal({ open, notes, onClose, onCreateNote }: QuickNoteModalProps) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [systemId, setSystemId] = useState('inbox');
  const [hostSunId, setHostSunId] = useState('');
  const [isSun, setIsSun] = useState(false);
  const [storedMeta, setStoredMeta] = useState<StoredGravitusMeta>({});

  useEffect(() => {
    if (!open) return;
    const loaded = readStoredMeta();
    setStoredMeta(loaded);
    const systems = loaded.systems ?? [];
    const defaultSystem = systems.find((s) => s.id === 'inbox')?.id ?? systems[0]?.id ?? 'inbox';
    setTitle('');
    setBody('');
    setSystemId(defaultSystem);
    setHostSunId('');
    setIsSun(false);
  }, [open]);

  const systems = useMemo<GravitusSystem[]>(() => {
    if (storedMeta.systems && storedMeta.systems.length > 0) {
      return storedMeta.systems;
    }
    return [
      {
        id: 'inbox',
        name: 'Caixa de entrada',
        colorIndex: 0,
        origin: 'seed',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
    ];
  }, [storedMeta.systems]);

  const availableSuns = useMemo(() => {
    const metaByNote = storedMeta.metaByNote ?? {};
    return notes.filter((n) => {
      const m = metaByNote[n.id];
      if (!m || m.deletedAt) return false;
      return m.system === systemId && Boolean(m.isSun);
    });
  }, [notes, storedMeta.metaByNote, systemId]);

  useEffect(() => {
    if (hostSunId && !availableSuns.some((s) => s.id === hostSunId)) {
      setHostSunId('');
    }
  }, [availableSuns, hostSunId]);

  const canSubmit = title.trim().length > 0 || body.trim().length > 0;

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canSubmit) return;
    onCreateNote({
      title: title.trim() || 'Nova nota',
      body,
      systemId: systemId || 'inbox',
      hostSunId: !isSun && hostSunId ? hostSunId : undefined,
      isSun,
    });
    onClose();
  };

  return (
    <ResponsiveModal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="Nova nota"
      description="Crie rapidamente no Gravitus e vincule ao sistema e ao Sol."
      size="md"
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button size="sm" variant="secondary" onPress={onClose}>
            Cancelar
          </Button>
          <Button
            size="sm"
            variant="primary"
            isDisabled={!canSubmit}
            onPress={() => handleSubmit()}
          >
            Criar nota
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="quick-note-title" className="text-xs font-medium text-foreground">
            Título
          </label>
          <Input
            id="quick-note-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex.: Ideias para a próxima sprint…"
            autoFocus
            className="w-full rounded-lg"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="quick-note-system" className="text-xs font-medium text-foreground">
              Sistema
            </label>
            <select
              id="quick-note-system"
              value={systemId}
              onChange={(e) => setSystemId(e.target.value)}
              className="h-9 w-full rounded-lg border border-field-border bg-field px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
            >
              {systems.map((sys) => (
                <option key={sys.id} value={sys.id}>
                  {sys.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="quick-note-sun" className="text-xs font-medium text-foreground">
              Sol vinculado
            </label>
            <select
              id="quick-note-sun"
              value={isSun ? '' : hostSunId}
              disabled={isSun}
              onChange={(e) => setHostSunId(e.target.value)}
              className="h-9 w-full rounded-lg border border-field-border bg-field px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent disabled:opacity-50"
            >
              <option value="">
                {availableSuns.length === 0 ? 'Nenhum Sol neste sistema' : 'Automático / Nenhum'}
              </option>
              {availableSuns.map((sun) => (
                <option key={sun.id} value={sun.id}>
                  {sun.title || 'Sem título'}
                </option>
              ))}
            </select>
          </div>
        </div>

        <Checkbox isSelected={isSun} onChange={setIsSun}>
          <span className="text-xs text-foreground">Definir esta nota como Sol (tema central)</span>
        </Checkbox>

        <div className="space-y-1.5">
          <label htmlFor="quick-note-body" className="text-xs font-medium text-foreground">
            Corpo da nota
          </label>
          <TextArea
            id="quick-note-body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Escreva o conteúdo da nota (suporta Markdown e [[links]])…"
            rows={6}
            className="w-full resize-y rounded-lg"
          />
        </div>
      </form>
    </ResponsiveModal>
  );
}
