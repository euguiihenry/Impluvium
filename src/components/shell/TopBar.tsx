import type { ReactNode } from 'react';
import { Kbd, Tooltip } from '@heroui/react';
import { Search } from 'lucide-react';
import type { HubModuleMeta } from '../../modules/registry';
import { useCloudStatus } from '../../lib/cloud/useCloudStatus';
import type { ThemePreference } from '../SettingsDialog';
import { ThemeSwitcher } from './ThemeSwitcher';
import { cn } from '../../lib/utils';

interface TopBarProps {
  activeModuleMeta: HubModuleMeta;
  onOpenCommandPalette: () => void;
  cloudStatus: 'idle' | 'syncing' | 'synced' | 'error' | 'setup-needed' | string;
  googleReconnectRequired: boolean;
  onReconnectGoogle?: () => void;
  theme: ThemePreference;
  onChangeTheme: (next: ThemePreference) => void;
  navbarTimeLabel: string;
  navbarDateLabel: string;
  moduleActions?: ReactNode;
}

export function TopBar({
  activeModuleMeta,
  onOpenCommandPalette,
  cloudStatus,
  googleReconnectRequired,
  onReconnectGoogle,
  theme,
  onChangeTheme,
  navbarTimeLabel,
  navbarDateLabel,
  moduleActions,
}: TopBarProps) {
  const { status: driveStatus, lastError: driveError } = useCloudStatus();
  const ActiveIcon = activeModuleMeta.icon;

  const isNeedsReauth = googleReconnectRequired || driveStatus === 'needs-reauth';
  const syncTone = isNeedsReauth || driveStatus === 'error' || cloudStatus === 'error' || cloudStatus === 'setup-needed'
    ? 'bg-warning'
    : driveStatus === 'offline'
      ? 'bg-muted'
      : driveStatus === 'syncing' || cloudStatus === 'syncing'
        ? 'bg-accent animate-pulse'
        : 'bg-success';

  const syncLabel = isNeedsReauth
    ? 'Sessão/permissão Google necessária (clique para reconectar)'
    : driveStatus === 'offline'
      ? 'Offline — alterações salvas localmente'
      : driveStatus === 'error'
        ? driveError || 'Erro na sincronização com Drive'
        : cloudStatus === 'setup-needed'
          ? 'Sync Supabase pendente'
          : driveStatus === 'syncing' || cloudStatus === 'syncing'
            ? 'Sincronizando…'
            : 'Sincronizado na sua conta Google';

  return (
    <header
      aria-label="Barra superior do Impluvium"
      className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-separator bg-surface px-3 sm:px-5 lg:px-6 pt-[env(safe-area-inset-top)]"
    >
      {/* Left: Active Module Title */}
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-surface-secondary text-accent">
            <ActiveIcon size={16} />
          </span>
          <h1 className="truncate text-sm font-semibold text-foreground sm:text-base">
            {activeModuleMeta.name}
          </h1>
        </div>

        {moduleActions && (
          <div className="hidden md:flex items-center gap-2">{moduleActions}</div>
        )}
      </div>

      {/* Right: Command Palette + Sync Dot + Theme + Clock */}
      <div className="flex items-center gap-1 sm:gap-2">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label="Buscar ou ir para módulo (Ctrl/Cmd + K)"
          className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-lg border border-transparent bg-transparent text-xs text-muted transition-colors hover:bg-surface-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-focus sm:h-8 sm:min-h-0 sm:min-w-0 sm:border-border sm:bg-surface-secondary sm:px-2.5"
        >
          <Search size={18} className="shrink-0 sm:size-3.5" />
          <span className="hidden sm:inline">Buscar ou ir para…</span>
          <Kbd className="hidden md:inline-flex text-[10px]">⌘K</Kbd>
        </button>

        <Tooltip delay={150}>
          <button
            type="button"
            aria-label={syncLabel}
            onClick={() => {
              if (isNeedsReauth && onReconnectGoogle) onReconnectGoogle();
            }}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-focus sm:size-7 sm:min-h-0 sm:min-w-0"
          >
            <span className={cn('size-2.5 rounded-full sm:size-2', syncTone)} />
          </button>
          <Tooltip.Content placement="bottom">
            <p>{syncLabel}</p>
          </Tooltip.Content>
        </Tooltip>

        <ThemeSwitcher theme={theme} onChangeTheme={onChangeTheme} />

        <div
          aria-label={`${navbarTimeLabel}, ${navbarDateLabel}`}
          className="hidden sm:flex h-8 items-center gap-1.5 rounded-lg bg-surface-secondary px-2.5 text-xs text-muted tabular-nums"
        >
          <span className="font-medium text-foreground">{navbarTimeLabel}</span>
          <span aria-hidden="true" className="opacity-40">|</span>
          <span>{navbarDateLabel}</span>
        </div>
      </div>
    </header>
  );
}
