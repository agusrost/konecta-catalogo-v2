-- "Nuestro equipo": tarjetas con foto, nombre, cargo y WhatsApp, editables desde /config/equipo
CREATE TABLE IF NOT EXISTS team_members (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  role_title TEXT,
  phone      TEXT NOT NULL,
  photo_key  TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
