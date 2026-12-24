import { useCallback, useEffect, useState } from 'react';
import { Button, Chip } from '@heroui/react';
import { Check, Copy, KeyRound, Trash2 } from 'lucide-react';
import { FormSection } from './dialogs/FormSection';
import {
  createMcpToken,
  listMcpTokens,
  revokeMcpToken,
  type McpTokenRecord,
  type McpTokenScope,
} from '../lib/mcpTokens';

export function McpAccessSection() {
  const [tokens, setTokens] = useState<McpTokenRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [label, setLabel] = useState('');
  const [scope, setScope] = useState<McpTokenScope>('read_write');
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<'token' | 'config' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadTokens = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listMcpTokens();
      setTokens(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao carregar tokens MCP.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTokens();
  }, [loadTokens]);

  const handleCreate = async () => {
    setCreating(true);
    setError(null);
    try {
      const { rawToken, record } = await createMcpToken(label || 'Antigravity / Gemini', scope);
      setRevealedToken(rawToken);
      setLabel('');
      setTokens((prev) => [record, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao gerar token MCP.');
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    setError(null);
    try {
      await revokeMcpToken(id);
      setTokens((prev) => prev.filter((t) => t.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao revogar token MCP.');
    }
  };

  const endpointUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/mcp`
      : 'https://impluvium.vercel.app/api/mcp';

  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        impluvium: {
          serverUrl: endpointUrl,
          headers: {
            Authorization: `Bearer ${revealedToken ?? '<SEU_TOKEN_MCP>'}`,
          },
        },
      },
    },
    null,
    2
  );

  const copyText = async (text: string, field: 'token' | 'config') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <FormSection title="Acesso MCP (Gemini / Antigravity)">
      <div className="space-y-4 rounded-xl bg-surface-secondary p-4">
        <p className="text-xs leading-relaxed text-muted">
          Conecte o Gemini ou outro cliente MCP diretamente ao seu Impluvium ({' '}
          <code className="text-foreground">{endpointUrl}</code> ). Apenas o hash SHA-256 do token
          é salvo no servidor — o valor completo aparece uma única vez na criação.
        </p>

        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="mcp-token-label"
            name="mcp-token-label"
            type="text"
            aria-label="Nome do token MCP"
            placeholder="Ex.: Antigravity PC, Gemini Celular…"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="h-9 flex-1 rounded-lg border border-field-border bg-field px-3 text-xs text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
          />
          <select
            id="mcp-token-scope"
            name="mcp-token-scope"
            aria-label="Permissão do token MCP"
            value={scope}
            onChange={(e) => setScope(e.target.value as McpTokenScope)}
            className="h-9 rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground"
          >
            <option value="read_write">Leitura e escrita</option>
            <option value="read">Somente leitura</option>
          </select>
          <Button
            type="button"
            size="sm"
            variant="primary"
            isPending={creating}
            isDisabled={creating}
            onPress={() => void handleCreate()}
            className="h-9 rounded-lg font-medium"
          >
            <KeyRound size={14} />
            <span>Gerar token</span>
          </Button>
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-danger">
            {error}
          </p>
        )}

        {revealedToken && (
          <div className="space-y-2 rounded-xl bg-surface p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">
                Token criado (copie agora — não será exibido novamente)
              </span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onPress={() => void copyText(revealedToken, 'token')}
                className="h-7 rounded-lg text-xs"
              >
                {copiedField === 'token' ? <Check size={12} /> : <Copy size={12} />}
                <span>{copiedField === 'token' ? 'Copiado' : 'Copiar token'}</span>
              </Button>
            </div>
            <code className="block break-all rounded-lg bg-surface-secondary p-2 font-mono text-[11px] text-foreground">
              {revealedToken}
            </code>
            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-muted">Configuração JSON para cliente MCP:</span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onPress={() => void copyText(mcpSnippet, 'config')}
                className="h-7 rounded-lg text-xs"
              >
                {copiedField === 'config' ? <Check size={12} /> : <Copy size={12} />}
                <span>{copiedField === 'config' ? 'JSON copiado' : 'Copiar JSON'}</span>
              </Button>
            </div>
            <pre className="max-h-36 overflow-auto rounded-lg bg-surface-secondary p-2 font-mono text-[11px] text-muted">
              {mcpSnippet}
            </pre>
          </div>
        )}

        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-foreground">
            Tokens ativos ({loading ? '…' : tokens.length})
          </p>
          {tokens.length === 0 && !loading ? (
            <p className="text-xs text-muted">Nenhum token MCP ativo.</p>
          ) : (
            <ul className="divide-y divide-separator rounded-xl bg-surface">
              {tokens.map((tok) => (
                <li
                  key={tok.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-foreground">{tok.label}</span>
                      <Chip size="sm" variant="soft" className="text-[10px]">
                        {tok.scope === 'read_write' ? 'Leitura + Escrita' : 'Somente leitura'}
                      </Chip>
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-muted">
                      {tok.token_prefix}…{' '}
                      {tok.last_used_at
                        ? `• Último uso: ${new Date(tok.last_used_at).toLocaleString('pt-BR')}`
                        : '• Nunca usado'}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-label={`Revogar token ${tok.label}`}
                    onPress={() => void handleRevoke(tok.id)}
                    className="h-8 rounded-lg text-danger hover:bg-danger/10"
                  >
                    <Trash2 size={13} />
                    <span>Revogar</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </FormSection>
  );
}
