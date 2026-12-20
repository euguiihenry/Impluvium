import { useEffect, useState } from 'react';
import {
  Alert,
  Avatar,
  Button,
  Chip,
  Input,
  Label,
  Link,
  Separator,
  Switch,
  TextField,
} from '@heroui/react';
import {
  ArrowLeft,
  CheckSquare,
  Cloud,
  Eye,
  EyeOff,
  Info,
  Orbit,
  Landmark,
  LogOut,
  Palette,
  RefreshCw,
  Trash2,
  User,
} from 'lucide-react';
import {
  checkFinanceServerConfig,
  revokePluggyCredentialsSecure,
  savePluggyCredentialsSecure,
  testPluggyCredentials,
} from '../lib/pluggy';
import { DEFAULT_GRAVITUS_PARAMS } from '../lib/gravitus/params';
import type { GravitusAutomationMode } from '../lib/gravitus/types';
import { useCloudStatus } from '../lib/cloud/useCloudStatus';
import type { CloudDomainName } from '../lib/cloud/driveStore';
import { ConfirmDialog } from './dialogs/ConfirmDialog';
import { FormSection } from './dialogs/FormSection';
import { cn } from '../lib/utils';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface AppSettings {
  googleClientId: string;
  pluggyClientId: string;
  pluggyClientSecret: string;
}

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  onSaveSettings: (next: AppSettings) => void;
  theme: ThemePreference;
  onChangeTheme: (next: ThemePreference) => void;
  userEmail?: string | null;
  cloudStatus?: 'off' | 'syncing' | 'synced' | 'setup-needed';
  cloudError?: string | null;
  onSyncNow?: () => void;
  onSyncRatioCalendar?: () => Promise<void>;
  onRemoveRatioCalendar?: () => Promise<void>;
  ratioMirrorEnabled?: boolean;
  onToggleRatioMirror?: (enabled: boolean) => void;
  ratioCalendarLastSyncedAt?: number | null;
  onLogoff: () => void;
  googleAccounts?: { id: string; email: string; name: string }[];
  onConnectGoogleAccount?: () => Promise<void>;
  onRemoveGoogleAccount?: (accountId: string) => void;
  migratedFromSupabase?: boolean;
  onExportCloudData?: (includeCredentials: boolean) => void;
  onDeleteCloudData?: () => Promise<void>;
  onDeleteSupabaseCopy?: () => Promise<void>;
  gravitusMode?: GravitusAutomationMode;
  onChangeGravitusMode?: (mode: GravitusAutomationMode) => void;
  gravitusStats?: { noteCount: number; systemCount: number; lastEvaluatedAt?: number | null };
  onExportGravitusVault?: () => void;
  onImportGravitusFiles?: (files: FileList) => void;
  onRecalculateGravitus?: () => void;
}

type SettingsSectionId = 'perfil' | 'aparencia' | 'google' | 'integracoes' | 'gravitus' | 'nuvem' | 'sobre';

const SECTIONS: { id: SettingsSectionId; label: string; icon: typeof User }[] = [
  { id: 'perfil', label: 'Perfil e Sessão', icon: User },
  { id: 'aparencia', label: 'Aparência', icon: Palette },
  { id: 'google', label: 'Contas Google', icon: User },
  { id: 'integracoes', label: 'Integrações', icon: CheckSquare },
  { id: 'gravitus', label: 'Gravitus', icon: Orbit },
  { id: 'nuvem', label: 'Sincronização', icon: Cloud },
  { id: 'sobre', label: 'Sobre e Legal', icon: Info },
];

