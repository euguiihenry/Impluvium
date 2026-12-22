import { Modal } from '@heroui/react';
import { Calendar, FileText, ListChecks, Timer } from 'lucide-react';

interface CreateChoiceModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreateTask: () => void;
  onCreateEvent: () => void;
  onCreateNote?: () => void;
  onStartCronos?: () => void;
}

export function CreateChoiceModal({
  open,
  onOpenChange,
  onCreateTask,
  onCreateEvent,
  onCreateNote,
  onStartCronos,
}: CreateChoiceModalProps) {
  const optionCount = 2 + (onCreateNote ? 1 : 0) + (onStartCronos ? 1 : 0);
  return (
    <Modal isOpen={open} onOpenChange={onOpenChange}>
      <Modal.Backdrop>
        <Modal.Container placement="center">
          <Modal.Dialog className={optionCount >= 3 ? 'sm:max-w-[560px]' : 'sm:max-w-[440px]'}>
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>O que deseja criar?</Modal.Heading>
            </Modal.Header>
            <Modal.Body>
              <div
                className={
                  optionCount === 3
                    ? 'grid grid-cols-1 gap-3 sm:grid-cols-3'
                    : 'grid grid-cols-1 gap-3 sm:grid-cols-2'
                }
              >
                <button
                  type="button"
                  onClick={() => {
                    onOpenChange(false);
                    onCreateTask();
                  }}
                  className="group flex flex-col items-start gap-2 rounded-xl bg-surface-secondary p-4 text-left transition-colors hover:bg-surface-tertiary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  <span className="flex size-9 items-center justify-center rounded-lg bg-surface-tertiary text-foreground transition-colors group-hover:bg-accent group-hover:text-accent-foreground">
                    <ListChecks size={18} />
                  </span>
                  <span className="text-sm font-semibold text-foreground">Nova Tarefa</span>
                  <span className="text-xs text-muted">
                    Adicione à fila do Ratio com cálculo automático
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onOpenChange(false);
                    onCreateEvent();
                  }}
                  className="group flex flex-col items-start gap-2 rounded-xl bg-surface-secondary p-4 text-left transition-colors hover:bg-surface-tertiary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  <span className="flex size-9 items-center justify-center rounded-lg bg-surface-tertiary text-foreground transition-colors group-hover:bg-accent group-hover:text-accent-foreground">
                    <Calendar size={18} />
                  </span>
                  <span className="text-sm font-semibold text-foreground">Novo Evento</span>
                  <span className="text-xs text-muted">
                    Agende diretamente no Google Calendar
                  </span>
                </button>

                {onCreateNote && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenChange(false);
                      onCreateNote();
                    }}
                    className="group flex flex-col items-start gap-2 rounded-xl bg-surface-secondary p-4 text-left transition-colors hover:bg-surface-tertiary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    <span className="flex size-9 items-center justify-center rounded-lg bg-surface-tertiary text-foreground transition-colors group-hover:bg-accent group-hover:text-accent-foreground">
                      <FileText size={18} />
                    </span>
                    <span className="text-sm font-semibold text-foreground">Nova Nota</span>
                    <span className="text-xs text-muted">
                      Crie no Gravitus vinculando sistema e Sol
                    </span>
                  </button>
                )}

                {onStartCronos && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenChange(false);
                      onStartCronos();
                    }}
                    className="group flex flex-col items-start gap-2 rounded-xl bg-surface-secondary p-4 text-left transition-colors hover:bg-surface-tertiary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    <span className="flex size-9 items-center justify-center rounded-lg bg-surface-tertiary text-foreground transition-colors group-hover:bg-accent group-hover:text-accent-foreground">
                      <Timer size={18} />
                    </span>
                    <span className="text-sm font-semibold text-foreground">Novo Cronos</span>
                    <span className="text-xs text-muted">
                      Inicie um cronômetro no Cronos
                    </span>
                  </button>
                )}
              </div>
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
