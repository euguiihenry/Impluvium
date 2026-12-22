import {
  Avatar,
  Button,
  Chip,
  Kbd,
  Tooltip,
} from '@heroui/react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Settings,
} from 'lucide-react';
import {
  HUB_MODULES,
  MODULE_GROUP_LABELS,
  MODULE_GROUP_ORDER,
  type ModuleId,
} from '../../modules/registry';
import { ImpluviumLogo } from '../ImpluviumLogo';
import { cn } from '../../lib/utils';

interface SidebarProps {
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onOpenCreate: () => void;
  onOpenSettings: () => void;
  onCycleTheme: () => void;
  userDisplayName: string;
  userEmail?: string;
  userAvatarUrl?: string;
  onSignOut?: () => void;
}

export function Sidebar({
  activeModule,
  onSelectModule,
  collapsed,
  onToggleCollapse,
  onOpenCreate,
  onOpenSettings,
  userDisplayName,
  userEmail,
  userAvatarUrl,
}: SidebarProps) {
  const initials = (userDisplayName || 'U')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <aside
      aria-label="Navegação principal"
      className={cn(
        'hidden lg:flex h-full flex-col shrink-0 overflow-hidden border-r border-separator bg-surface transition-[width] duration-200 ease-out select-none',
        'pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]',
        collapsed ? 'w-[64px]' : 'w-[240px]'
      )}
    >
      {/* Brand + Collapse Toggle */}
      <div
        className={cn(
          'flex h-14 items-center px-3',
          collapsed ? 'justify-center' : 'justify-between'
        )}
      >
        {!collapsed && (
          <button
            type="button"
            onClick={() => onSelectModule('hub')}
            className="flex items-center gap-2.5 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-focus"
          >
            <ImpluviumLogo size={26} className="rounded-lg" />
            <span className="text-sm font-semibold tracking-tight text-foreground">
              Impluvium
            </span>
          </button>
        )}
        <Tooltip delay={250}>
          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            aria-label={collapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
            onPress={onToggleCollapse}
            className="rounded-lg text-muted hover:text-foreground"
          >
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </Button>
          <Tooltip.Content placement="right">
            <p>{collapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}</p>
          </Tooltip.Content>
        </Tooltip>
      </div>

      {/* Grouped Navigation */}
      <nav className="min-h-0 flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
        {MODULE_GROUP_ORDER.map((group) => {
          const mods = HUB_MODULES.filter((m) => m.group === group);
          if (mods.length === 0) return null;

          return (
            <div key={group} className="space-y-1">
              {!collapsed && (
                <p className="px-2.5 pb-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                  {MODULE_GROUP_LABELS[group]}
                </p>
              )}
              <ul className="space-y-0.5">
                {mods.map((mod) => {
                  const Icon = mod.icon;
                  const isActive = activeModule === mod.id;
                  const navButton = (
                    <button
                      type="button"
                      aria-label={collapsed ? mod.name : undefined}
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => onSelectModule(mod.id)}
                      className={cn(
                        'relative flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-focus',
                        collapsed ? 'justify-center px-0' : 'justify-between',
                        isActive
                          ? 'bg-surface-secondary text-foreground'
                          : 'text-muted hover:bg-surface-secondary/70 hover:text-foreground'
                      )}
                    >
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r bg-accent"
                        />
                      )}
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          size={18}
                          className={cn(
                            'shrink-0',
                            isActive ? 'text-accent' : 'text-current'
                          )}
                        />
                        {!collapsed && (
                          <span className="truncate">{mod.name}</span>
                        )}
                      </span>
                      {!collapsed && mod.badge && (
                        <Chip
                          size="sm"
                          variant="soft"
                          className="h-5 bg-surface-tertiary px-1.5 text-[10px] font-semibold text-foreground"
                        >
                          {mod.badge}
                        </Chip>
                      )}
                    </button>
                  );

                  return (
                    <li key={mod.id}>
                      {collapsed ? (
                        <Tooltip delay={150}>
                          {navButton}
                          <Tooltip.Content placement="right">
                            <p>{mod.name}</p>
                          </Tooltip.Content>
                        </Tooltip>
                      ) : (
                        navButton
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      {/* Footer: Create + Settings + User Menu */}
      <div className="p-2.5 space-y-2">
        {collapsed ? (
          <Tooltip delay={150}>
            <Button
              isIconOnly
              variant="primary"
              aria-label="Criar (atalho Q)"
              onPress={onOpenCreate}
              className="w-full rounded-lg"
            >
              <Plus size={18} />
            </Button>
            <Tooltip.Content placement="right">
              <p>Criar (Q)</p>
            </Tooltip.Content>
          </Tooltip>
        ) : (
          <Button
            variant="primary"
            onPress={onOpenCreate}
            className="w-full justify-between rounded-lg px-3 font-semibold"
          >
            <span className="flex items-center gap-2">
              <Plus size={16} />
              <span>Criar</span>
            </span>
            <Kbd className="bg-accent-foreground/15 text-accent-foreground">Q</Kbd>
          </Button>
        )}

        {collapsed ? (
          <Tooltip delay={200}>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Abrir configurações"
              className="flex w-full items-center justify-center rounded-lg p-1.5 transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-focus"
            >
              <Avatar size="sm" className="shrink-0">
                {userAvatarUrl ? (
                  <Avatar.Image src={userAvatarUrl} alt={userDisplayName} />
                ) : null}
                <Avatar.Fallback className="bg-accent/20 text-xs font-semibold text-foreground">
                  {initials}
                </Avatar.Fallback>
              </Avatar>
            </button>
            <Tooltip.Content placement="right">
              <p>Configurações</p>
            </Tooltip.Content>
          </Tooltip>
        ) : (
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Abrir configurações"
            className="flex w-full min-w-0 items-center gap-2 rounded-lg p-1.5 text-left transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-focus"
          >
            <Avatar size="sm" className="shrink-0">
              {userAvatarUrl ? (
                <Avatar.Image src={userAvatarUrl} alt={userDisplayName} />
              ) : null}
              <Avatar.Fallback className="bg-accent/20 text-xs font-semibold text-foreground">
                {initials}
              </Avatar.Fallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-foreground">
                {userDisplayName}
              </p>
              {userEmail && (
                <p className="truncate text-[11px] text-muted">{userEmail}</p>
              )}
            </div>
            <Settings size={16} className="shrink-0 text-muted" />
          </button>
        )}
      </div>
    </aside>
  );
}
