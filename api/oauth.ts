/**
 * Impluvium MCP OAuth 2.1 + PKCE S256 Authorization Server endpoints:
 * - GET  ?action=protected-resource   (RFC 9728)
 * - GET  ?action=authorization-server (RFC 8414)
 * - POST ?action=register             (RFC 7591 Dynamic Client Registration)
 * - POST ?action=token                (RFC 6749 + RFC 7636 PKCE S256 exchange)
 */

import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  buildAuthorizationServerMetadata,
  buildProtectedResourceMetadata,
  computePkceS256Challenge,
  isAllowedRedirectUri,
  isValidCodeVerifier,
  sha256Hex,
} from './_oauthHelpers.js';

declare const process: { env: Record<string, string | undefined> };

const MAX_BODY_BYTES = 16 * 1024;

function getOrigin(req: IncomingMessage): string {
  const protoHeader = req.headers['x-forwarded-proto'];
  const proto = Array.isArray(protoHeader) ? protoHeader[0] : protoHeader || 'https';
  const hostHeader = req.headers['x-forwarded-host'] || req.headers.host;
  const host = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader || 'impluvium.vercel.app';
  return `${proto}://${host}`;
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

async function parseRequestBody(
  req: IncomingMessage & { body?: unknown }
): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  const contentLength = Number(req.headers['content-length'] ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    throw new Error('PAYLOAD_TOO_LARGE');
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) throw new Error('PAYLOAD_TOO_LARGE');
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};

  const ct = String(req.headers['content-type'] ?? '').toLowerCase();
  if (ct.includes('application/x-www-form-urlencoded')) {
    const params = new URLSearchParams(raw);
    const out: Record<string, string> = {};
    params.forEach((v, k) => {
      out[k] = v;
    });
    return out;
  }
  return JSON.parse(raw) as Record<string, unknown>;
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(payload));
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Accept');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const origin = getOrigin(req);
  const urlObj = new URL(req.url || '/', origin);
  const action = (urlObj.searchParams.get('action') || '').trim().toLowerCase();

  if (req.method === 'GET' && action === 'protected-resource') {
    sendJson(res, 200, buildProtectedResourceMetadata(origin));
    return;
  }

  if (req.method === 'GET' && action === 'authorization-server') {
    sendJson(res, 200, buildAuthorizationServerMetadata(origin));
    return;
  }

  if (req.method === 'POST' && action === 'register') {
    try {
      const body = await parseRequestBody(req);
      const redirectUris = Array.isArray(body.redirect_uris)
        ? body.redirect_uris.map((u) => String(u).trim()).filter(Boolean)
        : [];
      if (redirectUris.length === 0 || !redirectUris.every(isAllowedRedirectUri)) {
        sendJson(res, 400, {
          error: 'invalid_redirect_uri',
          error_description: 'redirect_uris ausente ou não permitido.',
        });
        return;
      }
      const clientName =
        typeof body.client_name === 'string' && body.client_name.trim()
          ? body.client_name.trim().slice(0, 80)
          : 'MCP Client';
      const clientId = `imp_client_${crypto.randomBytes(12).toString('hex')}`;
      sendJson(res, 201, {
        client_id: clientId,
        client_name: clientName,
        redirect_uris: redirectUris,
        grant_types: ['authorization_code'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      });
      return;
    } catch (err) {
      if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
        sendJson(res, 413, { error: 'invalid_request' });
        return;
      }
      sendJson(res, 400, { error: 'invalid_client_metadata' });
      return;
    }
  }

  if (req.method === 'POST' && action === 'token') {
    try {
      const body = await parseRequestBody(req);
      const grantType = String(body.grant_type ?? '').trim();
      const code = String(body.code ?? '').trim();
      const redirectUri = String(body.redirect_uri ?? '').trim();
      const codeVerifier = String(body.code_verifier ?? '').trim();

      // Support client_id in body OR HTTP Basic Authorization header
      let clientId = String(body.client_id ?? '').trim();
      if (!clientId && req.headers.authorization?.toLowerCase().startsWith('basic ')) {
        const decoded = Buffer.from(req.headers.authorization.slice(6).trim(), 'base64').toString('utf8');
        const colonIdx = decoded.indexOf(':');
        if (colonIdx > 0) clientId = decodeURIComponent(decoded.slice(0, colonIdx));
      }

      if (grantType !== 'authorization_code') {
        sendJson(res, 400, { error: 'unsupported_grant_type' });
        return;
      }
      if (!code || !clientId || !redirectUri || !isValidCodeVerifier(codeVerifier)) {
        sendJson(res, 400, {
          error: 'invalid_request',
          error_description: 'Parâmetros OAuth/PKCE inválidos.',
        });
        return;
      }
      if (!isAllowedRedirectUri(redirectUri)) {
        sendJson(res, 400, { error: 'invalid_grant' });
        return;
      }

      const cfg = getSupabaseConfig();
      if (!cfg) {
        sendJson(res, 500, { error: 'server_error' });
        return;
      }

      const codeHash = sha256Hex(code);
      const expectedChallenge = computePkceS256Challenge(codeVerifier);
      const rawToken = `imp_mcp_${crypto.randomBytes(32).toString('hex')}`;
      const newTokenHash = sha256Hex(rawToken);
      const newTokenPrefix = rawToken.slice(0, 14);

      const rpcRes = await fetch(`${cfg.url}/rest/v1/rpc/consume_mcp_oauth_code`, {
        method: 'POST',
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          p_code_hash: codeHash,
          p_client_id: clientId,
          p_redirect_uri: redirectUri,
          p_code_challenge: expectedChallenge,
          p_new_token_hash: newTokenHash,
          p_new_token_prefix: newTokenPrefix,
        }),
      });

      if (!rpcRes.ok) {
        sendJson(res, 500, { error: 'server_error' });
        return;
      }

      const rows = (await rpcRes.json()) as Array<{ user_id: string; scope: string }>;
      if (!Array.isArray(rows) || rows.length === 0) {
        sendJson(res, 400, {
          error: 'invalid_grant',
          error_description: 'Código inválido, expirado ou PKCE não confere.',
        });
        return;
      }

      sendJson(res, 200, {
        access_token: rawToken,
        token_type: 'Bearer',
        scope: rows[0].scope,
      });
      return;
    } catch (err) {
      if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
        sendJson(res, 413, { error: 'invalid_request' });
        return;
      }
      sendJson(res, 500, { error: 'server_error' });
      return;
    }
  }

  sendJson(res, 404, { error: 'not_found' });
}
