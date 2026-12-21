export type Bindings = {
  SYNC_TOKEN?: string;
  PRUEBA?: string;
  DB: D1Database;
  FILES: R2Bucket;
  ASSETS: Fetcher;
  ADMIN_USER: string;
  ADMIN_PASSWORD_HASH: string;
  GOOGLE_SA_JSON?: string;        // cuenta de servicio de Google (solo lectura de Drive)
  DRIVE_REPORTS_FOLDER?: string;  // carpeta \"Reportes Ventas\"
  PRODUCTS_API_URL: string;
};

export type Role = 'guest' | 'client' | 'distributor' | 'special';

export type Variables = {
  role: Role;
  userId: number | null;
};

export type Env = { Bindings: Bindings; Variables: Variables };

export const nowIso = () => new Date().toISOString();
