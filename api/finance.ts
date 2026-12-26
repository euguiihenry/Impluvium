import { decryptSecret, encryptSecret, isEncryptedV1 } from './_crypto.js';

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

const PLUGGY_API_BASE = 'https://api.pluggy.ai';
const PLUGGY_REQUESTED_PRODUCTS = ['ACCOUNTS', 'CREDIT_CARDS', 'INVESTMENTS'];
const MAX_BODY_BYTES = 64 * 1024;
const MAX_ITEM_IDS_PER_REQUEST = 10;

const serverApiKeyCache = new Map<string, { apiKey: string; expiresAt: number }>();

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
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();
  return url && key ? { url, key } : null;
}

async function loadUserOwnedItemIds(
  userId: string,
  jwt: string
): Promise<Set<string>> {
  const cfg = getSupabaseServerConfig();
  if (!cfg || !jwt) return new Set();

  const res = await fetch(
    `${cfg.url}/rest/v1/open_finance_connections?user_id=eq.${encodeURIComponent(
      userId
    )}&select=item_id`,
    {
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${jwt}`,
      },
    }
  );
  if (!res.ok) return new Set();
  const rows = (await res.json()) as Array<{ item_id?: string }>;
  return new Set(rows.map((r) => (r.item_id || '').trim()).filter(Boolean));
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
  const allowed = (await res.json()) as boolean;
  return allowed === true;
}

async function loadUserPluggyPrefs(
  userId: string,
  jwt: string
): Promise<{ clientId: string; clientSecret: string } | null> {
  const supabaseUrl = (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const supabaseKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();

  if (!supabaseUrl || !supabaseKey || !jwt) return null;

  const res = await fetch(
    `${supabaseUrl}/rest/v1/user_preferences?user_id=eq.${encodeURIComponent(
      userId
    )}&select=pluggy_client_id,pluggy_client_secret`,
    {
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${jwt}`,
      },
    }
  );
  if (!res.ok) return null;
  const rows = (await res.json()) as Array<{
    pluggy_client_id?: string;
    pluggy_client_secret?: string;
  }>;
  const row = rows[0];
  const clientId = (row?.pluggy_client_id || '').trim();
  const rawSecret = (row?.pluggy_client_secret || '').trim();
  if (!clientId || !rawSecret) return null;
  if (!isEncryptedV1(rawSecret)) {
    // Reject legacy plaintext secrets once migrated; fail closed until rotated/re-saved.
    console.error('[finance] pluggy_client_secret legado em texto claro detectado; exige migração/rotação.');
    return null;
  }
  const clientSecret = decryptSecret(rawSecret);
  return { clientId, clientSecret };
}

