import { useMemo } from 'react';
import {
  Calendar,
  FileText,
  Layers,
  ListChecks,
  LogIn,
  Plus,
  Settings,
  Timer,
} from 'lucide-react';
import { type PriorityTask } from '../../lib/priority';
import type { GoogleAccountConnection } from '../../lib/googleCalendar';
import { HUB_MODULES, type ModuleId } from '../registry';
import { ImpluviumLogo } from '../../components/ImpluviumLogo';
import { DaySchedule } from '../../components/DaySchedule';

interface HubDashboardProps {
  tasks: PriorityTask[];
  todoistConnected: boolean;
  googleAccounts: GoogleAccountConnection[];
  onNavigateModule: (id: ModuleId) => void;
  onOpenQuickAdd: () => void;
  onOpenSettings: () => void;
  onGoogleSignIn: () => void;
  onScheduleTask: (task: PriorityTask) => void;
}

export function HubDashboard({
  tasks,
  todoistConnected,
  googleAccounts,
  onNavigateModule,
  onOpenQuickAdd,
  onOpenSettings,
  onGoogleSignIn,
  onScheduleTask,
}: HubDashboardProps) {
  const todayLabel = useMemo(
    () =>
      new Intl.DateTimeFormat('pt-BR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }).format(new Date()),
    []
  );

  const primaryAccount = googleAccounts[0] ?? null;

  const moduleIcons: Record<ModuleId, typeof ListChecks> = {
    hub: Layers,
    priority: ListChecks,
    calendar: Calendar,
    focus: Timer,
    notes: FileText,
  };

  return (
    <div className="home-container">
      {/* Top Home Header */}
      <header className="home-header">
        <div>
          <p className="hub-eyebrow">{todayLabel}</p>
          <h1 className="page-title">
            <ImpluviumLogo size={26} /> Impluvium
          </h1>
        </div>

        <div className="home-header-actions">
          {primaryAccount ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onNavigateModule('calendar')}
              title={`Conectado como ${primaryAccount.email}`}
            >
              {primaryAccount.picture ? (
                <img src={primaryAccount.picture} alt="" className="cal-avatar" style={{ width: '18px', height: '18px' }} />
              ) : (
                <span className="cal-avatar-fallback" style={{ width: '18px', height: '18px', fontSize: '0.65rem' }}>
                  {(primaryAccount.name || primaryAccount.email)[0]?.toUpperCase()}
                </span>
              )}
              <span>{primaryAccount.name.split(' ')[0]}</span>
              {googleAccounts.length > 1 && (
                <span className="code-pill">+{googleAccounts.length - 1}</span>
              )}
            </button>
          ) : (
            <button type="button" className="btn btn-sm" onClick={onGoogleSignIn}>
              <LogIn size={14} /> Entrar com Google
            </button>
          )}

          <button type="button" className="btn btn-sm" onClick={onOpenSettings}>
            <span className={`status-dot ${todoistConnected ? 'connected' : ''}`} />
            <Settings size={14} />
            Configurações
          </button>

          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onOpenQuickAdd}
          >
            <Plus size={15} /> Nova tarefa <kbd className="kbd-hint" style={{ marginInlineStart: '0.2rem' }}>Q</kbd>
          </button>
        </div>
      </header>

      {/* Responsive Two-Column Home Grid: Schedule on Left, Modules on Right */}
      <div className="home-grid">
        <div className="home-left-col">
          <DaySchedule
            tasks={tasks}
            accounts={googleAccounts}
            onScheduleNewTask={onOpenQuickAdd}
            onSelectTask={onScheduleTask}
          />
        </div>

        <div className="home-right-col">
          <section aria-label="Módulos">
            <div className="home-modules-row">
              {HUB_MODULES.filter((m) => m.id !== 'hub').map((mod) => {
                const Icon = moduleIcons[mod.id];
                return (
                  <button
                    key={mod.id}
                    type="button"
                    className="home-module-tile"
                    onClick={() => onNavigateModule(mod.id)}
                  >
                    <span className="home-module-icon">
                      <Icon size={22} />
                    </span>
                    <span className="home-module-name">{mod.name}</span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
