import { decryptSecret, encryptSecret } from './_crypto.js';

declare const process: { env: Record<string, string | undefined> };

interface ApiRequest {
  body?: unknown;
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  [Symbol.asyncIterator](): AsyncIterator<Uint8Array | string>;
}

interface ApiResponse {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => ApiResponse;
  json: (data: unknown) => void;
}

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const MAX_BODY_BYTES = 32 * 1024;

function encryptRefreshToken(plaintext: string): string {
  return encryptSecret(plaintext);
}

function decryptRefreshToken(stored: string): string {
  return decryptSecret(stored);
}

function readHeader(req: ApiRequest, name: string): string {
  const raw = req.headers[name.toLowerCase()];
  if (Array.isArray(raw)) return raw[0] ?? '';
  return raw ?? '';
}

async function readJsonBody(req: ApiRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  const decoder = new TextDecoder();
  let text = '';
  let totalBytes = 0;
  for await (const chunk of req) {
    totalBytes += typeof chunk === 'string' ? chunk.length : chunk.byteLength;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new Error('Payload excede o limite permitido.');
    }
    text += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
  }
  text = text.trim();
  if (!text) return {};
  return JSON.parse(text) as Record<string, unknown>;
}

function getSupabaseServerConfig(): { url: string; key: string } | null {
  const url = (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const key = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();
  return url && key ? { url, key } : null;
}

async function verifySupabaseUser(jwt: string): Promise<{ id: string } | null> {
  const cfg = getSupabaseServerConfig();
  if (!cfg || !jwt) return null;

  const res = await fetch(`${cfg.url}/auth/v1/user`, {
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${jwt}`,
    },
  });
  if (!res.ok) return null;
  const user = (await res.json()) as { id?: string };
  return user?.id ? { id: user.id } : null;
}

async function verifyBetaAllowedServer(jwt: string): Promise<boolean> {
  const cfg = getSupabaseServerConfig();
  if (!cfg || !jwt) return false;

  const res = await fetch(`${cfg.url}/rest/v1/rpc/is_current_user_beta_allowed`, {
    method: 'POST',
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${jwt}`,
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  if (!res.ok) return false;
  return (await res.json()) === true;
}

async function loadAccountRefreshToken(
  userId: string,
  accountId: string,
  jwt: string,
  email?: string
): Promise<string | null> {
  const cfg = getSupabaseServerConfig();
  if (!cfg || !jwt) return null;

  if (accountId) {
    const res = await fetch(
      `${cfg.url}/rest/v1/google_calendar_accounts?user_id=eq.${encodeURIComponent(
        userId
      )}&id=eq.${encodeURIComponent(accountId)}&select=refresh_token`,
      {
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${jwt}`,
        },
      }
    );
    if (res.ok) {
      const rows = (await res.json()) as Array<{ refresh_token?: string | null }>;
      const tok = (rows[0]?.refresh_token || '').trim();
      if (tok) return decryptRefreshToken(tok);
    }
  }

  if (email) {
    const normalizedEmail = email.trim().toLowerCase();
    const resByEmail = await fetch(
      `${cfg.url}/rest/v1/google_calendar_accounts?user_id=eq.${encodeURIComponent(
        userId
      )}&email=eq.${encodeURIComponent(normalizedEmail)}&select=refresh_token`,
      {
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${jwt}`,
        },
      }
    );
    if (resByEmail.ok) {
      const rows = (await resByEmail.json()) as Array<{ refresh_token?: string | null }>;
      const tok = (rows[0]?.refresh_token || '').trim();
      if (tok) return decryptRefreshToken(tok);
    }
  }

  return null;
}

async function saveAccountRefreshToken(
  userId: string,
  accountId: string,
  jwt: string,
  refreshToken: string,
  email?: string
): Promise<boolean> {
  const cfg = getSupabaseServerConfig();
  if (!cfg || !jwt || !refreshToken) return false;

  const encrypted = encryptRefreshToken(refreshToken);
  const query = accountId
    ? `user_id=eq.${encodeURIComponent(userId)}&id=eq.${encodeURIComponent(accountId)}`
    : email
      ? `user_id=eq.${encodeURIComponent(userId)}&email=eq.${encodeURIComponent(email.trim().toLowerCase())}`
      : '';
  if (!query) return false;

  const res = await fetch(`${cfg.url}/rest/v1/google_calendar_accounts?${query}`, {
    method: 'PATCH',
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${jwt}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({ refresh_token: encrypted }),
  });
  return res.ok;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const authHeader = readHeader(req, 'authorization');
    const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
    const user = await verifySupabaseUser(jwt);
    if (!user) {
      return res.status(401).json({ error: 'Sessão Supabase inválida.' });
    }

    const betaAllowed = await verifyBetaAllowedServer(jwt);
    if (!betaAllowed) {
      return res.status(403).json({ error: 'Conta não liberada no acesso Beta.' });
    }

    const clientId = (
      process.env.GOOGLE_CLIENT_ID ||
      process.env.VITE_GOOGLE_CLIENT_ID ||
      ''
    ).trim();
    const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
    if (!clientId || !clientSecret) {
      return res.status(501).json({
        error: 'GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET não configurados no servidor.',
      });
    }

    const body = await readJsonBody(req);
    const action = String(body.action || '');

    if (action === 'exchange') {
      const code = String(body.code || '').trim();
      if (!code) {
        return res.status(400).json({ error: 'Código OAuth obrigatório.' });
      }

      const params = new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: 'postmessage',
        grant_type: 'authorization_code',
      });

      const tokRes = await fetch(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      });
      const tokData = (await tokRes.json()) as {
        access_token?: string;
        expires_in?: number;
        refresh_token?: string;
        error?: string;
        error_description?: string;
      };
      if (!tokRes.ok || !tokData.access_token) {
        console.error('[google-auth] exchange failed', { status: tokRes.status, error: tokData.error });
        return res.status(400).json({
          code: 'OAUTH_EXCHANGE_FAILED',
          error: 'Falha ao autenticar com o Google. Tente novamente.',
        });
      }

      return res.status(200).json({
        accessToken: tokData.access_token,
        expiresAt: Date.now() + Number(tokData.expires_in || 3600) * 1000,
        refreshToken: tokData.refresh_token || undefined,
      });
    }

    if (action === 'refresh') {
      const accountId = String(body.accountId || '').trim();
      const accountEmail = String(body.email || '').trim().toLowerCase();
      if (!accountId && !accountEmail) {
        return res.status(400).json({
          code: 'ACCOUNT_REQUIRED',
          error: 'Informe a conta para renovar a sessão.',
        });
      }
      const refreshToken = await loadAccountRefreshToken(
        user.id,
        accountId,
        jwt,
        accountEmail
      );

      if (!refreshToken) {
        return res.status(401).json({
          code: 'REAUTH_REQUIRED',
          error: 'Sessão expirada. Faça login novamente na conta Google.',
        });
      }

      const params = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      });

      const tokRes = await fetch(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      });
      const tokData = (await tokRes.json()) as {
        access_token?: string;
        expires_in?: number;
        refresh_token?: string;
        error?: string;
        error_description?: string;
      };
      if (!tokRes.ok || !tokData.access_token) {
        console.error('[google-auth] refresh failed', { status: tokRes.status, error: tokData.error });
        return res.status(401).json({
          code: 'OAUTH_REFRESH_FAILED',
          error: 'Sessão Google expirada. Faça login novamente.',
        });
      }

      const nextExpiresAt = Date.now() + Number(tokData.expires_in || 3600) * 1000;
      const cfg = getSupabaseServerConfig();
      if (cfg && (accountId || accountEmail)) {
        const query = accountId
          ? `user_id=eq.${encodeURIComponent(user.id)}&id=eq.${encodeURIComponent(accountId)}`
          : `user_id=eq.${encodeURIComponent(user.id)}&email=eq.${encodeURIComponent(accountEmail)}`;
        await fetch(`${cfg.url}/rest/v1/google_calendar_accounts?${query}`, {
          method: 'PATCH',
          headers: {
            apikey: cfg.key,
            Authorization: `Bearer ${jwt}`,
            'Content-Type': 'application/json',
            Prefer: 'return=minimal',
          },
          body: JSON.stringify({
            // Never persist short-lived access_token in the database; reissue on demand from encrypted refresh_token.
            access_token: null,
            expires_at: nextExpiresAt,
            ...(tokData.refresh_token
              ? { refresh_token: encryptRefreshToken(tokData.refresh_token) }
              : {}),
          }),
        });
      }

      return res.status(200).json({
        accessToken: tokData.access_token,
        expiresAt: nextExpiresAt,
      });
    }

    if (action === 'store-refresh') {
      const accountId = String(body.accountId || '').trim();
      const accountEmail = String(body.email || '').trim();
      const refreshToken = String(body.refreshToken || '').trim();
      if (!refreshToken || (!accountId && !accountEmail)) {
        return res.status(400).json({
          error: 'accountId/email e refreshToken são obrigatórios.',
        });
      }
      const saved = await saveAccountRefreshToken(
        user.id,
        accountId,
        jwt,
        refreshToken,
        accountEmail
      );
      if (!saved) {
        return res.status(500).json({
          error: 'Falha ao salvar refresh token criptografado.',
        });
      }
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: 'Ação inválida.' });
  } catch (err) {
    console.error('[google-auth] unexpected error', err);
    return res.status(500).json({
      code: 'INTERNAL_ERROR',
      error: 'Erro interno no servidor.',
    });
  }
}