async function getPluggyApiKey(
  clientId: string,
  clientSecret: string,
  forceRefresh = false
): Promise<string> {
  const key = `${clientId}:${clientSecret}`;
  const cached = serverApiKeyCache.get(key);
  if (!forceRefresh && cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.apiKey;
  }

  const res = await fetch(`${PLUGGY_API_BASE}/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId, clientSecret }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      res.status === 401 || res.status === 403
        ? 'Credenciais Pluggy inválidas ou sem permissão.'
        : `Erro Pluggy (${res.status}): ${errText || res.statusText}`
    );
  }

  const data = (await res.json()) as { apiKey?: string };
  if (!data.apiKey) {
    throw new Error('Pluggy não retornou uma apiKey válida.');
  }

  serverApiKeyCache.set(key, {
    apiKey: data.apiKey,
    expiresAt: Date.now() + 110 * 60 * 1000,
  });

  return data.apiKey;
}

async function pluggyGet<T>(path: string, apiKey: string): Promise<T> {
  const res = await fetch(`${PLUGGY_API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      'X-API-KEY': apiKey,
    },
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Erro Pluggy (${res.status}): ${errText || res.statusText}`);
  }
  return (await res.json()) as T;
}

async function fetchPaginatedTransactions(
  apiKey: string,
  accountId: string,
  opts: { dateFrom?: string; maxPages?: number } = {}
) {
  const maxPages = opts.maxPages ?? 6;
  const all: unknown[] = [];
  const qs = new URLSearchParams({ accountId });
  if (opts.dateFrom) qs.set('dateFrom', opts.dateFrom);

  let nextPath: string | null = `/v2/transactions?${qs.toString()}`;
  let pageCount = 0;

  while (nextPath && pageCount < maxPages) {
    const currentPath: string = nextPath;
    const data = await pluggyGet<
      { next?: string | null; results?: unknown[] } | unknown[]
    >(currentPath, apiKey);

    if (Array.isArray(data)) {
      all.push(...data);
      break;
    }

    all.push(...(data.results ?? []));
    pageCount += 1;

    if (!data.next) {
      nextPath = null;
    } else if (data.next.startsWith('http')) {
      const url = new URL(data.next);
      if (url.origin !== PLUGGY_API_BASE || !url.pathname.startsWith('/v2/transactions')) {
        nextPath = null;
      } else {
        nextPath = `${url.pathname}${url.search}`;
      }
    } else if (data.next.startsWith('/')) {
      nextPath = data.next.startsWith('/v2/transactions') ? data.next : null;
    } else {
      nextPath = `/v2/transactions${data.next.startsWith('?') ? data.next : `?${data.next}`}`;
    }
  }

  return all;
}

async function triggerPluggyItemRefresh(
  apiKey: string,
  itemId: string
): Promise<{
  itemId: string;
  status: 'UPDATING' | 'RATE_LIMITED' | 'ERROR';
  lastUpdatedAt?: string | null;
  message?: string;
}> {
  const res = await fetch(`${PLUGGY_API_BASE}/items/${encodeURIComponent(itemId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'X-API-KEY': apiKey,
    },
    body: JSON.stringify({}),
  });

  if (res.status === 409) {
    return {
      itemId,
      status: 'RATE_LIMITED',
      message: 'A Pluggy limita atualizações manuais consecutivas (aguarde o intervalo mínimo).',
    };
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.error('[finance] refresh-item failed', { status: res.status, detail: errText.slice(0, 200) });
    return {
      itemId,
      status: 'ERROR',
      message: `Não foi possível solicitar atualização (${res.status}).`,
    };
  }

  const data = (await res.json().catch(() => ({}))) as { lastUpdatedAt?: string | null };
  return {
    itemId,
    status: 'UPDATING',
    lastUpdatedAt: data.lastUpdatedAt ?? null,
  };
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
      return res.status(401).json({
        error: 'Sessão Supabase inválida ou expirada. Faça login novamente.',
      });
    }

    const betaAllowed = await verifyBetaAllowedServer(jwt);
    if (!betaAllowed) {
      return res.status(403).json({
        error: 'Conta não liberada no acesso Beta.',
      });
    }

    const body = await readJsonBody(req);
    const action = String(body.action || '');

    const userPrefs = await loadUserPluggyPrefs(user.id, jwt);

    if (action === 'has-config') {
      const source = userPrefs ? 'user' : 'none';
      return res.status(200).json({
        configured: Boolean(userPrefs),
        source,
      });
    }

    if (action === 'test') {
      const customId = String(body.clientId || '').trim();
      const customSecret = String(body.clientSecret || '').trim();
      const creds =
        customId && customSecret
          ? { clientId: customId, clientSecret: customSecret }
          : userPrefs;

      if (!creds) {
        return res.status(400).json({
          error:
            'Informe seu Pluggy Client ID e Client Secret em Configurações.',
        });
      }

      try {
        await getPluggyApiKey(creds.clientId, creds.clientSecret, true);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        console.error('[finance] test failed', { msg });
        return res.status(400).json({
          code: 'PLUGGY_INVALID_CREDENTIALS',
          error: 'Credenciais Pluggy inválidas ou sem permissão.',
        });
      }
      return res.status(200).json({
        ok: true,
        source: customId && customSecret ? 'custom' : 'user',
      });
    }

    if (action === 'save-credentials') {
      const clientId = String(body.clientId || '').trim();
      const clientSecret = String(body.clientSecret || '').trim();
      if (!clientId || !clientSecret) {
        return res.status(400).json({
          code: 'CREDENTIALS_REQUIRED',
          error: 'Informe Pluggy Client ID e Client Secret.',
        });
      }
      // Verify credentials against Pluggy before persisting encrypted secret
      try {
        await getPluggyApiKey(clientId, clientSecret, true);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        console.error('[finance] save-credentials pluggy auth failed', { msg });
        return res.status(400).json({
          code: 'PLUGGY_INVALID_CREDENTIALS',
          error: 'A Pluggy recusou esse Client ID / Client Secret (inválido ou sem permissão).',
        });
      }
      const encryptedSecret = encryptSecret(clientSecret);

      const supabaseUrl = (
        process.env.SUPABASE_URL ||
        process.env.VITE_SUPABASE_URL ||
        ''
      )
        .trim()
        .replace(/\/+$/, '');
      const supabaseKey = (
        process.env.SUPABASE_ANON_KEY ||
        process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
        ''
      ).trim();
      if (!supabaseUrl || !supabaseKey) {
        return res.status(500).json({
          code: 'SERVER_CONFIG_ERROR',
          error: 'Configuração do servidor incompleta.',
        });
      }

      const upsertRes = await fetch(
        `${supabaseUrl}/rest/v1/user_preferences?on_conflict=user_id`,
        {
          method: 'POST',
          headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${jwt}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,return=minimal',
          },
          body: JSON.stringify({
            user_id: user.id,
            pluggy_client_id: clientId,
            pluggy_client_secret: encryptedSecret,
            updated_at: new Date().toISOString(),
          }),
        }
      );
      if (!upsertRes.ok) {
        console.error('[finance] save-credentials upsert failed', { status: upsertRes.status });
        return res.status(500).json({
          code: 'CREDENTIALS_SAVE_FAILED',
          error: 'Não foi possível salvar as credenciais.',
        });
      }
      return res.status(200).json({ ok: true, hasPluggySecret: true });
    }

    if (action === 'revoke-credentials') {
      const supabaseUrl = (
        process.env.SUPABASE_URL ||
        process.env.VITE_SUPABASE_URL ||
        ''
      )
        .trim()
        .replace(/\/+$/, '');
      const supabaseKey = (
        process.env.SUPABASE_ANON_KEY ||
        process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
        ''
      ).trim();
      if (!supabaseUrl || !supabaseKey) {
        return res.status(500).json({
          code: 'SERVER_CONFIG_ERROR',
          error: 'Configuração do servidor incompleta.',
        });
      }

      // Evict any cached Pluggy API key associated with the user's current credentials
      const currentCreds = await loadUserPluggyPrefs(user.id, jwt).catch(() => null);
      if (currentCreds) {
        serverApiKeyCache.delete(`${currentCreds.clientId}:${currentCreds.clientSecret}`);
      }

      const patchRes = await fetch(
        `${supabaseUrl}/rest/v1/user_preferences?user_id=eq.${encodeURIComponent(user.id)}`,
        {
          method: 'PATCH',
          headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${jwt}`,
            'Content-Type': 'application/json',
            Prefer: 'return=minimal',
          },
          body: JSON.stringify({
            pluggy_client_id: '',
            pluggy_client_secret: '',
            updated_at: new Date().toISOString(),
          }),
        }
      );
      if (!patchRes.ok) {
        console.error('[finance] revoke-credentials failed', { status: patchRes.status });
        return res.status(500).json({
          code: 'CREDENTIALS_REVOKE_FAILED',
          error: 'Não foi possível revogar as credenciais.',
        });
      }
      return res.status(200).json({ ok: true, hasPluggySecret: false });
    }

    const creds = userPrefs;
    if (!creds) {
      return res.status(400).json({
        error:
          'Configure seu Pluggy Client ID e Client Secret em Configurações.',
      });
    }

    const apiKey = await getPluggyApiKey(creds.clientId, creds.clientSecret);

    if (action === 'connect-token') {
      const itemId = body.itemId ? String(body.itemId).trim() : undefined;
      if (itemId) {
        const ownedIds = await loadUserOwnedItemIds(user.id, jwt);
        if (!ownedIds.has(itemId)) {
          return res.status(403).json({ error: 'Acesso negado ao itemId informado.' });
        }
      }
      const tokenRes = await fetch(`${PLUGGY_API_BASE}/connect_token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-KEY': apiKey,
        },
        body: JSON.stringify({
          products: PLUGGY_REQUESTED_PRODUCTS,
          clientUserId: user.id,
          ...(itemId ? { itemId } : {}),
        }),
      });
      if (!tokenRes.ok) {
        console.error('[finance] connect_token failed', { status: tokenRes.status });
        return res
          .status(tokenRes.status >= 400 && tokenRes.status < 600 ? tokenRes.status : 502)
          .json({
            code: 'PLUGGY_CONNECT_TOKEN_FAILED',
            error: 'Erro ao iniciar conexão com o Open Finance. Tente novamente.',
          });
      }
      const tokenData = (await tokenRes.json()) as { accessToken?: string };
      return res.status(200).json({ accessToken: tokenData.accessToken });
    }

    if (action === 'item') {
      const itemId = String(body.itemId || '').trim();
      if (!itemId) return res.status(400).json({ error: 'itemId obrigatório' });
      const ownedIds = await loadUserOwnedItemIds(user.id, jwt);
      if (!ownedIds.has(itemId)) {
        return res.status(403).json({ error: 'Acesso negado ao itemId informado.' });
      }
      const item = await pluggyGet(`/items/${encodeURIComponent(itemId)}`, apiKey);
      return res.status(200).json({ item });
    }

    if (action === 'refresh-items') {
      const itemIds = Array.isArray(body.itemIds)
        ? body.itemIds.map((v) => String(v).trim()).filter(Boolean)
        : [];
      if (itemIds.length === 0) {
        return res.status(400).json({ error: 'Informe ao menos um itemId.' });
      }
      if (itemIds.length > MAX_ITEM_IDS_PER_REQUEST) {
        return res.status(400).json({
          error: `Máximo de ${MAX_ITEM_IDS_PER_REQUEST} conexões por atualização.`,
        });
      }
      const ownedIds = await loadUserOwnedItemIds(user.id, jwt);
      if (itemIds.some((id) => !ownedIds.has(id))) {
        return res.status(403).json({
          error: 'Um ou mais itemIds não pertencem ao usuário autenticado.',
        });
      }

      const results = await Promise.all(
        itemIds.map((itemId) => triggerPluggyItemRefresh(apiKey, itemId))
      );
      return res.status(200).json({ results });
    }

    if (action === 'overview') {
      const itemIds = Array.isArray(body.itemIds)
        ? body.itemIds.map((v) => String(v).trim()).filter(Boolean)
        : [];
      if (itemIds.length > MAX_ITEM_IDS_PER_REQUEST) {
        return res.status(400).json({
          error: `Máximo de ${MAX_ITEM_IDS_PER_REQUEST} conexões por consulta.`,
        });
      }
      const ownedIds = await loadUserOwnedItemIds(user.id, jwt);
      if (itemIds.some((id) => !ownedIds.has(id))) {
        return res.status(403).json({
          error: 'Um ou mais itemIds não pertencem ao usuário autenticado.',
        });
      }
      const daysWindow = Math.min(365, Math.max(1, Number(body.daysWindow) || 30));
      const fromDate = new Date();
      // +1 day cushion avoids UTC vs America/Sao_Paulo boundary truncation
      fromDate.setDate(fromDate.getDate() - (daysWindow + 1));
      const fromIso = fromDate.toISOString().slice(0, 10);

      const items: unknown[] = [];
      const accounts: Array<{ id: string; type: string }> = [];
      const bankTransactions: unknown[] = [];
      const creditTransactions: unknown[] = [];
      const billsByAccount: Record<string, unknown[]> = {};
      const investments: unknown[] = [];

      await Promise.all(
        itemIds.map(async (itemId) => {
          try {
            const item = await pluggyGet(
              `/items/${encodeURIComponent(itemId)}`,
              apiKey
            );
            items.push(item);
          } catch {
            // Keep loading accounts even if /items fails
          }

          const [accData, invData] = await Promise.all([
            pluggyGet<
              { results?: Array<{ id: string; type: string }> } | Array<{ id: string; type: string }>
            >(`/accounts?itemId=${encodeURIComponent(itemId)}`, apiKey),
            pluggyGet<{ results?: unknown[] } | unknown[]>(
              `/investments?itemId=${encodeURIComponent(itemId)}&pageSize=100`,
              apiKey
            ).catch(() => []),
          ]);

          const accs = Array.isArray(accData) ? accData : accData.results ?? [];
          accounts.push(...accs);

          const invs = Array.isArray(invData) ? invData : invData.results ?? [];
          investments.push(...invs);

          await Promise.all(
            accs.map(async (acc) => {
              if (acc.type === 'BANK') {
                const txs = await fetchPaginatedTransactions(apiKey, acc.id, {
                  dateFrom: fromIso,
                  maxPages: 6,
                });
                bankTransactions.push(...txs);
              } else if (acc.type === 'CREDIT') {
                const [billsData, cardTxs] = await Promise.all([
                  pluggyGet<{ results?: unknown[] } | unknown[]>(
                    `/bills?accountId=${encodeURIComponent(acc.id)}`,
                    apiKey
                  ).catch(() => []),
                  fetchPaginatedTransactions(apiKey, acc.id, {
                    dateFrom: fromIso,
                    maxPages: 6,
                  }).catch(() => []),
                ]);
                billsByAccount[acc.id] = Array.isArray(billsData)
                  ? billsData
                  : billsData.results ?? [];
                creditTransactions.push(...cardTxs);
              }
            })
          );
        })
      );

      return res.status(200).json({
        items,
        accounts,
        bankTransactions,
        creditTransactions,
        billsByAccount,
        investments,
      });
    }

    if (action === 'bill-transactions') {
      const accountId = String(body.accountId || '').trim();
      const billId = String(body.billId || '').trim();
      const billState = String(body.billState || '').toUpperCase();
      if (!accountId || !billId) {
        return res
          .status(400)
          .json({ error: 'accountId e billId são obrigatórios' });
      }

      // Verify that accountId belongs to one of the authenticated user's saved items (prevents BOLA/IDOR)
      const ownedIds = await loadUserOwnedItemIds(user.id, jwt);
      let ownsAccount = false;
      for (const ownedItemId of ownedIds) {
        const accData = await pluggyGet<
          { results?: Array<{ id: string }> } | Array<{ id: string }>
        >(`/accounts?itemId=${encodeURIComponent(ownedItemId)}`, apiKey).catch(
          () => []
        );
        const accs = Array.isArray(accData) ? accData : accData.results ?? [];
        if (accs.some((a) => a.id === accountId)) {
          ownsAccount = true;
          break;
        }
      }
      if (!ownsAccount) {
        return res.status(403).json({
          error: 'Acesso negado à conta informada.',
        });
      }

      const allCardTxs = (await fetchPaginatedTransactions(apiKey, accountId, {
        maxPages: 10,
      })) as Array<{
        id?: string;
        status?: string;
        creditCardMetadata?: { billId?: string | null } | null;
      }>;

      let transactions: typeof allCardTxs;
      if (billId === '__UNBILLED__') {
        transactions = allCardTxs.filter(
          (t) => !t.creditCardMetadata?.billId || t.status === 'PENDING'
        );
      } else {
        const byBill = allCardTxs.filter(
          (t) => t.creditCardMetadata?.billId === billId
        );
        if (billState === 'OPEN') {
          const seen = new Set(byBill.map((t) => t.id).filter(Boolean));
          const unbilled = allCardTxs.filter(
            (t) =>
              (!t.creditCardMetadata?.billId || t.status === 'PENDING') &&
              (!t.id || !seen.has(t.id))
          );
          transactions = [...unbilled, ...byBill];
        } else {
          transactions = byBill;
        }
      }

      return res.status(200).json({ transactions });
    }

    return res.status(400).json({ error: 'Ação inválida.' });
  } catch (err) {
    console.error('[finance] unexpected error', err);
    return res.status(500).json({
      code: 'INTERNAL_ERROR',
      error: 'Erro interno no servidor.',
    });
  }
}
