import {
  fetchGoogleWithAuth,
  type GoogleAccountConnection,
} from '../googleCalendar';
import { isValidEnvelope, type DriveEnvelope } from './merge';
import { recordError, recordMetric } from '../observability';

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

export type CloudDomainName =
  | 'manifest.json'
  | 'ratio.json'
  | 'tasks.json'
  | 'tasks-premigration-backup.json'
  | `tasks-archive-${string}.json`
  | 'notes.json'
  | 'notes-premigration-backup.json'
  | 'gravitus-index.json'
  | 'gravitus-ui.json'
  | `gravitus-shard-${string}.json`
  | 'focus.json'
  | 'time-entries.json'
  | `time-entries-archive-${string}.json`
  | 'cronos-active.json'
  | 'alarms.json'
  | 'finance.json'
  | 'finance-ledger.json'
  | `finance-ledger-archive-${string}.json`
  | 'mood.json'
  | 'cycles.json'
  | 'projects-goals.json'
  | 'settings.json';

export interface DriveManifest {
  v: 1;
  migratedFromSupabase?: boolean;
  migratedLegacyWorkspace?: boolean;
  tasksMigratedFromGoogleTasks?: boolean;
  tasksMigrationNote?: string;
  lastTasksArchiveAt?: number;
  lastWorkspaceArchiveAt?: number;
  notesMigratedToGravitus?: boolean;
  updatedAt: number;
}

interface CachedFileMeta {
  id: string;
  modifiedTime?: string;
  md5Checksum?: string;
}

const fileIndexCache = new Map<string, Map<string, CachedFileMeta>>();
const fileIndexTimestamp = new Map<string, number>();
const inFlightIndexPromises = new Map<string, Promise<Map<string, CachedFileMeta>>>();
const FILE_INDEX_TTL_MS = 5_000;
const parsedContentCache = new Map<string, { signature: string; envelope: DriveEnvelope<unknown> }>();

export function getDataAccount(
  accounts: GoogleAccountConnection[],
  sessionEmail?: string | null
): GoogleAccountConnection | null {
  if (accounts.length === 0) return null;
  const cleanEmail = sessionEmail?.trim().toLowerCase();
  if (cleanEmail) {
    const match = accounts.find((a) => a.email.trim().toLowerCase() === cleanEmail);
    if (match) return match;
  }
  return accounts[0] ?? null;
}

let sessionDeviceId: string | null = null;

export function getDeviceId(): string {
  if (sessionDeviceId) return sessionDeviceId;
  try {
    sessionDeviceId = crypto.randomUUID();
  } catch {
    sessionDeviceId = 'web-ephemeral';
  }
  return sessionDeviceId;
}

async function fetchWithRetry(
  account: GoogleAccountConnection,
  input: RequestInfo | URL,
  init?: RequestInit,
  maxRetries = 3
): Promise<Response> {
  let attempt = 0;
  while (true) {
    const res = await fetchGoogleWithAuth(account, input, init);
    if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) {
      const delayMs = Math.min(4000, 300 * 2 ** attempt);
      await new Promise((r) => setTimeout(r, delayMs));
      attempt += 1;
      continue;
    }
    return res;
  }
}

async function ensureFileIndex(
  account: GoogleAccountConnection,
  forceRefresh = false
): Promise<Map<string, CachedFileMeta>> {
  const existing = fileIndexCache.get(account.id);
  const fetchedAt = fileIndexTimestamp.get(account.id) ?? 0;
  const isFresh = existing && Date.now() - fetchedAt < FILE_INDEX_TTL_MS;
  if (isFresh) return existing;
  if (existing && !forceRefresh) return existing;

  const inFlight = inFlightIndexPromises.get(account.id);
  if (inFlight) return inFlight;

  const promise = (async () => {
    const startedAt = performance.now();
    const url = `${DRIVE_FILES_API}?spaces=appDataFolder&fields=files(id,name,modifiedTime,md5Checksum)&pageSize=100`;
    const res = await fetchWithRetry(account, url);
    if (!res.ok) {
      const err = new Error(`Drive list falhou (${res.status}).`);
      recordError('drive.index', err, { status: res.status });
      throw err;
    }
    recordMetric('drive.index', performance.now() - startedAt, 'ms', { status: res.status });
    const data = (await res.json()) as {
      files?: Array<{
        id: string;
        name: string;
        modifiedTime?: string;
        md5Checksum?: string;
      }>;
    };
    const map = new Map<string, CachedFileMeta>();
    for (const f of data.files ?? []) {
      if (f.name && f.id) {
        map.set(f.name, {
          id: f.id,
          modifiedTime: f.modifiedTime,
          md5Checksum: f.md5Checksum,
        });
      }
    }
    fileIndexCache.set(account.id, map);
    fileIndexTimestamp.set(account.id, Date.now());
    return map;
  })();

  inFlightIndexPromises.set(account.id, promise);
  try {
    return await promise;
  } finally {
    inFlightIndexPromises.delete(account.id);
  }
}

export function invalidateDriveIndexCache(accountId?: string): void {
  if (accountId) {
    fileIndexCache.delete(accountId);
    fileIndexTimestamp.delete(accountId);
  } else {
    fileIndexCache.clear();
    fileIndexTimestamp.clear();
  }
}

