import { useEffect, useRef, useState } from 'react';
import { Calendar, CheckCircle2, KeyRound, Palette, RefreshCw, X } from 'lucide-react';
import { useModalDialog } from '../hooks/useModalDialog';
import type { TodoistProject } from '../lib/todoist';
import type { GoogleCalendarItem } from '../lib/googleCalendar';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface AppSettings {
  todoistToken: string;
  todoistProjectId: string;
  todoistAutoPush: boolean;
  googleClientId: string;
  googleCalendarName: string;
  googleCalendarId: string;
}

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  onSaveSettings: (next: AppSettings) => void;
  theme: ThemePreference;
  onChangeTheme: (next: ThemePreference) => void;
  todoistProjects: TodoistProject[];
  onTestTodoist: (token: string) => Promise<TodoistProject[]>;
  googleConnected: boolean;
  googleCalendarSummary: string | null;
  onConnectGoogleCalendar: (clientId: string, calendarName: string) => Promise<GoogleCalendarItem>;
}

export function SettingsDialog({
  open,
  onClose,
  settings,
  onSaveSettings,
  theme,
  onChangeTheme,
  todoistProjects,
  onTestTodoist,
  googleConnected,
  googleCalendarSummary,
  onConnectGoogleCalendar,
}: SettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [testingTodoist, setTestingTodoist] = useState(false);
  const [todoistStatus, setTodoistStatus] = useState<string | null>(null);
  const [connectingGoogle, setConnectingGoogle] = useState(false);
  const [googleStatus, setGoogleStatus] = useState<string | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings, open]);

  useModalDialog(dialogRef, open, onClose);

  const handleTestTodoist = async () => {
    setTestingTodoist(true);
    setTodoistStatus(null);
    try {
      const projects = await onTestTodoist(draft.todoistToken);
      setTodoistStatus(`Conectado! ${projects.length} projeto(s) encontrado(s).`);
      onSaveSettings(draft);
    } catch (err) {
      setTodoistStatus(err instanceof Error ? err.message : 'Erro ao conectar no Todoist.');
    } finally {
      setTestingTodoist(false);
    }
  };

  const handleConnectGoogle = async () => {
    setConnectingGoogle(true);
    setGoogleStatus(null);
    try {
      const cal = await onConnectGoogleCalendar(draft.googleClientId, draft.googleCalendarName);
      const updated = { ...draft, googleCalendarId: cal.id, googleCalendarName: cal.summary };
      setDraft(updated);
      onSaveSettings(updated);
      setGoogleStatus(`Calendário pronto: "${cal.summary}"`);
    } catch (err) {
      setGoogleStatus(err instanceof Error ? err.message : 'Erro ao conectar no Google Calendar.');
    } finally {
      setConnectingGoogle(false);
    }
  };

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
          <h1 id="settings-dialog-title">Integrações & Preferências</h1>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => dialogRef.current?.close()}
            aria-label="Fechar configurações"
          >
            <X size={18} />
          </button>
        </div>

        {/* Todoist */}
        <section className="dialog-section">
          <h2>
            <KeyRound size={17} /> Todoist (API v1)
          </h2>
          <div className="field">
            <label htmlFor="todoist-token">API Token do Todoist</label>
            <input
              id="todoist-token"
              name="todoistToken"
              type="password"
              className="text-input"
              placeholder="Cole seu API Token (Configurações -> Integrações -> Desenvolvedor)"
              value={draft.todoistToken}
              onChange={(e) => setDraft({ ...draft, todoistToken: e.target.value })}
              autoComplete="off"
            />
          </div>

          <div className="qty-stepper-row">
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleTestTodoist}
              disabled={testingTodoist || !draft.todoistToken.trim()}
            >
              <RefreshCw size={14} />
              {testingTodoist ? 'Conectando...' : 'Testar & Carregar Projetos'}
            </button>
            {todoistStatus && <span className="hint-text">{todoistStatus}</span>}
          </div>

          {todoistProjects.length > 0 && (
            <div className="field">
              <label htmlFor="todoist-project">Projeto padrão no Todoist</label>
              <select
                id="todoist-project"
                className="text-input"
                value={draft.todoistProjectId}
                onChange={(e) => setDraft({ ...draft, todoistProjectId: e.target.value })}
              >
                <option value="">Caixa de Entrada (Inbox)</option>
                {todoistProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <label className="ocr-toggle-label">
            <input
              type="checkbox"
              checked={draft.todoistAutoPush}
              onChange={(e) => setDraft({ ...draft, todoistAutoPush: e.target.checked })}
            />
            Enviar automaticamente para o Todoist ao criar tarefa aqui
          </label>
        </section>

        {/* Google Calendar */}
        <section className="dialog-section">
          <h2>
            <Calendar size={17} /> Google Calendar (Calendário Dedicado)
          </h2>
          <div className="field">
            <label htmlFor="google-client-id">Google OAuth Client ID (Web Application)</label>
            <input
              id="google-client-id"
              name="googleClientId"
              type="text"
              className="text-input"
              placeholder="123456789-xxxx.apps.googleusercontent.com"
              value={draft.googleClientId}
              onChange={(e) => setDraft({ ...draft, googleClientId: e.target.value })}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
            />
          </div>

          <div className="field">
            <label htmlFor="google-cal-name">Nome do novo calendário</label>
            <input
              id="google-cal-name"
              name="googleCalendarName"
              type="text"
              className="text-input"
              value={draft.googleCalendarName}
              onChange={(e) => setDraft({ ...draft, googleCalendarName: e.target.value })}
            />
          </div>

          <div className="qty-stepper-row">
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleConnectGoogle}
              disabled={connectingGoogle || !draft.googleClientId.trim()}
            >
              <CheckCircle2 size={14} />
              {connectingGoogle
                ? 'Autenticando...'
                : googleConnected
                  ? 'Reconectar / Garantir Calendário'
                  : 'Conectar & Criar Calendário'}
            </button>
            {(googleStatus || googleCalendarSummary) && (
              <span className="hint-text">
                {googleStatus || `Conectado: ${googleCalendarSummary}`}
              </span>
            )}
          </div>

          <details>
            <summary className="hint-text" style={{ cursor: 'pointer' }}>
              Como gerar seu Google OAuth Client ID (1 minuto)
            </summary>
            <ol className="hint-text" style={{ paddingInlineStart: '1.2rem', margin: '0.4rem 0 0' }}>
              <li>Acesse Google Cloud Console &gt; APIs e Serviços &gt; Biblioteca e ative a <strong>Google Calendar API</strong>.</li>
              <li>Em Credenciais &gt; Criar Credenciais &gt; <strong>ID do cliente OAuth (Aplicativo da Web)</strong>.</li>
              <li>Em <strong>Origens JavaScript autorizadas</strong>, adicione <code>{window.location.origin}</code>.</li>
              <li>Cole o Client ID acima e clique em <em>Conectar &amp; Criar Calendário</em>.</li>
            </ol>
          </details>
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
