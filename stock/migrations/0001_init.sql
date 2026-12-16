-- Documentos de la app (mismo modelo que tenía en Claude: colección / id / datos JSON).
-- u = número de cambio global, creciente: los navegadores piden "lo que cambió desde u".
CREATE TABLE IF NOT EXISTS docs (
  c TEXT NOT NULL,
  id TEXT NOT NULL,
  d TEXT NOT NULL,
  u INTEGER NOT NULL,
  PRIMARY KEY (c, id)
);
CREATE INDEX IF NOT EXISTS docs_u ON docs (u);

-- Datos sueltos: contador de cambios, clave de sesión, planilla base, estado de la importación.
CREATE TABLE IF NOT EXISTS meta (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL
);
INSERT OR IGNORE INTO meta (k, v) VALUES ('seq', '0');
