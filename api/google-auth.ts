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
      if (tok) return tok;
    }
  }

  if (email) {
    const resByEmail = await fetch(
      `${cfg.url}/rest/v1/google_calendar_accounts?user_id=eq.${encodeURIComponent(
        userId
      )}&email=ilike.${encodeURIComponent(email.trim())}&select=refresh_token`,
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
      if (tok) return tok;
    }
  }

  return null;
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
        return res.status(400).json({
          error:
            tokData.error_description ||
            tokData.error ||
            'Falha ao trocar código OAuth no Google.',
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
      const accountEmail = String(body.email || '').trim();
      const bodyRefresh = String(body.refreshToken || '').trim();
      const savedRefresh =
        accountId || accountEmail
          ? await loadAccountRefreshToken(user.id, accountId, jwt, accountEmail)
          : null;
      const refreshToken = savedRefresh || bodyRefresh;

      if (!refreshToken) {
        return res.status(404).json({
          error: 'Refresh token não encontrado para esta conta.',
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
        return res.status(400).json({
          error:
            tokData.error_description ||
            tokData.error ||
            'Falha ao renovar token do Google.',
        });
      }

      return res.status(200).json({
        accessToken: tokData.access_token,
        expiresAt: Date.now() + Number(tokData.expires_in || 3600) * 1000,
        ...(tokData.refresh_token ? { refreshToken: tokData.refresh_token } : {}),
      });
    }

    return res.status(400).json({ error: 'Ação inválida.' });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Erro interno no servidor.',
    });
  }
}
