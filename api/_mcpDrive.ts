/**
 * Server-side Google Drive appDataFolder client for the Impluvium MCP Server.
 * Clean Architecture: exposes `McpDriveClient` interface (DIP) + in-memory adapter for tests.
 */

export interface McpDriveEnvelope<T> {
  v: 1;
  updatedAt: number;
  deviceId: string;
  data: T;
}

export interface McpDriveClient {
  readDomain<T>(fileName: string): Promise<McpDriveEnvelope<T> | null>;
  writeDomain<T>(fileName: string, data: T, updatedAt?: number): Promise<McpDriveEnvelope<T>>;
}

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';
const MCP_DEVICE_ID = 'impluvium-mcp';

function safeJsonParse(raw: string): unknown {
  try {
    return JSON.parse(raw, (key, value) =>
      key === '__proto__' || key === 'constructor' || key === 'prototype' ? undefined : value
    );
  } catch {
    return null;
  }
}

function isEnvelope<T>(raw: unknown): raw is McpDriveEnvelope<T> {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    obj.v === 1 &&
    typeof obj.updatedAt === 'number' &&
    Number.isFinite(obj.updatedAt) &&
    'data' in obj &&
    obj.data !== undefined &&
    obj.data !== null
  );
}

export function createGoogleDriveMcpClient(accessToken: string): McpDriveClient {
  let indexCache: Map<string, string> | null = null;

  const ensureIndex = async (): Promise<Map<string, string>> => {
    if (indexCache) return indexCache;
    const res = await fetch(
      `${DRIVE_FILES_API}?spaces=appDataFolder&fields=files(id,name)&pageSize=100`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (!res.ok) {
      throw new Error(`Google Drive list falhou (${res.status}).`);
    }
    const json = (await res.json()) as { files?: Array<{ id?: string; name?: string }> };
    const map = new Map<string, string>();
    for (const f of json.files ?? []) {
      if (f.name && f.id) map.set(f.name, f.id);
    }
    indexCache = map;
    return map;
  };

  return {
    async readDomain<T>(fileName: string): Promise<McpDriveEnvelope<T> | null> {
      const index = await ensureIndex();
      const fileId = index.get(fileName);
      if (!fileId) return null;

      const res = await fetch(
        `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      if (res.status === 404) {
        index.delete(fileName);
        return null;
      }
      if (!res.ok) {
        throw new Error(`Google Drive read (${fileName}) falhou (${res.status}).`);
      }
      const parsed = safeJsonParse(await res.text());
      return isEnvelope<T>(parsed) ? parsed : null;
    },

    async writeDomain<T>(
      fileName: string,
      data: T,
      updatedAt = Date.now()
    ): Promise<McpDriveEnvelope<T>> {
      const index = await ensureIndex();
      const existingId = index.get(fileName);
      const envelope: McpDriveEnvelope<T> = {
        v: 1,
        updatedAt,
        deviceId: MCP_DEVICE_ID,
        data,
      };
      const body = JSON.stringify(envelope);

      if (existingId) {
        const res = await fetch(
          `${DRIVE_UPLOAD_API}/${encodeURIComponent(existingId)}?uploadType=media&fields=id`,
          {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body,
          }
        );
        if (!res.ok) {
          throw new Error(`Google Drive update (${fileName}) falhou (${res.status}).`);
        }
        return envelope;
      }

      const boundary = `imp_mcp_${Date.now().toString(36)}`;
      const metadata = JSON.stringify({
        name: fileName,
        parents: ['appDataFolder'],
        mimeType: 'application/json',
      });
      const multipart =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${body}\r\n` +
        `--${boundary}--`;

      const res = await fetch(
        `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': `multipart/related; boundary=${boundary}`,
          },
          body: multipart,
        }
      );
      if (!res.ok) {
        throw new Error(`Google Drive create (${fileName}) falhou (${res.status}).`);
      }
      const created = (await res.json()) as { id?: string };
      if (created.id) index.set(fileName, created.id);
      return envelope;
    },
  };
}

export function createMemoryMcpDriveClient(
  initial: Record<string, unknown> = {}
): McpDriveClient {
  const store = new Map<string, McpDriveEnvelope<unknown>>();
  for (const [k, v] of Object.entries(initial)) {
    store.set(k, {
      v: 1,
      updatedAt: 1000,
      deviceId: 'seed',
      data: v,
    });
  }
  return {
    async readDomain<T>(fileName: string) {
      return (store.get(fileName) as McpDriveEnvelope<T> | undefined) ?? null;
    },
    async writeDomain<T>(fileName: string, data: T, updatedAt = Date.now()) {
      const env: McpDriveEnvelope<T> = {
        v: 1,
        updatedAt,
        deviceId: MCP_DEVICE_ID,
        data,
      };
      store.set(fileName, env);
      return env;
    },
  };
}
