-- Productos sincronizados desde la API de maspedidos (Zeus)
CREATE TABLE products (
  sku           TEXT PRIMARY KEY,
  sku_norm      TEXT NOT NULL,            -- SKU sin espacios, guiones ni mayúsculas, para búsqueda
  description   TEXT NOT NULL,
  pieza         TEXT,                     -- 1ra parte de la descripción
  compatibilidad TEXT,                    -- 2da parte
  medida        TEXT,                     -- 3ra parte
  grupo         TEXT,
  familia       TEXT,
  marca         TEXT,
  price_list_1  REAL,                     -- Clientes
  price_list_2  REAL,                     -- Distribuidores
  stock         INTEGER,                  -- campo de la API pendiente de confirmar
  field_b       INTEGER,                  -- segundo campo numérico, sin identificar
  images        TEXT,                     -- JSON con URLs
  active        INTEGER NOT NULL DEFAULT 1,  -- 0 = ya no viene en la API (baja)
  first_seen_at TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  is_baseline   INTEGER NOT NULL DEFAULT 0   -- 1 = existía el día de la primera carga
);
CREATE INDEX idx_products_familia ON products(familia);
CREATE INDEX idx_products_sku_norm ON products(sku_norm);
CREATE INDEX idx_products_first_seen ON products(first_seen_at);

-- Historial: altas, reposiciones, cambios y bajas detectados en cada sincronización
CREATE TABLE product_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  sku        TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('nuevo','reposicion','actualizacion','baja','reactivado')),
  detail     TEXT,
  created_at TEXT NOT NULL,
  sync_id    INTEGER
);
CREATE INDEX idx_events_kind_date ON product_events(kind, created_at);

CREATE TABLE sync_runs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  started_at  TEXT NOT NULL,
  finished_at TEXT,
  status      TEXT NOT NULL,      -- ok | error
  total       INTEGER,
  nuevos      INTEGER DEFAULT 0,
  reposiciones INTEGER DEFAULT 0,
  actualizaciones INTEGER DEFAULT 0,
  bajas       INTEGER DEFAULT 0,
  trigger     TEXT,               -- cron | manual
  error       TEXT
);

-- Usuarios del catálogo (se completan con la migración desde Replit, conservando IDs)
CREATE TABLE users (
  id            INTEGER PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email         TEXT COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  profile_type  TEXT NOT NULL CHECK (profile_type IN ('client','distributor','special')),
  is_active     INTEGER NOT NULL DEFAULT 1,
  is_approved   INTEGER NOT NULL DEFAULT 0,
  full_name     TEXT, phone TEXT, company TEXT,
  direccion TEXT, localidad TEXT, provincia TEXT, codigo_postal TEXT,
  client_code   TEXT, numero_cliente TEXT, vendedor TEXT,
  temporary_access INTEGER DEFAULT 0,
  temporary_expires_at TEXT,
  temporary_grants_used INTEGER DEFAULT 0,
  created_at    TEXT NOT NULL
);

-- Sesiones: se guarda solo el hash del token, nunca el token
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('admin','user')),
  user_id    INTEGER,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  ip         TEXT
);

-- Intentos de login fallidos, para frenar fuerza bruta
CREATE TABLE login_attempts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  scope      TEXT NOT NULL,   -- admin | user
  ip         TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_attempts ON login_attempts(scope, ip, created_at);

-- Configuración general editable desde /config
CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
INSERT INTO settings (key, value) VALUES
  ('price_list_client', '1'),
  ('price_list_distributor', '2'),
  ('new_arrivals_days', '30');
