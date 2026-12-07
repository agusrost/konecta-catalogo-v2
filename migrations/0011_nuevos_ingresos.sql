-- Apartado "Nuevos ingresos": códigos nuevos de los últimos 60 días.
-- Se arma automáticamente una vez por semana (lunes 6:00 de Argentina) con los códigos que la
-- sincronización detectó como nuevos, y se pueden agregar códigos a mano desde /config/nuevos.
CREATE TABLE IF NOT EXISTS new_arrivals (
  sku        TEXT PRIMARY KEY,
  first_seen TEXT NOT NULL,          -- desde cuándo cuenta como nuevo (fecha ISO)
  source     TEXT NOT NULL CHECK (source IN ('auto','manual')),
  added_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_new_arrivals_first_seen ON new_arrivals(first_seen);
UPDATE settings SET value = '60' WHERE key = 'new_arrivals_days';
INSERT OR IGNORE INTO settings (key, value) VALUES ('new_arrivals_updated_at', '');
