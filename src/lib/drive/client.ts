export const DRIVE_APP_FOLDER_NAME = 'Attribution Video Editor';

export interface DriveSyncResult {
  connected: boolean;
  folderId: string | null;
  lastSyncedAt: string | null;
  tokenExpired: boolean;
  syncedFiles?: string[];
  errorCode?: 'DRIVE_TOKEN_EXPIRED' | 'DRIVE_NOT_CONNECTED' | 'DRIVE_SYNC_FAILED';
}

export function isDriveTokenExpired(expiresAt: Date | null): boolean {
  if (!expiresAt) return false;
  return expiresAt.getTime() <= Date.now() + 60_000;
}

/** Ensures the user's isolated app folder exists in Google Drive (drive.file scope). */
export async function ensureDriveAppFolder(
  accessToken: string,
  existingFolderId?: string | null,
): Promise<string> {
  if (existingFolderId) {
    const check = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(existingFolderId)}?fields=id,trashed`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (check.ok) {
      const data = (await check.json()) as { id: string; trashed?: boolean };
      if (!data.trashed) return data.id;
    }
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: DRIVE_APP_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });

  if (createRes.status === 401) {
    throw Object.assign(new Error('Google Drive access token expired'), {
      code: 'DRIVE_TOKEN_EXPIRED',
    });
  }
  if (!createRes.ok) {
    throw Object.assign(new Error('Failed to create Google Drive workspace folder'), {
      code: 'DRIVE_SYNC_FAILED',
    });
  }

  const created = (await createRes.json()) as { id: string };
  return created.id;
}

/** Uploads a JSON metadata artifact (manifest.json / tickers.json) into the app folder. */
export async function uploadJsonToDriveFolder(
  accessToken: string,
  folderId: string,
  filename: string,
  payload: unknown,
): Promise<void> {
  const boundary = `ave-${Date.now()}`;
  const metadata = JSON.stringify({
    name: filename,
    parents: [folderId],
    mimeType: 'application/json',
  });
  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    'Content-Type: application/json',
    '',
    JSON.stringify(payload, null, 2),
    `--${boundary}--`,
  ].join('\r\n');

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    },
  );

  if (res.status === 401) {
    throw Object.assign(new Error('Google Drive access token expired'), {
      code: 'DRIVE_TOKEN_EXPIRED',
    });
  }
  if (!res.ok) {
    throw Object.assign(new Error(`Failed to upload ${filename} to Google Drive`), {
      code: 'DRIVE_SYNC_FAILED',
    });
  }
}
