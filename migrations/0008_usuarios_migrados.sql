-- Preparación para importar los usuarios del sitio anterior (Replit).
-- 1) En el sitio anterior hay nombres de usuario repetidos que solo difieren en
--    mayúsculas o en un espacio al final (ej. "Luis" y "Luis "). Son cuentas
--    distintas de clientes distintos, con contraseñas distintas, así que el nombre
--    deja de ser único y el login distingue por contraseña, como el sitio anterior.
-- 2) La lista 4 (cuenta especial konectaml) pasa a guardarse en products.

CREATE TABLE users_new (
  id            INTEGER PRIMARY KEY,
  username      TEXT NOT NULL COLLATE NOCASE,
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
  created_at    TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pendiente',
  reviewed_at   TEXT
);

INSERT INTO users_new (id, username, email, password_hash, profile_type, is_active, is_approved, full_name, phone, company,
  direccion, localidad, provincia, codigo_postal, client_code, numero_cliente, vendedor, temporary_access,
  temporary_expires_at, temporary_grants_used, created_at, status, reviewed_at)
SELECT id, username, email, password_hash, profile_type, is_active, is_approved, full_name, phone, company,
  direccion, localidad, provincia, codigo_postal, client_code, numero_cliente, vendedor, temporary_access,
  temporary_expires_at, temporary_grants_used, created_at, status, reviewed_at
FROM users;

DROP TABLE users;
ALTER TABLE users_new RENAME TO users;

CREATE INDEX idx_users_username ON users(username COLLATE NOCASE);
CREATE INDEX idx_users_email ON users(email COLLATE NOCASE);

ALTER TABLE products ADD COLUMN price_list_4 REAL;
ALTER TABLE product_events ADD COLUMN old_p4 REAL;
ALTER TABLE product_events ADD COLUMN new_p4 REAL;