export async function readDomainFile<T>(
  account: GoogleAccountConnection,
  fileName: CloudDomainName,
  forceListRefresh = false
): Promise<DriveEnvelope<T> | null> {
  const index = await ensureFileIndex(account, forceListRefresh);
  const meta = index.get(fileName);
  if (!meta) return null;

  const cacheKey = `${account.id}:${fileName}`;
  const sig = `${meta.id}:${meta.md5Checksum ?? ''}:${meta.modifiedTime ?? ''}`;
  const cached = parsedContentCache.get(cacheKey);
  if (cached && cached.signature === sig && isValidEnvelope<T>(cached.envelope)) {
    return cached.envelope;
  }

  const readStartedAt = performance.now();
  const res = await fetchWithRetry(
    account,
    `${DRIVE_FILES_API}/${encodeURIComponent(meta.id)}?alt=media`
  );
  if (res.status === 404) {
    index.delete(fileName);
    return null;
  }
  if (!res.ok) {
    const err = new Error(`Drive read (${fileName}) falhou (${res.status}).`);
    recordError('drive.read', err, { domain: fileName, status: res.status });
    throw err;
  }
  recordMetric('drive.read', performance.now() - readStartedAt, 'ms', { domain: fileName });

  const rawText = await res.text().catch(() => '');
  const parsed: unknown = (() => {
    try {
      // Strip dangerous prototype-pollution keys on JSON parse from remote Drive data
      return JSON.parse(rawText, (key, value) =>
        key === '__proto__' || key === 'constructor' || key === 'prototype'
          ? undefined
          : value
      );
    } catch {
      return null;
    }
  })();
  if (!isValidEnvelope<T>(parsed)) {
    return null;
  }
  parsedContentCache.set(cacheKey, { signature: sig, envelope: parsed });
  return parsed;
}

export async function writeDomainFile<T>(
  account: GoogleAccountConnection,
  fileName: CloudDomainName,
  data: T,
  updatedAt = Date.now()
): Promise<DriveEnvelope<T>> {
  const index = await ensureFileIndex(account, false);
  const existing = index.get(fileName);
  const envelope: DriveEnvelope<T> = {
    v: 1,
    updatedAt,
    deviceId: getDeviceId(),
    data,
  };
  const jsonBody = JSON.stringify(envelope);

  if (existing) {
    const res = await fetchWithRetry(
      account,
      `${DRIVE_UPLOAD_API}/${encodeURIComponent(existing.id)}?uploadType=media&fields=id,modifiedTime,md5Checksum`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: jsonBody,
      }
    );
    if (!res.ok) {
      throw new Error(`Drive update (${fileName}) falhou (${res.status}).`);
    }
    const updatedMeta = (await res.json()) as {
      id: string;
      modifiedTime?: string;
      md5Checksum?: string;
    };
    const nextMeta: CachedFileMeta = {
      id: updatedMeta.id || existing.id,
      modifiedTime: updatedMeta.modifiedTime,
      md5Checksum: updatedMeta.md5Checksum,
    };
    index.set(fileName, nextMeta);
    parsedContentCache.set(`${account.id}:${fileName}`, {
      signature: `${nextMeta.id}:${nextMeta.md5Checksum ?? ''}:${nextMeta.modifiedTime ?? ''}`,
      envelope,
    });
    return envelope;
  }

  const boundary = `impluvium_${crypto.randomUUID().replace(/-/g, '')}`;
  const metadata = JSON.stringify({
    name: fileName,
    parents: ['appDataFolder'],
    mimeType: 'application/json',
  });
  const multipartBody =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${jsonBody}\r\n` +
    `--${boundary}--`;

  const res = await fetchWithRetry(
    account,
    `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,modifiedTime,md5Checksum`,
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body: multipartBody,
    }
  );
  if (!res.ok) {
    throw new Error(`Drive create (${fileName}) falhou (${res.status}).`);
  }
  const created = (await res.json()) as {
    id: string;
    modifiedTime?: string;
    md5Checksum?: string;
  };
  const nextMeta: CachedFileMeta = {
    id: created.id,
    modifiedTime: created.modifiedTime,
    md5Checksum: created.md5Checksum,
  };
  index.set(fileName, nextMeta);
  parsedContentCache.set(`${account.id}:${fileName}`, {
    signature: `${nextMeta.id}:${nextMeta.md5Checksum ?? ''}:${nextMeta.modifiedTime ?? ''}`,
    envelope,
  });
  return envelope;
}

export async function deleteAllAppDataFiles(account: GoogleAccountConnection): Promise<void> {
  const index = await ensureFileIndex(account, true);
  const targets: CloudDomainName[] = [
    'manifest.json',
    'ratio.json',
    'tasks.json',
    'notes.json',
    'gravitus-index.json',
    'focus.json',
    'alarms.json',
    'finance.json',
    'mood.json',
    'settings.json',
  ];
  for (const name of index.keys()) {
    if (
      (name.startsWith('tasks-archive-') || name.startsWith('gravitus-shard-')) &&
      name.endsWith('.json')
    ) {
      targets.push(name as CloudDomainName);
    }
  }
  for (const name of targets) {
    const meta = index.get(name);
    if (!meta) continue;
    await fetchWithRetry(account, `${DRIVE_FILES_API}/${encodeURIComponent(meta.id)}`, {
      method: 'DELETE',
    }).catch(() => undefined);
    index.delete(name);
    parsedContentCache.delete(`${account.id}:${name}`);
  }
}