export function SettingsDialog({
  open,
  onClose,
  settings,
  onSaveSettings,
  theme,
  onChangeTheme,
  userEmail,
  cloudStatus = 'off',
  cloudError = null,
  onSyncNow,
  onSyncRatioCalendar,
  onRemoveRatioCalendar,
  ratioMirrorEnabled = true,
  onToggleRatioMirror,
  ratioCalendarLastSyncedAt,
  onLogoff,
  googleAccounts = [],
  onConnectGoogleAccount,
  onRemoveGoogleAccount,
  migratedFromSupabase = false,
  onExportCloudData,
  onDeleteCloudData,
  onDeleteSupabaseCopy,
  gravitusMode = 'auto',
  onChangeGravitusMode,
  gravitusStats,
  onExportGravitusVault,
  onImportGravitusFiles,
  onRecalculateGravitus,
}: SettingsDialogProps) {
  const { status: driveStatus, lastError: driveLastError, domainSyncTimes, triggerSyncNow } = useCloudStatus();
  const [confirmDeleteDriveOpen, setConfirmDeleteDriveOpen] = useState(false);
  const [confirmDeleteSupaOpen, setConfirmDeleteSupaOpen] = useState(false);
  const [cloudActionPending, setCloudActionPending] = useState(false);
  const [exportIncludeCreds, setExportIncludeCreds] = useState(false);
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [activeSection, setActiveSection] = useState<SettingsSectionId>('perfil');
  const [tasksSyncing, setTasksSyncing] = useState(false);
  const [pluggyTesting, setPluggyTesting] = useState(false);
  const [pluggySaving, setPluggySaving] = useState(false);
  const [pluggyRevoking, setPluggyRevoking] = useState(false);
  const [confirmRevokePluggyOpen, setConfirmRevokePluggyOpen] = useState(false);
  const [hasSavedPluggySecret, setHasSavedPluggySecret] = useState(false);
  const [editingPluggyCreds, setEditingPluggyCreds] = useState(false);
  const [showPluggySecret, setShowPluggySecret] = useState(false);
  const [removingAccountId, setRemovingAccountId] = useState<string | null>(null);
  const [pluggyTestStatus, setPluggyTestStatus] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  useEffect(() => {
    setDraft(settings);
    setPluggyTestStatus(null);
    setShowPluggySecret(false);
  }, [settings, open]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings(draft);
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void checkFinanceServerConfig(settings.pluggyClientId, '').then((res) => {
      if (!cancelled) {
        setHasSavedPluggySecret(Boolean(res.configured));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, settings.pluggyClientId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !removingAccountId &&
        !confirmDeleteDriveOpen &&
        !confirmDeleteSupaOpen &&
        !confirmRevokePluggyOpen
      ) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, removingAccountId, confirmDeleteDriveOpen, confirmDeleteSupaOpen, confirmRevokePluggyOpen, onClose]);

  if (!open) return null;

  const removingAccount = googleAccounts.find((a) => a.id === removingAccountId) ?? null;

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Configurações e Preferências"
        className="fixed inset-0 z-50 flex flex-col bg-background text-foreground"
      >
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-separator bg-surface px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Button
              type="button"
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label="Voltar"
              onPress={onClose}
              className="rounded-lg text-muted hover:text-foreground"
            >
              <ArrowLeft size={18} />
            </Button>
            <h1 className="truncate text-sm font-semibold text-foreground sm:text-base">
              Configurações e Preferências
            </h1>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onPress={onClose}
              className="rounded-lg"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              form="settings-dialog-form"
              size="sm"
              variant="primary"
              className="rounded-lg font-semibold"
            >
              Salvar Preferências
            </Button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
          <form
            id="settings-dialog-form"
            onSubmit={handleSave}
            className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-6 md:grid-cols-12"
          >
            {/* Sidebar Navigation (desktop) / Horizontal Pills (mobile) */}
            <nav
              aria-label="Seções de configurações"
              className="flex gap-1.5 overflow-x-auto pb-1 md:col-span-3 md:flex-col md:border-r md:border-separator md:pr-4 md:pb-0"
            >
            {SECTIONS.map((sec) => {
              const Icon = sec.icon;
              const isActive = activeSection === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveSection(sec.id)}
                  className={cn(
                    'flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors sm:text-sm',
                    isActive
                      ? 'bg-accent/15 font-semibold text-foreground'
                      : 'text-muted hover:bg-surface-secondary hover:text-foreground'
                  )}
                >
                  <Icon size={15} className={isActive ? 'text-accent' : undefined} />
                  <span>{sec.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Content Pane */}
          <div className="space-y-5 md:col-span-9">
            {activeSection === 'perfil' && (
              <FormSection title="Perfil e Sessão">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-secondary p-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar size="md" className="shrink-0">
                      <Avatar.Fallback className="bg-accent/20 font-semibold text-foreground">
                        {(userEmail?.[0] ?? 'U').toUpperCase()}
                      </Avatar.Fallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {userEmail || 'Conta Google conectada'}
                      </p>
                      <p className="text-xs text-muted">Sessão ativa no Impluvium</p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    onPress={() => {
                      onClose();
                      onLogoff();
                    }}
                    className="gap-1.5 rounded-xl"
                  >
                    <LogOut size={14} />
                    <span>Sair (Logoff)</span>
                  </Button>
                </div>
              </FormSection>
            )}

            {activeSection === 'aparencia' && (
              <FormSection title="Aparência">
                <div className="space-y-2 rounded-xl bg-surface-secondary p-4">
                  <p className="text-xs font-medium text-muted">Esquema de cores</p>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'system', label: 'Sistema' },
                        { id: 'light', label: 'Claro' },
                        { id: 'dark', label: 'Escuro' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeTheme(opt.id)}
                        className={cn(
                          'rounded-xl border px-3 py-2 text-xs font-semibold transition-colors sm:text-sm',
                          theme === opt.id
                            ? 'border-accent bg-accent text-accent-foreground'
                            : 'bg-surface text-foreground hover:bg-surface-tertiary'
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </FormSection>
            )}

            {activeSection === 'google' && (
              <FormSection title="Contas Google conectadas">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-muted">
                    Gerencie contas usadas no Calendário, Tarefas, Drive e Gmail.
                  </p>
                  {onConnectGoogleAccount && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onPress={() => void onConnectGoogleAccount()}
                      className="shrink-0 rounded-xl"
                    >
                      + Conectar conta
                    </Button>
                  )}
                </div>

                {googleAccounts.length === 0 ? (
                  <p className="py-2 text-xs text-muted">
                    Nenhuma conta Google conectada.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {googleAccounts.map((acc, idx) => {
                      const isPrimary =
                        idx === 0 ||
                        (userEmail && acc.email.toLowerCase() === userEmail.toLowerCase());
                      return (
                        <li
                          key={acc.id}
                          className="flex items-center justify-between gap-3 rounded-xl bg-surface-secondary px-3.5 py-2.5"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <Avatar size="sm" className="shrink-0">
                              <Avatar.Fallback className="bg-accent/20 text-xs font-semibold text-foreground">
                                {(acc.name?.[0] ?? acc.email[0] ?? 'G').toUpperCase()}
                              </Avatar.Fallback>
                            </Avatar>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-foreground">
                                {acc.name}
                              </p>
                              <p className="truncate text-xs text-muted">{acc.email}</p>
                            </div>
                          </div>
                          {isPrimary ? (
                            <Chip size="sm" variant="soft" className="bg-accent/15 text-foreground font-semibold">
                              Principal
                            </Chip>
                          ) : (
                            onRemoveGoogleAccount && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onPress={() => setRemovingAccountId(acc.id)}
                                className="gap-1 rounded-xl text-danger hover:bg-danger/10"
                              >
                                <Trash2 size={13} />
                                <span>Desconectar</span>
                              </Button>
                            )
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </FormSection>
            )}

            {activeSection === 'integracoes' && (
              <div className="space-y-5">
                <FormSection title="Calendário RA - Ratio">
                  <div className="space-y-3 rounded-xl bg-surface-secondary p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-foreground">
                          Espelho no Google Calendar: RA - Ratio
                        </p>
                        <p className="text-xs text-muted">
                          {googleAccounts[0]?.email
                            ? `Conta vinculada: ${googleAccounts[0].email}`
                            : 'Conecte uma conta Google para espelhar tarefas agendadas.'}
                          {ratioCalendarLastSyncedAt
                            ? ` • Última sinc.: ${new Date(ratioCalendarLastSyncedAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`
                            : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {onSyncRatioCalendar && googleAccounts.length > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            isPending={tasksSyncing}
                            isDisabled={tasksSyncing || !ratioMirrorEnabled}
                            onPress={() => {
                              setTasksSyncing(true);
                              void onSyncRatioCalendar().finally(() => setTasksSyncing(false));
                            }}
                            className="gap-1.5 rounded-lg"
                          >
                            <RefreshCw size={14} />
                            <span>{tasksSyncing ? 'Sincronizando…' : 'Ressincronizar tudo'}</span>
                          </Button>
                        )}
                        {onConnectGoogleAccount && googleAccounts.length === 0 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            onPress={() => void onConnectGoogleAccount()}
                            className="rounded-lg"
                          >
                            Conectar Google
                          </Button>
                        )}
                      </div>
                    </div>

                    {onToggleRatioMirror && (
                      <div className="flex items-center justify-between gap-3 border-t border-separator pt-3">
                        <div className="space-y-0.5">
                          <p className="text-xs font-medium text-foreground">
                            Espelhar tarefas no Google Calendar
                          </p>
                          <p className="text-[11px] text-muted">
                            Quando desligado, nenhuma escrita é feita no calendário; o calendário existente permanece intacto.
                          </p>
                        </div>
                        <Switch
                          isSelected={ratioMirrorEnabled}
                          onChange={onToggleRatioMirror}
                          aria-label="Espelhar tarefas no Google Calendar"
                        />
                      </div>
                    )}

                    {onRemoveRatioCalendar && googleAccounts.length > 0 && (
                      <div className="flex items-center justify-between gap-3 border-t border-separator pt-3">
                        <p className="text-[11px] text-muted">
                          Remove o calendário secundário RA - Ratio e seus eventos espelhados (as tarefas continuam no Drive).
                        </p>
                        <Button
                          type="button"
                          size="sm"
                          variant="danger-soft"
                          onPress={() => void onRemoveRatioCalendar()}
                          className="shrink-0 rounded-lg"
                        >
                          Remover calendário
                        </Button>
                      </div>
                    )}
                  </div>
                </FormSection>

                <Separator />

                <FormSection title="Open Finance (Meu Pluggy)">
                  <div className="space-y-3 rounded-xl bg-surface-secondary p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-foreground">
                      <div className="flex items-center gap-2">
                        <Landmark size={15} className="text-accent" />
                        <span>Credenciais Pluggy</span>
                      </div>
                      {hasSavedPluggySecret && (
                        <Chip size="sm" color="success" variant="soft">
                          Segredo salvo com segurança
                        </Chip>
                      )}
                    </div>

                    {hasSavedPluggySecret && !editingPluggyCreds ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface p-3">
                        <div className="space-y-0.5">
                          <p className="text-xs font-medium text-foreground">
                            Conexão com Meu Pluggy configurada
                          </p>
                          <p className="text-[11px] text-muted">
                            A chave secreta está criptografada no servidor e não pode mais ser visualizada no navegador.
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            isDisabled={pluggyRevoking}
                            onPress={() => {
                              setPluggyTestStatus(null);
                              setDraft((prev) => ({ ...prev, pluggyClientSecret: '' }));
                              setShowPluggySecret(false);
                              setEditingPluggyCreds(true);
                            }}
                            className="rounded-lg"
                          >
                            Substituir credenciais
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="danger-soft"
                            isPending={pluggyRevoking}
                            isDisabled={pluggyRevoking}
                            onPress={() => setConfirmRevokePluggyOpen(true)}
                            className="rounded-lg"
                          >
                            Revogar conexão
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <TextField
                          value={draft.pluggyClientId}
                          onChange={(val) => {
                            setPluggyTestStatus(null);
                            setDraft({ ...draft, pluggyClientId: val });
                          }}
                        >
                          <Label htmlFor="pluggy-client-id">Pluggy Client ID</Label>
                          <Input
                            id="pluggy-client-id"
                            name="pluggyClientId"
                            type="text"
                            autoComplete="off"
                            placeholder="Cole seu Client ID do Meu Pluggy"
                            className="w-full"
                          />
                        </TextField>

                        <TextField
                          value={draft.pluggyClientSecret}
                          onChange={(val) => {
                            setPluggyTestStatus(null);
                            setDraft({ ...draft, pluggyClientSecret: val });
                          }}
                        >
                          <Label htmlFor="pluggy-client-secret">Pluggy Client Secret</Label>
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="relative min-w-[200px] flex-1">
                              <Input
                                id="pluggy-client-secret"
                                name="pluggyClientSecret"
                                type={showPluggySecret ? 'text' : 'password'}
                                autoComplete="new-password"
                                placeholder="Cole seu Client Secret do Meu Pluggy"
                                className="w-full pr-9"
                              />
                              <button
                                type="button"
                                aria-label={showPluggySecret ? 'Ocultar secret' : 'Mostrar secret'}
                                onClick={() => setShowPluggySecret((v) => !v)}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-foreground"
                              >
                                {showPluggySecret ? <EyeOff size={15} /> : <Eye size={15} />}
                              </button>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              isPending={pluggyTesting}
                              isDisabled={
                                !draft.pluggyClientId.trim() ||
                                !draft.pluggyClientSecret.trim() ||
                                pluggyTesting ||
                                pluggySaving
                              }
                              onPress={() => {
                                setPluggyTesting(true);
                                setPluggyTestStatus(null);
                                void testPluggyCredentials(
                                  draft.pluggyClientId.trim(),
                                  draft.pluggyClientSecret.trim()
                                )
                                  .then(() => {
                                    setPluggyTestStatus({
                                      ok: true,
                                      text: 'Credenciais Pluggy validadas com sucesso!',
                                    });
                                  })
                                  .catch((err) => {
                                    setPluggyTestStatus({
                                      ok: false,
                                      text:
                                        err instanceof Error
                                          ? err.message
                                          : 'Erro ao validar credenciais Pluggy.',
                                    });
                                  })
                                  .finally(() => setPluggyTesting(false));
                              }}
                              className="gap-1.5 rounded-xl"
                            >
                              <RefreshCw size={14} />
                              <span>{pluggyTesting ? 'Testando…' : 'Testar'}</span>
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="primary"
                              isPending={pluggySaving}
                              isDisabled={
                                !draft.pluggyClientId.trim() ||
                                !draft.pluggyClientSecret.trim() ||
                                pluggySaving ||
                                pluggyTesting
                              }
                              onPress={() => {
                                setPluggySaving(true);
                                setPluggyTestStatus(null);
                                const nextClientId = draft.pluggyClientId.trim();
                                const nextSecret = draft.pluggyClientSecret.trim();
                                void savePluggyCredentialsSecure(nextClientId, nextSecret)
                                  .then((res) => {
                                    setHasSavedPluggySecret(Boolean(res.hasPluggySecret));
                                    setEditingPluggyCreds(false);
                                    setShowPluggySecret(false);
                                    // Clear secret from React state immediately after write-only save
                                    setDraft((prev) => ({
                                      ...prev,
                                      pluggyClientId: nextClientId,
                                      pluggyClientSecret: '',
                                    }));
                                    onSaveSettings({
                                      ...draft,
                                      pluggyClientId: nextClientId,
                                      pluggyClientSecret: '',
                                    });
                                    setPluggyTestStatus({
                                      ok: true,
                                      text: 'Credenciais validadas e salvas criptografadas no servidor. O segredo não fica armazenado no navegador.',
                                    });
                                  })
                                  .catch((err) => {
                                    setPluggyTestStatus({
                                      ok: false,
                                      text:
                                        err instanceof Error
                                          ? err.message
                                          : 'Erro ao salvar credenciais Pluggy.',
                                    });
                                  })
                                  .finally(() => setPluggySaving(false));
                              }}
                              className="gap-1.5 rounded-xl"
                            >
                              <span>{pluggySaving ? 'Salvando…' : 'Salvar'}</span>
                            </Button>
                            {hasSavedPluggySecret && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onPress={() => {
                                  setDraft((prev) => ({ ...prev, pluggyClientSecret: '' }));
                                  setShowPluggySecret(false);
                                  setEditingPluggyCreds(false);
                                }}
                                className="rounded-xl"
                              >
                                Cancelar
                              </Button>
                            )}
                          </div>
                        </TextField>
                      </>
                    )}

                    {pluggyTestStatus && (
                      <Alert
                        status={pluggyTestStatus.ok ? 'success' : 'danger'}
                        className="rounded-xl"
                      >
                        <Alert.Indicator />
                        <Alert.Content>
                          <Alert.Description className="text-xs">
                            {pluggyTestStatus.text}
                          </Alert.Description>
                        </Alert.Content>
                      </Alert>
                    )}
                  </div>
                </FormSection>
              </div>
            )}

            {activeSection === 'gravitus' && (
              <div className="space-y-4">
                <FormSection title="Estado do cofre">
                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-surface-secondary p-4 text-xs">
                    <div>
                      <p className="text-muted">Notas</p>
                      <p className="text-base font-semibold text-foreground tabular-nums">
                        {gravitusStats?.noteCount ?? 0}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted">Sistemas</p>
                      <p className="text-base font-semibold text-foreground tabular-nums">
                        {gravitusStats?.systemCount ?? 0}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted">Último cálculo</p>
                      <p className="text-xs font-medium text-foreground">
                        {gravitusStats?.lastEvaluatedAt
                          ? new Date(gravitusStats.lastEvaluatedAt).toLocaleString('pt-BR', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : 'Pendente'}
                      </p>
                    </div>
                  </div>
                </FormSection>

                <FormSection title="Reorganização automática">
                  <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-secondary p-3">
                    {([
                      ['auto', 'Automática'],
                      ['notify', 'Só avisar'],
                      ['off', 'Desligada'],
                    ] as Array<[GravitusAutomationMode, string]>).map(([modeId, label]) => (
                      <Button
                        key={modeId}
                        size="sm"
                        variant={gravitusMode === modeId ? 'primary' : 'secondary'}
                        onPress={() => onChangeGravitusMode?.(modeId)}
                        className="rounded-lg text-xs"
                      >
                        {label}
                      </Button>
                    ))}
                  </div>
                </FormSection>

                <FormSection title="Portabilidade e manutenção">
                  <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-secondary p-4">
                    {onExportGravitusVault && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onPress={onExportGravitusVault}
                        className="rounded-lg text-xs"
                      >
                        Exportar Vault (.zip)
                      </Button>
                    )}
                    {onImportGravitusFiles && (
                      <label className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-surface px-3 text-xs font-medium text-foreground hover:bg-surface-tertiary">
                        Importar (.md)
                        <input
                          type="file"
                          accept=".md,text/markdown"
                          multiple
                          className="sr-only"
                          onChange={(e) => {
                            if (e.target.files && e.target.files.length > 0) {
                              onImportGravitusFiles(e.target.files);
                              e.target.value = '';
                            }
                          }}
                        />
                      </label>
                    )}
                    {onRecalculateGravitus && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onPress={onRecalculateGravitus}
                        className="rounded-lg text-xs"
                      >
                        Recalcular agora
                      </Button>
                    )}
                  </div>
                </FormSection>

                <details className="rounded-xl bg-surface-secondary p-3 text-xs">
                  <summary className="cursor-pointer font-semibold text-foreground">
                    Avançado (parâmetros do motor — somente leitura)
                  </summary>
                  <pre className="mt-2 max-h-52 overflow-auto rounded-lg bg-surface p-2 font-mono text-[11px] text-muted">
                    {JSON.stringify(DEFAULT_GRAVITUS_PARAMS, null, 2)}
                  </pre>
                </details>
              </div>
            )}

            {activeSection === 'nuvem' && (
              <FormSection title="Dados e Sincronização (Google Drive appDataFolder)">
                <div className="space-y-4 rounded-xl bg-surface-secondary p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        {driveStatus === 'synced'
                          ? 'Sincronizado na sua conta Google'
                          : driveStatus === 'syncing'
                            ? 'Sincronizando com Google Drive…'
                            : driveStatus === 'offline'
                              ? 'Offline (cache local ativo)'
                              : driveStatus === 'needs-reauth'
                                ? 'Permissão Google necessária'
                                : driveStatus === 'error'
                                  ? 'Erro na sincronização'
                                  : 'Aguardando sincronização'}
                      </p>
                      <p className="text-xs text-muted">
                        {userEmail ? `Conta: ${userEmail}` : 'Workspace local'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        isPending={driveStatus === 'syncing'}
                        isDisabled={driveStatus === 'syncing'}
                        onPress={() => {
                          triggerSyncNow();
                          onSyncNow?.();
                        }}
                        className="gap-1.5 rounded-xl"
                      >
                        <RefreshCw size={14} />
                        <span>Sincronizar agora</span>
                      </Button>
                      {onExportCloudData && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onPress={() => onExportCloudData(exportIncludeCreds)}
                          className="rounded-xl"
                        >
                          Exportar meus dados (JSON)
                        </Button>
                      )}
                    </div>
                  </div>

                  {onExportCloudData && (
                    <div className="space-y-1.5 rounded-xl border border-separator bg-surface px-3 py-2">
                      <Switch isSelected={exportIncludeCreds} onChange={setExportIncludeCreds}>
                        <Switch.Control>
                          <Switch.Thumb />
                        </Switch.Control>
                        <Switch.Content>
                          <Label className="text-xs">Incluir credenciais no arquivo exportado</Label>
                        </Switch.Content>
                      </Switch>
                      {exportIncludeCreds && (
                        <p className="text-[11px] text-warning">
                          Atenção: o JSON conterá tokens e segredos de integração. Guarde-o em local seguro.
                        </p>
                      )}
                    </div>
                  )}

                  {driveStatus === 'error' && driveLastError && (
                    <Alert status="danger" className="rounded-xl">
                      <Alert.Indicator />
                      <Alert.Content>
                        <Alert.Description className="text-xs">
                          {driveLastError}
                        </Alert.Description>
                      </Alert.Content>
                    </Alert>
                  )}

                  {/* Per-domain sync status */}
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['ratio.json', 'Ratio'],
                        ['notes.json', 'Notas'],
                        ['focus.json', 'Foco'],
                        ['alarms.json', 'Alarmes'],
                        ['finance.json', 'Finanças'],
                        ['mood.json', 'Humor'],
                        ['settings.json', 'Configurações'],
                      ] as [CloudDomainName, string][]
                    ).map(([key, label]) => {
                      const ts = domainSyncTimes[key];
                      const timeStr = ts
                        ? new Date(ts).toLocaleTimeString('pt-BR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'pendente';
                      return (
                        <Chip key={key} size="sm" variant="soft" className="bg-surface text-xs">
                          {label}: {timeStr}
                        </Chip>
                      );
                    })}
                  </div>

                  {cloudStatus === 'setup-needed' && cloudError && (
                    <Alert status="danger" className="rounded-xl">
                      <Alert.Indicator />
                      <Alert.Content>
                        <Alert.Description className="text-xs">
                          Detalhe: {cloudError}
                        </Alert.Description>
                      </Alert.Content>
                    </Alert>
                  )}

                  <Separator />

                  <div className="flex flex-wrap items-center gap-2">
                    {onDeleteCloudData && (
                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        isDisabled={cloudActionPending}
                        onPress={() => setConfirmDeleteDriveOpen(true)}
                        className="rounded-xl"
                      >
                        Apagar meus dados na nuvem
                      </Button>
                    )}
                    {onDeleteSupabaseCopy && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        isDisabled={!migratedFromSupabase || cloudActionPending}
                        onPress={() => setConfirmDeleteSupaOpen(true)}
                        className="rounded-xl"
                      >
                        Remover cópia antiga do servidor
                      </Button>
                    )}
                  </div>

                  <p className="text-[11px] leading-relaxed text-muted">
                    Para remover também diretamente pelo Google: acesse{' '}
                    <strong>Google Drive → Configurações → Gerenciar apps → &quot;Excluir dados ocultos do app&quot;</strong>.
                  </p>
                </div>
              </FormSection>
            )}

            {activeSection === 'sobre' && (
              <FormSection title="Sobre e Legal">
                <div className="space-y-3 rounded-2xl border border-border bg-surface-secondary/50 p-4">
                  <p className="text-sm font-semibold text-foreground">Impluvium</p>
                  <p className="text-xs text-muted">
                    Organizador pessoal integrado com Ratio, Google Calendar (RA - Ratio), Gmail, Drive e Open Finance.
                  </p>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <Link href="/privacidade" className="text-accent hover:underline">
                      Política de Privacidade
                    </Link>
                    <Link href="/termos" className="text-accent hover:underline">
                      Termos de Serviço
                    </Link>
                  </div>
                </div>
              </FormSection>
            )}
            </div>
          </form>
        </div>
      </div>

      <ConfirmDialog
        isOpen={Boolean(removingAccount)}
        onOpenChange={(next) => {
          if (!next) setRemovingAccountId(null);
        }}
        title="Desconectar conta Google?"
        message={
          removingAccount
            ? `A conta ${removingAccount.email} será removida do Impluvium.`
            : ''
        }
        confirmLabel="Desconectar"
        variant="danger"
        onConfirm={() => {
          if (removingAccount && onRemoveGoogleAccount) {
            onRemoveGoogleAccount(removingAccount.id);
          }
          setRemovingAccountId(null);
        }}
      />

      <ConfirmDialog
        isOpen={confirmDeleteDriveOpen}
        onOpenChange={setConfirmDeleteDriveOpen}
        title="Apagar dados na nuvem?"
        message="Todos os arquivos ocultos do Impluvium no appDataFolder do seu Google Drive serão excluídos."
        confirmLabel="Apagar tudo"
        variant="danger"
        isPending={cloudActionPending}
        onConfirm={async () => {
          if (!onDeleteCloudData) return;
          setCloudActionPending(true);
          try {
            await onDeleteCloudData();
          } finally {
            setCloudActionPending(false);
          }
        }}
      />

      <ConfirmDialog
        isOpen={confirmDeleteSupaOpen}
        onOpenChange={setConfirmDeleteSupaOpen}
        title="Remover cópia antiga do servidor?"
        message="Os registros antigos de notas, filtros, preferências e conexões serão removidos do Supabase. Seus tokens Google permanecem."
        confirmLabel="Remover cópia"
        variant="danger"
        isPending={cloudActionPending}
        onConfirm={async () => {
          if (!onDeleteSupabaseCopy) return;
          setCloudActionPending(true);
          try {
            await onDeleteSupabaseCopy();
          } finally {
            setCloudActionPending(false);
          }
        }}
      />

      <ConfirmDialog
        isOpen={confirmRevokePluggyOpen}
        onOpenChange={setConfirmRevokePluggyOpen}
        title="Revogar conexão Pluggy?"
        message="Seu Client ID e Client Secret serão apagados do banco e do cache do servidor. Você poderá configurar novas credenciais quando quiser."
        confirmLabel="Revogar conexão"
        variant="danger"
        isPending={pluggyRevoking}
        onConfirm={async () => {
          setPluggyRevoking(true);
          setPluggyTestStatus(null);
          try {
            await revokePluggyCredentialsSecure();
            setHasSavedPluggySecret(false);
            setEditingPluggyCreds(false);
            setShowPluggySecret(false);
            setDraft((prev) => ({
              ...prev,
              pluggyClientId: '',
              pluggyClientSecret: '',
            }));
            onSaveSettings({
              ...draft,
              pluggyClientId: '',
              pluggyClientSecret: '',
            });
            setPluggyTestStatus({
              ok: true,
              text: 'Conexão revogada e credenciais removidas do banco com sucesso.',
            });
          } catch (err) {
            setPluggyTestStatus({
              ok: false,
              text:
                err instanceof Error
                  ? err.message
                  : 'Erro ao revogar credenciais Pluggy.',
            });
          } finally {
            setPluggyRevoking(false);
            setConfirmRevokePluggyOpen(false);
          }
        }}
      />
    </>
  );
}
