/**
 * Client-side OAuth 2.1 + PKCE S256 consent helpers for the Impluvium MCP Server.
 * Generates single-use authorization codes using Web Crypto and persists ONLY their SHA-256 hash.
 */

import { supabase } from './supabase';
import type { McpTokenScope } from './mcpTokens';

const ALLOWED_REDIRECT_HOST_PATTERNS: RegExp[] = [
  /^gemini\.google\.com$/i,
  /^[a-z0-9-]+\.google\.com$/i,
  /^[a-z0-9-]+\.cloud\.google\.com$/i,
  /^[a-z0-9-]+\.googleusercontent\.com$/i,
  /^claude\.ai$/i,
  /^chatgpt\.com$/i,
  /^vscode\.dev$/i,
];

export const PENDING_OAUTH_STORAGE_KEY = 'impluvium_pending_oauth_authorize';

export interface ParsedOAuthAuthorizeParams {
  responseType: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  state: string;
  scope: McpTokenScope;
}

export type OAuthValidationResult =
  | { ok: true; params: ParsedOAuthAuthorizeParams; targetHost: string }
  | { ok: false; reason: string };

export function isAllowedOAuthRedirectUri(rawUri: string): boolean {
  if (!rawUri || rawUri.length > 1024) return false;
  let parsed: URL;
  try {
    parsed = new URL(rawUri);
  } catch {
    return false;
  }

  if (parsed.hash) return false;

  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1') {
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  }

  if (parsed.protocol !== 'https:') return false;
  return ALLOWED_REDIRECT_HOST_PATTERNS.some((re) => re.test(host));
}

export function parseAndValidateOAuthParams(search: string): OAuthValidationResult {
  const sp = new URLSearchParams(search);
  const responseType = (sp.get('response_type') || '').trim();
  const clientId = (sp.get('client_id') || '').trim();
  const redirectUri = (sp.get('redirect_uri') || '').trim();
  const codeChallenge = (sp.get('code_challenge') || '').trim();
  const codeChallengeMethod = (sp.get('code_challenge_method') || '').trim();
  const state = (sp.get('state') || '').trim();
  const rawScope = (sp.get('scope') || '').trim().toLowerCase();

  if (responseType !== 'code') {
    return {
      ok: false,
      reason: 'Tipo de resposta OAuth inválido (esperado response_type=code).',
    };
  }
  if (!clientId || clientId.length > 256) {
    return {
      ok: false,
      reason: 'Identificador de cliente (client_id) ausente ou inválido.',
    };
  }
  if (!isAllowedOAuthRedirectUri(redirectUri)) {
    return {
      ok: false,
      reason:
        'A URL de redirecionamento (redirect_uri) não pertence a um cliente MCP confiável e foi bloqueada por segurança.',
    };
  }
  if (codeChallengeMethod !== 'S256') {
    return {
      ok: false,
      reason: 'Método PKCE inválido. Apenas S256 é aceito pelo Impluvium.',
    };
  }
  if (!/^[A-Za-z0-9\-_]{43,128}$/.test(codeChallenge)) {
    return {
      ok: false,
      reason: 'Desafio PKCE (code_challenge) ausente ou malformado.',
    };
  }

  const scope: McpTokenScope = rawScope === 'read' ? 'read' : 'read_write';
  const targetHost = new URL(redirectUri).hostname;

  return {
    ok: true,
    targetHost,
    params: {
      responseType,
      clientId,
      redirectUri,
      codeChallenge,
      codeChallengeMethod,
      state,
      scope,
    },
  };
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

export async function createOAuthAuthorizationCode(input: {
  userId: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  scope: McpTokenScope;
  label: string;
}): Promise<string> {
  if (!supabase) throw new Error('Supabase não configurado.');

  const rand = new Uint8Array(32);
  crypto.getRandomValues(rand);
  const rawCode = bytesToHex(rand);
  const codeHash = await sha256Hex(rawCode);
  const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();

  // Note: authenticated role has INSERT-only privilege on mcp_oauth_codes (no .select() here).
  const { error } = await supabase.from('mcp_oauth_codes').insert({
    code_hash: codeHash,
    user_id: input.userId,
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    code_challenge: input.codeChallenge,
    scope: input.scope,
    label: input.label.trim().slice(0, 80) || 'Cliente MCP OAuth',
    expires_at: expiresAt,
  });

  if (error) throw error;
  return rawCode;
}
