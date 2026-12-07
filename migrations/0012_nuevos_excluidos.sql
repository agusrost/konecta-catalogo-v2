-- Códigos que se quitaron a mano del apartado "Nuevos ingresos": la actualización semanal no los
-- vuelve a agregar. Solo vuelven si se agregan otra vez a mano desde /config/nuevos.
CREATE TABLE IF NOT EXISTS new_arrivals_excluded (
  sku        TEXT PRIMARY KEY,
  removed_at TEXT NOT NULL
);
