import { getAccessToken } from './firebase';
import { StitchCareDB, DriveBackupFile } from './types';

export async function uploadBackupToDrive(dbData: StitchCareDB, customToken?: string): Promise<{ id: string; name: string }> {
  const token = customToken || (await getAccessToken());
  if (!token) {
    throw new Error('Google Drive access token not available. Please sign in with Google.');
  }

  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const timeStr = now.toTimeString().slice(0, 8).replace(/:/g, '-');
  const fileName = `stitchcare-backup-${dateStr}-${timeStr}.json`;

  const metadata = {
    name: fileName,
    mimeType: 'application/json',
    description: 'StitchCare Machine Renewal Manager Backup',
  };

  const boundary = '-------314159265358979323846';
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;

  const fileContent = JSON.stringify(dbData, null, 2);

  const multipartRequestBody =
    delimiter +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(metadata) +
    delimiter +
    'Content-Type: application/json\r\n\r\n' +
    fileContent +
    closeDelimiter;

  const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartRequestBody,
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Google Drive backup upload failed: ${res.status} ${res.statusText} - ${errorText}`);
  }

  const result = await res.json();
  return { id: result.id, name: fileName };
}

export async function listDriveBackups(customToken?: string): Promise<DriveBackupFile[]> {
  const token = customToken || (await getAccessToken());
  if (!token) {
    throw new Error('Google Drive access token not available. Please sign in with Google.');
  }

  const query = encodeURIComponent("name contains 'stitchcare-backup' and trashed = false");
  const url = `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,createdTime,size)&orderBy=createdTime desc&pageSize=30`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Failed to list Google Drive backups: ${res.status} ${res.statusText} - ${errorText}`);
  }

  const data = await res.json();
  return (data.files || []).map((f: any) => ({
    id: f.id,
    name: f.name,
    createdTime: f.createdTime,
    size: f.size ? `${(parseInt(f.size, 10) / 1024).toFixed(1)} KB` : 'Unknown',
  }));
}

export async function downloadDriveBackup(fileId: string, customToken?: string): Promise<StitchCareDB> {
  const token = customToken || (await getAccessToken());
  if (!token) {
    throw new Error('Google Drive access token not available. Please sign in with Google.');
  }

  const url = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Failed to download backup from Google Drive: ${res.status} ${res.statusText} - ${errorText}`);
  }

  const json = await res.json();
  if (!Array.isArray(json.customers) || !Array.isArray(json.machines) || !Array.isArray(json.entries)) {
    throw new Error('The downloaded file is not a valid StitchCare backup.');
  }

  return json as StitchCareDB;
}
