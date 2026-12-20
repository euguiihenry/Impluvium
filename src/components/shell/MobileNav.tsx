import { useState } from 'react';
import { Button, Drawer } from '@heroui/react';
import { LogOut, MoreHorizontal, Plus, Settings } from 'lucide-react';
import { HUB_MODULES, type ModuleId } from '../../modules/registry';
import { cn } from '../../lib/utils';

interface MobileNavProps {
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  onOpenCreate: () => void;
  onOpenSettings: () => void;
  onSignOut?: () => void;
}

const PRIMARY_IDS: ModuleId[] = ['hub', 'priority', 'calendar', 'notes'];

export function MobileNav({
  activeModule,
  onSelectModule,
  onOpenCreate,
  onOpenSettings,
  onSignOut,
}: MobileNavProps) {
  const [moreOpen, setMoreOpen] = useState(false);

  const primaryMods = PRIMARY_IDS.map((id) => HUB_MODULES.find((m) => m.id === id)!).filter(Boolean);
  const secondaryMods = HUB_MODULES.filter((m) => !PRIMARY_IDS.includes(m.id));
  const isSecondaryActive = secondaryMods.some((m) => m.id === activeModule);

  return (
    <>
      {/* Material Design 3 Floating Action Button (FAB) above Navigation Bar */}
      <Button
        isIconOnly
        variant="primary"
        aria-label="Criar nova tarefa ou evento"
        onPress={onOpenCreate}
        className="fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 size-14 rounded-full shadow-lg lg:hidden"
      >
        <Plus size={24} />
      </Button>

      {/* Material Design 3 Navigation Bar: 5 evenly spaced destinations with active pill indicator */}
      <nav
        aria-label="Navegação inferior"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-separator bg-surface/95 px-1 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden"
      >
        {primaryMods.map((mod) => {
          const Icon = mod.icon;
          const isActive = activeModule === mod.id;
          return (
            <button
              key={mod.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelectModule(mod.id)}
              className={cn(
                'flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-lg px-1 text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-focus',
                isActive ? 'font-semibold text-foreground' : 'font-medium text-muted hover:text-foreground'
              )}
            >
              <span
                className={cn(
                  'flex h-7 w-14 items-center justify-center rounded-full transition-colors',
                  isActive ? 'bg-accent/20 text-accent' : 'text-current'
                )}
              >
                <Icon size={20} />
              </span>
              <span className="truncate">{mod.shortLabel ?? mod.name}</span>
            </button>
          );
        })}

        <button
          type="button"
          aria-label="Mais módulos"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen(true)}
          className={cn(
            'flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-lg px-1 text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-focus',
            isSecondaryActive ? 'font-semibold text-foreground' : 'font-medium text-muted hover:text-foreground'
          )}
        >
          <span
            className={cn(
              'flex h-7 w-14 items-center justify-center rounded-full transition-colors',
              isSecondaryActive ? 'bg-accent/20 text-accent' : 'text-current'
            )}
          >
            <MoreHorizontal size={20} />
          </span>
          <span>Mais</span>
        </button>
      </nav>

      <Drawer isOpen={moreOpen} onOpenChange={setMoreOpen}>
        <Drawer.Backdrop>
          <Drawer.Content placement="bottom">
            <Drawer.Dialog className="rounded-t-2xl bg-overlay text-overlay-foreground pb-[env(safe-area-inset-bottom)]">
              <Drawer.Handle />
              <Drawer.Header className="border-b border-separator pb-3">
                <Drawer.Heading className="text-base font-semibold">Mais módulos</Drawer.Heading>
              </Drawer.Header>
              <Drawer.Body className="py-4">
                <div className="grid grid-cols-2 gap-2.5">
                  {secondaryMods.map((mod) => {
                    const Icon = mod.icon;
                    const isActive = activeModule === mod.id;
                    return (
                      <button
                        key={mod.id}
                        type="button"
                        onClick={() => {
                          onSelectModule(mod.id);
                          setMoreOpen(false);
                        }}
                        className={cn(
                          'flex min-h-[52px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-colors',
                          isActive
                            ? 'bg-accent/15 text-foreground ring-1 ring-accent'
                            : 'bg-surface-secondary text-foreground hover:bg-surface-tertiary'
                        )}
                      >
                        <Icon size={18} className={isActive ? 'text-accent' : 'text-muted'} />
                        <span className="truncate">{mod.name}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      onOpenSettings();
                    }}
                    className="flex min-h-[52px] items-center gap-3 rounded-xl bg-surface-secondary px-3.5 py-2.5 text-left text-sm font-medium text-foreground transition-colors hover:bg-surface-tertiary"
                  >
                    <Settings size={18} className="text-muted" />
                    <span className="truncate">Configurações</span>
                  </button>
                  {onSignOut && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        onSignOut();
                      }}
                      className="flex min-h-[52px] items-center gap-3 rounded-xl bg-surface-secondary px-3.5 py-2.5 text-left text-sm font-medium text-danger transition-colors hover:bg-danger/10"
                    >
                      <LogOut size={18} />
                      <span className="truncate">Sair</span>
                    </button>
                  )}
                </div>
              </Drawer.Body>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>
    </>
  );
}
