import { useState, type ReactNode } from 'react';
import { Button, Chip, Drawer } from '@heroui/react';
import { LogOut, Plus, Settings } from 'lucide-react';
import {
  HUB_MODULES,
  MODULE_GROUP_LABELS,
  MODULE_GROUP_ORDER,
  type ModuleId,
} from '../../modules/registry';
import type { ThemePreference } from '../SettingsDialog';
import { ImpluviumLogo } from '../ImpluviumLogo';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { MobileNav } from './MobileNav';
import { SyncBanners } from './SyncBanners';
import { cn } from '../../lib/utils';

const SIDEBAR_COLLAPSED_KEY = 'impluvium-sidebar-collapsed-v1';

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
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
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
          onOpenMobileMenu={() => setMobileDrawerOpen(true)}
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
            'flex min-h-0 flex-1 flex-col overflow-x-hidden pb-20 lg:pb-0',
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
              'min-h-0 flex-1',
              (activeModule === 'calendar' ||
                activeModule === 'mail' ||
                activeModule === 'notes' ||
                activeModule === 'priority') &&
                'lg:flex lg:flex-col lg:overflow-hidden',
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
      />

      {/* Mobile Full Navigation Drawer */}
      <Drawer isOpen={mobileDrawerOpen} onOpenChange={setMobileDrawerOpen}>
        <Drawer.Backdrop>
          <Drawer.Content placement="left">
            <Drawer.Dialog>
              <Drawer.CloseTrigger />
              <Drawer.Header className="flex items-center gap-2.5 border-b border-separator pb-3">
                <ImpluviumLogo size={28} className="rounded-lg" />
                <Drawer.Heading>Impluvium</Drawer.Heading>
              </Drawer.Header>
              <Drawer.Body className="space-y-4 py-4">
                {MODULE_GROUP_ORDER.map((group) => {
                  const mods = HUB_MODULES.filter((m) => m.group === group);
                  return (
                    <div key={group} className="space-y-1">
                      <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                        {MODULE_GROUP_LABELS[group]}
                      </p>
                      <ul className="space-y-1">
                        {mods.map((mod) => {
                          const Icon = mod.icon;
                          const isActive = activeModule === mod.id;
                          return (
                            <li key={mod.id}>
                              <button
                                type="button"
                                aria-current={isActive ? 'page' : undefined}
                                onClick={() => {
                                  onSelectModule(mod.id);
                                  setMobileDrawerOpen(false);
                                }}
                                className={cn(
                                  'relative flex min-h-[44px] w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                                  isActive
                                    ? 'bg-surface-secondary text-foreground'
                                    : 'text-muted hover:bg-surface-tertiary hover:text-foreground'
                                )}
                              >
                                {isActive && (
                                  <span
                                    aria-hidden="true"
                                    className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r bg-accent"
                                  />
                                )}
                                <span className="flex items-center gap-2.5">
                                  <Icon size={18} className={isActive ? 'text-accent' : undefined} />
                                  <span>{mod.name}</span>
                                </span>
                                {mod.badge && (
                                  <Chip size="sm" variant="soft" className="h-5 bg-surface-tertiary text-[10px]">
                                    {mod.badge}
                                  </Chip>
                                )}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
              </Drawer.Body>
              <Drawer.Footer className="flex flex-col gap-2 border-t border-separator pt-3">
                <Button
                  variant="primary"
                  onPress={() => {
                    setMobileDrawerOpen(false);
                    onOpenCreate();
                  }}
                  className="w-full justify-center rounded-lg"
                >
                  <Plus size={16} /> Criar
                </Button>
                <div className="flex w-full gap-2">
                  <Button
                    variant="secondary"
                    onPress={() => {
                      setMobileDrawerOpen(false);
                      onOpenSettings();
                    }}
                    className="flex-1 rounded-lg"
                  >
                    <Settings size={15} /> Configurações
                  </Button>
                  {onSignOut && (
                    <Button
                      variant="ghost"
                      onPress={() => {
                        setMobileDrawerOpen(false);
                        onSignOut();
                      }}
                      className="rounded-lg text-danger"
                    >
                      <LogOut size={15} /> Sair
                    </Button>
                  )}
                </div>
              </Drawer.Footer>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>
    </div>
  );
}
