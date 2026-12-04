export type Bindings = {
  DB: D1Database;
  FILES: R2Bucket;
  ASSETS: Fetcher;
  ADMIN_USER: string;
  ADMIN_PASSWORD_HASH: string;
  PRODUCTS_API_URL: string;
};

export type Role = 'guest' | 'client' | 'distributor' | 'special';

export type Variables = {
  role: Role;
  userId: number | null;
};

export type Env = { Bindings: Bindings; Variables: Variables };

export const nowIso = () => new Date().toISOString();
