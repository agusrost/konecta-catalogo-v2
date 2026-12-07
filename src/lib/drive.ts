// Acceso de solo lectura a Google Drive con una cuenta de servicio (sin intervención de nadie).
// La clave JSON de la cuenta de servicio va en el secreto GOOGLE_SA_JSON, y la carpeta de
// reportes tiene que estar compartida con el email de esa cuenta.

type SA = { client_email: string; private_key: string };

const b64url = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = ''; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));

export function parseSA(json: string | undefined): SA | null {
  if (!json) return null;
  try { const sa = JSON.parse(json); return sa.client_email && sa.private_key ? sa : null; } catch { return null; }
}

export async function driveToken(sa: SA) {
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/drive.readonly',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  })}`;
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (ch) => ch.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(sig)}` }),
  });
  const j = await r.json<{ access_token?: string; error_description?: string; error?: string }>();
  if (!j.access_token) throw new Error(`Google no dio acceso: ${j.error_description || j.error || r.status}`);
  return j.access_token;
}

export type DriveFile = { id: string; name: string; createdTime: string };

// Reportes de ventas de la carpeta, del más nuevo al más viejo
export async function listReports(token: string, folderId: string) {
  const q = `'${folderId}' in parents and trashed = false and name contains 'reporte de ventas'`;
  const url = `https://www.googleapis.com/drive/v3/files?${new URLSearchParams({
    q, orderBy: 'createdTime desc', pageSize: '10', fields: 'files(id,name,createdTime)',
    supportsAllDrives: 'true', includeItemsFromAllDrives: 'true',
  })}`;
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`No se pudo listar la carpeta de Drive (${r.status}). ¿Está compartida con la cuenta de servicio?`);
  return (await r.json<{ files: DriveFile[] }>()).files;
}

export async function downloadFile(token: string, id: string) {
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`No se pudo bajar el reporte de Drive (${r.status}).`);
  return r.arrayBuffer();
}
