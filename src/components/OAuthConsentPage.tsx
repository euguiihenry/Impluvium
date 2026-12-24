import { useMemo, useState } from 'react';
import { Button, Chip } from '@heroui/react';
import { AlertTriangle, CheckCircle2, Lock, ShieldCheck } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import {
  createOAuthAuthorizationCode,
  parseAndValidateOAuthParams,
} from '../lib/oauthClient';
import type { McpTokenScope } from '../lib/mcpTokens';

interface OAuthConsentPageProps {
  session: Session | null;
}

export function OAuthConsentPage({ session }: OAuthConsentPageProps) {
  const validation = useMemo(
    () =>
      parseAndValidateOAuthParams(
        typeof window !== 'undefined' ? window.location.search : ''
      ),
    []
  );

  const [scope, setScope] = useState<McpTokenScope>(
    validation.ok ? validation.params.scope : 'read_write'
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const userEmail = session?.user.email || 'Conta autenticada';

  const handleApprove = async () => {
    if (!validation.ok || !session) return;
    setSubmitting(true);
    setError(null);
    try {
      const { clientId, redirectUri, codeChallenge, state } = validation.params;
      const rawCode = await createOAuthAuthorizationCode({
        userId: session.user.id,
        clientId,
        redirectUri,
        codeChallenge,
        scope,
        label: `OAuth (${validation.targetHost})`,
      });
      const target = new URL(redirectUri);
      target.searchParams.set('code', rawCode);
      if (state) target.searchParams.set('state', state);
      window.location.assign(target.toString());
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível concluir a autorização OAuth.'
      );
      setSubmitting(false);
    }
  };

  const handleDeny = () => {
    if (!validation.ok) {
      window.location.assign('/');
      return;
    }
    const target = new URL(validation.params.redirectUri);
    target.searchParams.set('error', 'access_denied');
    if (validation.params.state) {
      target.searchParams.set('state', validation.params.state);
    }
    window.location.assign(target.toString());
  };

  if (!validation.ok) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background p-4">
        <section
          aria-labelledby="oauth-error-title"
          className="w-full max-w-md space-y-4 rounded-xl bg-surface p-5"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-danger/15 text-danger">
              <AlertTriangle size={20} />
            </div>
            <div>
              <h1 id="oauth-error-title" className="text-base font-semibold text-foreground">
                Solicitação de acesso bloqueada
              </h1>
              <p className="text-xs text-muted">Verificação de segurança OAuth 2.1</p>
            </div>
          </div>

          <p role="alert" className="rounded-lg bg-surface-secondary p-3 text-xs leading-relaxed text-foreground">
            {validation.reason}
          </p>

          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              variant="primary"
              onPress={() => window.location.assign('/')}
              className="rounded-lg font-medium"
            >
              Voltar para o Impluvium
            </Button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <section
        aria-labelledby="oauth-consent-title"
        className="w-full max-w-md space-y-5 rounded-xl bg-surface p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h1 id="oauth-consent-title" className="text-base font-semibold text-foreground">
                Autorizar conexão MCP
              </h1>
              <p className="text-xs text-muted">Impluvium • OAuth 2.1 + PKCE S256</p>
            </div>
          </div>
          <Chip size="sm" variant="soft" className="text-[11px]">
            {validation.targetHost}
          </Chip>
        </div>

        <div className="space-y-2 rounded-xl bg-surface-secondary p-3.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted">Destino de retorno</span>
            <code className="font-mono text-foreground">{validation.targetHost}</code>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted">Conta Impluvium</span>
            <span className="truncate font-medium text-foreground">{userEmail}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted">Proteção PKCE</span>
            <span className="inline-flex items-center gap-1 font-medium text-foreground">
              <Lock size={12} /> S256 verificado
            </span>
          </div>
        </div>

        <div className="space-y-2">
          <label
            htmlFor="oauth-scope-select"
            className="block text-xs font-semibold text-foreground"
          >
            Nível de permissão concedido
          </label>
          <select
            id="oauth-scope-select"
            name="oauth-scope-select"
            value={scope}
            onChange={(e) => setScope(e.target.value as McpTokenScope)}
            className="h-9 w-full rounded-lg border border-field-border bg-field px-3 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
          >
            <option value="read_write">
              Leitura e escrita (ler e criar/atualizar tarefas, notas, finanças e humor)
            </option>
            <option value="read">
              Somente leitura (consultar tarefas, notas, projetos, finanças e humor)
            </option>
          </select>
          <p className="text-[11px] leading-relaxed text-muted">
            O cliente receberá um token individual que você pode revogar a qualquer momento em{' '}
            <strong className="text-foreground">Configurações → Sincronização → Acesso MCP</strong>.
          </p>
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-danger/10 p-2.5 text-xs font-medium text-danger">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            isDisabled={submitting}
            onPress={handleDeny}
            className="rounded-lg font-medium"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            variant="primary"
            isPending={submitting}
            isDisabled={submitting}
            onPress={() => void handleApprove()}
            className="rounded-lg font-medium"
          >
            <CheckCircle2 size={14} />
            <span>Autorizar acesso</span>
          </Button>
        </div>
      </section>
    </main>
  );
}
