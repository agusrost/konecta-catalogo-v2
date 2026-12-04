-- Avisos: publicaciones en PDF (listados de cambios de precios, comunicados, noticias)
CREATE TABLE notices (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id     TEXT NOT NULL UNIQUE,
  title        TEXT NOT NULL,
  category     TEXT NOT NULL,        -- precios | novedad | comunicado
  summary      TEXT,
  visibility   TEXT NOT NULL CHECK (visibility IN ('todos','registrados','distribuidores')),
  pdf_key      TEXT NOT NULL,
  pdf_name     TEXT,
  pages        INTEGER NOT NULL,
  page_keys    TEXT NOT NULL,        -- JSON con las imágenes de cada página
  width        INTEGER, height INTEGER,
  active       INTEGER NOT NULL DEFAULT 1,
  published_at TEXT NOT NULL,
  created_at   TEXT NOT NULL
);
CREATE INDEX idx_notices_pub ON notices(active, published_at);
