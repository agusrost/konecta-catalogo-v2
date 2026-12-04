-- Estado de la solicitud y auditoría de acciones del panel
ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'pendiente'; -- pendiente | aprobado | rechazado
ALTER TABLE users ADD COLUMN reviewed_at TEXT;
UPDATE users SET status = CASE WHEN is_approved = 1 THEN 'aprobado' ELSE 'pendiente' END;

CREATE TABLE admin_actions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  action     TEXT NOT NULL,
  user_id    INTEGER,
  detail     TEXT,
  created_at TEXT NOT NULL,
  ip         TEXT
);

INSERT INTO settings (key, value) VALUES
  ('vendedores', '["Aun no tengo vendedor asignado","Sacha/Ivan","Tamir","Nicolas Rost","Nicolas Valenzuela","Ruben/Carla"]'),
  ('temporary_access_days', '30');
