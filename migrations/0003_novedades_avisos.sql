-- Flyers de marketing: cada página de un PDF importado es un flyer
CREATE TABLE flyers (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id   TEXT NOT NULL,         -- agrupa las páginas de un mismo PDF
  title      TEXT NOT NULL,
  page       INTEGER NOT NULL DEFAULT 1,
  pages      INTEGER NOT NULL DEFAULT 1,
  pdf_key    TEXT NOT NULL,         -- PDF original en R2
  image_key  TEXT NOT NULL,         -- imagen de la página en R2
  width      INTEGER, height INTEGER,
  active     INTEGER NOT NULL DEFAULT 1,
  starts_at  TEXT, ends_at TEXT,    -- vigencia opcional (productos de temporada)
  created_at TEXT NOT NULL
);
CREATE INDEX idx_flyers_active ON flyers(active);

-- Avisos de la barra superior (mínimos de compra, descuentos, etc.)
CREATE TABLE announcements (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  text       TEXT NOT NULL,
  link       TEXT,
  active     INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  starts_at  TEXT, ends_at TEXT,
  created_at TEXT NOT NULL
);
