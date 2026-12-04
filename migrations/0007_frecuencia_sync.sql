-- Cada cuántas horas se actualiza el catálogo desde la API (editable en Ajustes)
INSERT OR IGNORE INTO settings (key, value) VALUES ('sync_every_hours', '3');
