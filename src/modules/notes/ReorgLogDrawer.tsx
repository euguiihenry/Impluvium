import { Button, Drawer } from '@heroui/react';
import { History, RotateCcw } from 'lucide-react';
import type { GravitusReorgLogEntry } from '../../lib/gravitus/engineTypes';

interface ReorgLogDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entries: GravitusReorgLogEntry[];
  onUndo: (logId: string) => void;
}

export function ReorgLogDrawer({
  open,
  onOpenChange,
  entries,
  onUndo,
}: ReorgLogDrawerProps) {
  return (
    <Drawer isOpen={open} onOpenChange={onOpenChange}>
      <Drawer.Backdrop>
        <Drawer.Content placement="right">
          <Drawer.Dialog className="w-[460px] max-w-[92vw] bg-overlay text-overlay-foreground">
            <Drawer.CloseTrigger />
            <Drawer.Header className="flex items-center gap-2 border-b border-separator pb-3">
              <History size={16} className="text-accent" />
              <Drawer.Heading className="text-base font-semibold text-foreground">
                Registro de reorganizações
              </Drawer.Heading>
            </Drawer.Header>
            <Drawer.Body className="flex-1 overflow-y-auto py-4">
              {entries.length === 0 ? (
                <p className="text-xs text-muted">
                  Nenhuma reorganização automática registrada até agora.
                </p>
              ) : (
                <ul className="divide-y divide-separator">
                  {entries.map((entry) => (
                    <li key={entry.id} className="flex flex-col gap-2 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          <p className="text-xs font-semibold text-foreground">
                            {entry.reason}
                          </p>
                          <p className="text-xs text-muted">
                            {new Date(entry.at).toLocaleString('pt-BR', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}{' '}
                            • {entry.affectedNoteIds.length} nota(s) afetada(s)
                          </p>
                        </div>
                        {!entry.undone ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            onPress={() => onUndo(entry.id)}
                            className="h-7 shrink-0 gap-1 rounded-lg px-2 text-xs"
                          >
                            <RotateCcw size={12} />
                            <span>Desfazer</span>
                          </Button>
                        ) : (
                          <span className="shrink-0 text-xs text-muted">Desfeito</span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Drawer.Body>
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </Drawer>
  );
}
