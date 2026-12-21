-- Marcas de máquinas ajenas (solo visual). Zeus manda la marca como "03-STIHL", "08-RI STIHL", "41"...
-- Por cada número de marca se guarda si se muestra como marca de MÁQUINA ("Para máquinas Stihl"),
-- un nombre opcional para reemplazar el de Zeus y la marca del repuesto (Konecta / RI) si es segura.
-- No modifica productos ni datos de Zeus/maspedidos.
CREATE TABLE IF NOT EXISTS brand_equiv (
  code       TEXT PRIMARY KEY,          -- número de marca en Zeus: "03", "08"...
  name       TEXT NOT NULL DEFAULT '',  -- vacío = se usa el nombre que manda Zeus
  active     INTEGER NOT NULL DEFAULT 0,
  part_brand TEXT NOT NULL DEFAULT '',  -- '' | 'Konecta' | 'RI'
  updated_at TEXT
);
-- Marcas pedidas como equivalencia (el nombre lo pone Zeus): se arrancan activas
INSERT OR IGNORE INTO brand_equiv (code, active, updated_at) VALUES
  ('03', 1, datetime('now')), ('04', 1, datetime('now')), ('05', 1, datetime('now')), ('08', 1, datetime('now')),
  ('09', 1, datetime('now')), ('41', 1, datetime('now')), ('49', 1, datetime('now')), ('50', 1, datetime('now')),
  ('51', 1, datetime('now')), ('53', 1, datetime('now'));
-- Marcas de componentes: los productos que las mencionan no llevan la etiqueta "Alternativo" automática
INSERT OR IGNORE INTO settings (key, value) VALUES ('component_brands', 'Walbro, Zama, Tillotson, Bosch, NGK, Champion, Huayi, Ruixing, Oregon');
