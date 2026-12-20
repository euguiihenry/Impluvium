const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const DEFAULT_FILE_NAME = 'impluvium-workspace.json';

async function findAppDataFileId(
  accessToken: string,
  fileName = DEFAULT_FILE_NAME,
): Promise<string | null> {
  const params = new URLSearchParams({
    spaces: 'appDataFolder',
    q: `name = '${fileName}' and trashed = false`,
    fields: 'files(id, name)',
    pageSize: '1',
  });
  const res = await fetch(`${DRIVE_API_BASE}/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Drive appDataFolder list error (${res.status})`);
  }
  const data = (await res.json()) as { files?: { id: string; name: string }[] };
  return data.files?.[0]?.id || null;
}

export async function loadFromDriveAppData<T>(
  accessToken: string,
  fileName = DEFAULT_FILE_NAME,
): Promise<T | null> {
  const fileId = await findAppDataFileId(accessToken, fileName);
  if (!fileId) return null;

  const res = await fetch(`${DRIVE_API_BASE}/files/${fileId}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Drive appDataFolder read error (${res.status})`);
  }
  return (await res.json()) as T;
}

export async function saveToDriveAppData(
  accessToken: string,
  data: unknown,
  fileName = DEFAULT_FILE_NAME,
): Promise<void> {
  const existingId = await findAppDataFileId(accessToken, fileName);
  const jsonBody = JSON.stringify(data);

  if (existingId) {
    const res = await fetch(
      `${DRIVE_UPLOAD_BASE}/files/${existingId}?uploadType=media`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: jsonBody,
      },
    );
    if (!res.ok) {
      throw new Error(`Drive appDataFolder update error (${res.status})`);
    }
    return;
  }

  const boundary = '-------impluvium-appdata-boundary';
  const metadata = JSON.stringify({
    name: fileName,
    parents: ['appDataFolder'],
  });
  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${jsonBody}\r\n` +
    `--${boundary}--`;

  const res = await fetch(`${DRIVE_UPLOAD_BASE}/files?uploadType=multipart`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  if (!res.ok) {
    throw new Error(`Drive appDataFolder create error (${res.status})`);
  }
}
