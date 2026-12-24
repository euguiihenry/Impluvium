/**
 * Client-side repository for Impluvium MCP Personal Access Tokens (PAT).
 * Generates `imp_mcp_<64-hex>` tokens using Web Crypto and persists ONLY their SHA-256 hash in Supabase.
 */

import { supabase } from './supabase';

export type McpTokenScope = 'read' | 'read_write';

export interface McpTokenRecord {
  id: string;
  label: string;
  token_prefix: string;
  scope: McpTokenScope;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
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

export async function listMcpTokens(): Promise<McpTokenRecord[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('mcp_tokens')
    .select('id, label, token_prefix, scope, last_used_at, revoked_at, created_at')
    .is('revoked_at', null)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as McpTokenRecord[];
}

export async function createMcpToken(
  label: string,
  scope: McpTokenScope
): Promise<{ rawToken: string; record: McpTokenRecord }> {
  if (!supabase) throw new Error('Supabase não configurado.');
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user?.id;
  if (!userId) throw new Error('Faça login para gerar um token MCP.');

  const cleanLabel = label.trim() || 'Cliente MCP';
  const rand = new Uint8Array(32);
  crypto.getRandomValues(rand);
  const rawToken = `imp_mcp_${bytesToHex(rand)}`;
  const tokenHash = await sha256Hex(rawToken);
  const tokenPrefix = rawToken.slice(0, 14);

  const { data, error } = await supabase
    .from('mcp_tokens')
    .insert({
      user_id: userId,
      label: cleanLabel,
      token_hash: tokenHash,
      token_prefix: tokenPrefix,
      scope,
    })
    .select('id, label, token_prefix, scope, last_used_at, revoked_at, created_at')
    .single();

  if (error) throw error;
  return { rawToken, record: data as McpTokenRecord };
}

export async function revokeMcpToken(id: string): Promise<void> {
  if (!supabase) throw new Error('Supabase não configurado.');
  const { error } = await supabase
    .from('mcp_tokens')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}
