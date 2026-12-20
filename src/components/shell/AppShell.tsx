import { useState, type ReactNode } from 'react';
import { HUB_MODULES, type ModuleId } from '../../modules/registry';
import type { ThemePreference } from '../SettingsDialog';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { MobileNav } from './MobileNav';
import { SyncBanners } from './SyncBanners';
import { cn } from '../../lib/utils';
import { cacheGet, cacheSet } from '../../lib/localCache';

interface AppShellProps {
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  onOpenCreate: () => void;
  onOpenSettings: () => void;
  onOpenCommandPalette: () => void;
  theme: ThemePreference;
  onChangeTheme: (next: ThemePreference) => void;
  navbarTimeLabel: string;
  navbarDateLabel: string;
  userDisplayName: string;
  userEmail?: string;
  userAvatarUrl?: string;
  onSignOut?: () => void;
  cloudStatus: 'idle' | 'syncing' | 'synced' | 'error' | 'setup-needed' | string;
  cloudBannerDismissed: boolean;
  cloudError?: string | null;
  onRetryCloudSync: () => void;
  onDismissCloudBanner: () => void;
  googleReconnectRequired: boolean;
  googleReconnectReason?: 'expired' | 'scope';
  onReconnectGoogle: () => void;
  onDismissGoogleReconnect: () => void;
  moduleActions?: ReactNode;
  children: ReactNode;
}

export function AppShell({
  activeModule,
  onSelectModule,
  onOpenCreate,
  onOpenSettings,
  onOpenCommandPalette,
  theme,
  onChangeTheme,
  navbarTimeLabel,
  navbarDateLabel,
  userDisplayName,
  userEmail,
  userAvatarUrl,
  onSignOut,
  cloudStatus,
  cloudBannerDismissed,
  cloudError,
  onRetryCloudSync,
  onDismissCloudBanner,
  googleReconnectRequired,
  googleReconnectReason,
  onReconnectGoogle,
  onDismissGoogleReconnect,
  moduleActions,
  children,
}: AppShellProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() =>
    cacheGet<boolean>('sidebar-collapsed', {
      validate: (v): v is boolean => typeof v === 'boolean',
      fallback: false,
    }) ?? false
  );

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      cacheSet('sidebar-collapsed', next);
      return next;
    });
  };

  const cycleTheme = () => {
    const order: ThemePreference[] = ['system', 'light', 'dark'];
    onChangeTheme(order[(order.indexOf(theme) + 1) % order.length]);
  };

  const activeModuleMeta =
    HUB_MODULES.find((m) => m.id === activeModule) ?? HUB_MODULES[0];

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
      <Sidebar
        activeModule={activeModule}
        onSelectModule={onSelectModule}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapsed}
        onOpenCreate={onOpenCreate}
        onOpenSettings={onOpenSettings}
        onCycleTheme={cycleTheme}
        userDisplayName={userDisplayName}
        userEmail={userEmail}
        userAvatarUrl={userAvatarUrl}
        onSignOut={onSignOut}
      />

      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar
          activeModuleMeta={activeModuleMeta}
          onOpenCommandPalette={onOpenCommandPalette}
          cloudStatus={cloudStatus}
          googleReconnectRequired={googleReconnectRequired}
          onReconnectGoogle={onReconnectGoogle}
          theme={theme}
          onChangeTheme={onChangeTheme}
          navbarTimeLabel={navbarTimeLabel}
          navbarDateLabel={navbarDateLabel}
          moduleActions={moduleActions}
        />

        <main
          className={cn(
            'flex min-h-0 flex-1 flex-col overflow-x-hidden pb-24 lg:pb-0',
            activeModule === 'calendar' ||
              activeModule === 'mail' ||
              activeModule === 'notes' ||
              activeModule === 'priority'
              ? 'overflow-y-auto lg:overflow-hidden'
              : 'overflow-y-auto',
          )}
        >
          <SyncBanners
            googleReconnectRequired={googleReconnectRequired}
            googleReconnectReason={googleReconnectReason}
            onReconnectGoogle={onReconnectGoogle}
            onDismissGoogleReconnect={onDismissGoogleReconnect}
            cloudSetupNeeded={cloudStatus === 'setup-needed'}
            cloudBannerDismissed={cloudBannerDismissed}
            cloudError={cloudError}
            onRetryCloudSync={onRetryCloudSync}
            onDismissCloudBanner={onDismissCloudBanner}
          />
          <div
            className={cn(
              'flex-1',
              (activeModule === 'calendar' ||
                activeModule === 'mail' ||
                activeModule === 'notes' ||
                activeModule === 'priority') &&
                'min-h-0 lg:flex lg:flex-col lg:overflow-hidden',
            )}
          >
            {children}
          </div>
        </main>
      </div>

      <MobileNav
        activeModule={activeModule}
        onSelectModule={onSelectModule}
        onOpenCreate={onOpenCreate}
        onOpenSettings={onOpenSettings}
        onSignOut={onSignOut}
      />
    </div>
  );
}
