import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { decryptSecret } from './_crypto.js';
import { createGoogleDriveMcpClient } from './_mcpDrive.js';
import { registerImpluviumMcpTools, type McpScope } from './_mcpTools.js';

declare const process: { env: Record<string, string | undefined> };

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const MAX_BODY_BYTES = 64 * 1024;

interface ResolvedMcpToken {
  user_id: string;
  scope: McpScope;
  google_account_id: string;
  google_email: string;
  encrypted_refresh_token: string;
}

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const key = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();
  if (!url || !key) return null;
  return { url, key };
}

function readBearerToken(req: IncomingMessage): string {
  const raw = req.headers.authorization;
  const header = Array.isArray(raw) ? raw[0] ?? '' : raw ?? '';
  if (!header.toLowerCase().startsWith('bearer ')) return '';
  return header.slice(7).trim();
}

async function resolveMcpTokenFromSupabase(rawToken: string): Promise<ResolvedMcpToken | null> {
  const cfg = getSupabaseConfig();
  if (!cfg) throw new Error('Supabase não configurado no servidor.');
  const tokenHash = crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');

  const res = await fetch(`${cfg.url}/rest/v1/rpc/resolve_mcp_token`, {
    method: 'POST',
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${cfg.key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_token_hash: tokenHash }),
  });

  if (!res.ok) {
    throw new Error(`Falha ao validar token MCP (${res.status}).`);
  }
  const rows = (await res.json()) as ResolvedMcpToken[];
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function exchangeRefreshTokenForAccessToken(encryptedRefreshToken: string): Promise<string> {
  const clientId = (process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) {
    throw new Error('Credenciais OAuth Google ausentes no servidor.');
  }
  const refreshToken = decryptSecret(encryptedRefreshToken);
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }).toString(),
  });
  if (!res.ok) {
    throw new Error(`Falha ao renovar acesso ao Google Drive (${res.status}).`);
  }
  const json = (await res.json()) as { access_token?: string };
  if (!json.access_token) {
    throw new Error('Google não retornou access_token válido.');
  }
  return json.access_token;
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Accept, Mcp-Session-Id');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Method Not Allowed. Use POST for MCP Streamable HTTP.' }));
    return;
  }

  const contentLength = Number(req.headers['content-length'] ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    res.statusCode = 413;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Payload excede o limite máximo de 64 KB.' }));
    return;
  }

  const protoHeader = req.headers['x-forwarded-proto'];
  const proto = Array.isArray(protoHeader) ? protoHeader[0] : protoHeader || 'https';
  const hostHeader = req.headers['x-forwarded-host'] || req.headers.host;
  const host = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader || 'impluvium.vercel.app';
  const resourceMetadataUrl = `${proto}://${host}/.well-known/oauth-protected-resource`;

  try {
    const rawToken = readBearerToken(req);
    if (!rawToken || !rawToken.startsWith('imp_mcp_')) {
      res.statusCode = 401;
      res.setHeader(
        'WWW-Authenticate',
        `Bearer resource_metadata="${resourceMetadataUrl}"`
      );
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Token MCP ausente ou inválido.' }));
      return;
    }

    const resolved = await resolveMcpTokenFromSupabase(rawToken);
    if (!resolved) {
      res.statusCode = 401;
      res.setHeader(
        'WWW-Authenticate',
        `Bearer error="invalid_token", resource_metadata="${resourceMetadataUrl}"`
      );
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Token MCP inválido, revogado ou sem conta Google vinculada.' }));
      return;
    }

    const accessToken = await exchangeRefreshTokenForAccessToken(resolved.encrypted_refresh_token);
    const drive = createGoogleDriveMcpClient(accessToken);

    const server = new McpServer({
      name: 'impluvium',
      version: '5.0.0',
    });
    registerImpluviumMcpTools(server, drive, resolved.scope);

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch {
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Erro interno no servidor MCP.' }));
    }
  }
}
