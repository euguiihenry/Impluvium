import { useState } from 'react';
import { Button, Drawer } from '@heroui/react';
import { MoreHorizontal, Plus, Settings } from 'lucide-react';
import { HUB_MODULES, type ModuleId } from '../../modules/registry';
import { cn } from '../../lib/utils';

interface MobileNavProps {
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  onOpenCreate: () => void;
  onOpenSettings: () => void;
}

const PRIMARY_IDS: ModuleId[] = ['hub', 'priority', 'calendar', 'mail'];

export function MobileNav({
  activeModule,
  onSelectModule,
  onOpenCreate,
  onOpenSettings,
}: MobileNavProps) {
  const [moreOpen, setMoreOpen] = useState(false);

  const primaryMods = PRIMARY_IDS.map((id) => HUB_MODULES.find((m) => m.id === id)!).filter(Boolean);
  const secondaryMods = HUB_MODULES.filter((m) => !PRIMARY_IDS.includes(m.id));
  const isSecondaryActive = secondaryMods.some((m) => m.id === activeModule);

  return (
    <>
      <nav
        aria-label="Navegação inferior"
        className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-separator bg-surface/95 px-2 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden"
      >
        {primaryMods.slice(0, 2).map((mod) => {
          const Icon = mod.icon;
          const isActive = activeModule === mod.id;
          return (
            <button
              key={mod.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelectModule(mod.id)}
              className={cn(
                'flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-lg px-2 text-[11px] font-medium transition-colors',
                isActive ? 'text-accent' : 'text-muted hover:text-foreground'
              )}
            >
              <Icon size={20} />
              <span>{mod.shortLabel ?? mod.name}</span>
            </button>
          );
        })}

        <Button
          isIconOnly
          variant="primary"
          aria-label="Criar nova tarefa ou evento"
          onPress={onOpenCreate}
          className="min-h-[46px] min-w-[46px] -mt-3 rounded-full shadow-md"
        >
          <Plus size={22} />
        </Button>

        {primaryMods.slice(2, 4).map((mod) => {
          const Icon = mod.icon;
          const isActive = activeModule === mod.id;
          return (
            <button
              key={mod.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelectModule(mod.id)}
              className={cn(
                'flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-lg px-2 text-[11px] font-medium transition-colors',
                isActive ? 'text-accent' : 'text-muted hover:text-foreground'
              )}
            >
              <Icon size={20} />
              <span>{mod.shortLabel ?? mod.name}</span>
            </button>
          );
        })}

        <button
          type="button"
          aria-label="Mais módulos"
          onClick={() => setMoreOpen(true)}
          className={cn(
            'flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-lg px-2 text-[11px] font-medium transition-colors',
            isSecondaryActive ? 'text-accent' : 'text-muted hover:text-foreground'
          )}
        >
          <MoreHorizontal size={20} />
          <span>Mais</span>
        </button>
      </nav>

      <Drawer isOpen={moreOpen} onOpenChange={setMoreOpen}>
        <Drawer.Backdrop>
          <Drawer.Content placement="bottom">
            <Drawer.Dialog>
              <Drawer.Handle />
              <Drawer.Header>
                <Drawer.Heading>Mais módulos</Drawer.Heading>
              </Drawer.Header>
              <Drawer.Body className="pb-6">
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
                          'flex min-h-[48px] items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-colors',
                          isActive
                            ? 'bg-accent/15 text-foreground ring-1 ring-accent'
                            : 'bg-surface-secondary text-foreground hover:bg-surface-tertiary'
                        )}
                      >
                        <Icon size={18} className={isActive ? 'text-accent' : 'text-muted'} />
                        <span>{mod.name}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      onOpenSettings();
                    }}
                    className="flex min-h-[48px] items-center gap-2.5 rounded-xl bg-surface-secondary px-3.5 py-2.5 text-left text-sm font-medium text-foreground transition-colors hover:bg-surface-tertiary"
                  >
                    <Settings size={18} className="text-muted" />
                    <span>Configurações</span>
                  </button>
                </div>
              </Drawer.Body>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>
    </>
  );
}
