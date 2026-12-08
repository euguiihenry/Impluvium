import { useEffect, useRef, useState } from 'react';
import { Cloud, CheckSquare, Landmark, LogOut, Palette, RefreshCw, X } from 'lucide-react';
import { useModalDialog } from '../hooks/useModalDialog';
import { testPluggyCredentials } from '../lib/pluggy';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface AppSettings {
  googleClientId: string;
  todoistToken: string;
  todoistProjectId: string;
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
  onSyncTodoist?: (token: string) => Promise<void>;
  onLogoff: () => void;
}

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
  onSyncTodoist,
  onLogoff,
}: SettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [todoistTesting, setTodoistTesting] = useState(false);
  const [pluggyTesting, setPluggyTesting] = useState(false);
  const [pluggyTestStatus, setPluggyTestStatus] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  useEffect(() => {
    setDraft(settings);
    setPluggyTestStatus(null);
  }, [settings, open]);

  useModalDialog(dialogRef, open, onClose);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings(draft);
    dialogRef.current?.close();
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="settings-dialog-title"
    >
      <form className="dialog-inner" onSubmit={handleSave}>
        <div className="dialog-header">
          <h1 id="settings-dialog-title">Configurações &amp; Preferências</h1>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => dialogRef.current?.close()}
            aria-label="Fechar configurações"
          >
            <X size={18} />
          </button>
        </div>

        {/* Todoist Integration */}
        <section className="dialog-section">
          <h2>
            <CheckSquare size={17} /> Integração Todoist (Ratio)
          </h2>
          <div className="field">
            <label htmlFor="todoist-api-token">API Token do Todoist</label>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <input
                id="todoist-api-token"
                name="todoistToken"
                type="password"
                className="text-input"
                placeholder="Cole seu API Token do Todoist"
                value={draft.todoistToken}
                onChange={(e) => setDraft({ ...draft, todoistToken: e.target.value })}
              />
              {onSyncTodoist && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!draft.todoistToken.trim() || todoistTesting}
                  onClick={() => {
                    setTodoistTesting(true);
                    void onSyncTodoist(draft.todoistToken.trim()).finally(() =>
                      setTodoistTesting(false)
                    );
                  }}
                >
                  <RefreshCw size={14} /> {todoistTesting ? 'Sincronizando...' : 'Importar'}
                </button>
              )}
            </div>
          </div>
          <span className="hint-text">
            Encontre em Todoist → Configurações → Integrações → Desenvolvedor. Salvo na sua conta Supabase para importar labels e sincronizar tarefas do Ratio.
          </span>
        </section>

        {/* Pluggy / Open Finance Integration */}
        <section className="dialog-section">
          <h2>
            <Landmark size={17} /> Open Finance (Meu Pluggy)
          </h2>
          <div className="field">
            <label htmlFor="pluggy-client-id">Pluggy Client ID</label>
            <input
              id="pluggy-client-id"
              name="pluggyClientId"
              type="text"
              className="text-input"
              placeholder="Cole seu Client ID do Meu Pluggy"
              value={draft.pluggyClientId}
              onChange={(e) => {
                setPluggyTestStatus(null);
                setDraft({ ...draft, pluggyClientId: e.target.value });
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="pluggy-client-secret">Pluggy Client Secret</label>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <input
                id="pluggy-client-secret"
                name="pluggyClientSecret"
                type="password"
                className="text-input"
                placeholder="Cole seu Client Secret do Meu Pluggy"
                value={draft.pluggyClientSecret}
                onChange={(e) => {
                  setPluggyTestStatus(null);
                  setDraft({ ...draft, pluggyClientSecret: e.target.value });
                }}
              />
              <button
                type="button"
                className="btn btn-sm"
                disabled={
                  !draft.pluggyClientId.trim() ||
                  !draft.pluggyClientSecret.trim() ||
                  pluggyTesting
                }
                onClick={() => {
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
              >
                <RefreshCw size={14} /> {pluggyTesting ? 'Testando...' : 'Testar'}
              </button>
            </div>
          </div>
          {pluggyTestStatus && (
            <span
              className="hint-text"
              style={{
                color: pluggyTestStatus.ok ? 'var(--tier-low)' : 'var(--tier-critical)',
                fontWeight: 600,
              }}
            >
              {pluggyTestStatus.text}
            </span>
          )}
          <span className="hint-text">
            Cada usuário informa seu próprio Client ID e Client Secret (Meu Pluggy / Dashboard Pluggy). As credenciais e conexões Open Finance ficam salvas na sua conta Supabase.
          </span>
        </section>

        {/* Theme */}
        <section className="dialog-section">
          <h2>
            <Palette size={17} /> Aparência
          </h2>
          <fieldset className="fieldset-clean">
            <legend className="fieldset-legend">Esquema de cores</legend>
            <div className="pill-group">
              {(
                [
                  { id: 'system', label: 'Sistema (Auto)' },
                  { id: 'light', label: 'Claro' },
                  { id: 'dark', label: 'Escuro' },
                ] as const
              ).map((opt) => (
                <div className="pill-radio" key={opt.id}>
                  <input
                    type="radio"
                    id={`theme-${opt.id}`}
                    name="themePref"
                    checked={theme === opt.id}
                    onChange={() => onChangeTheme(opt.id)}
                  />
                  <label htmlFor={`theme-${opt.id}`}>{opt.label}</label>
                </div>
              ))}
            </div>
          </fieldset>
        </section>

        {/* Session / Logoff & Cloud Sync */}
        <section className="dialog-section">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
            <div>
              <strong style={{ fontSize: '0.88rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                <Cloud size={15} /> Sessão &amp; Nuvem Supabase
              </strong>
              <p className="hint-text" style={{ margin: '0.15rem 0 0' }}>
                {userEmail ? `Conectado como ${userEmail}` : 'Conta Google conectada'}
                {' • '}
                {cloudStatus === 'synced'
                  ? 'Sincronizado na nuvem'
                  : cloudStatus === 'syncing'
                    ? 'Sincronizando...'
                    : cloudStatus === 'setup-needed'
                      ? 'Execute supabase/schema.sql no SQL Editor para ativar o sync'
                      : 'Modo local'}
              </p>
              {cloudStatus === 'setup-needed' && cloudError && (
                <p className="hint-text" style={{ margin: '0.25rem 0 0', color: 'var(--danger)' }}>
                  Detalhe: {cloudError}
                </p>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              {onSyncNow && cloudStatus !== 'off' && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={onSyncNow}
                  disabled={cloudStatus === 'syncing'}
                >
                  <RefreshCw size={14} /> Sincronizar
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm"
                style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }}
                onClick={() => {
                  dialogRef.current?.close();
                  onLogoff();
                }}
              >
                <LogOut size={14} /> Sair (Logoff)
              </button>
            </div>
          </div>
        </section>

        <div className="dialog-footer">
          <button
            type="button"
            className="btn"
            onClick={() => dialogRef.current?.close()}
          >
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary">
            Salvar Preferências
          </button>
        </div>
      </form>
    </dialog>
  );
}
