-- Equivalencias de marca (solo visual). Zeus guarda algunas marcas solo con número ("03", "04"...).
-- Acá se carga el nombre de la marca de MÁQUINA que identifican, para indicar compatibilidad
-- de repuestos alternativos. No modifica productos ni datos de Zeus/maspedidos.
CREATE TABLE IF NOT EXISTS brand_equiv (
  code       TEXT PRIMARY KEY,   -- valor de "marca" en Zeus, por ejemplo "03"
  name       TEXT NOT NULL DEFAULT '',
  active     INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT
);
-- Marcas de componentes: los productos que las mencionan no llevan la etiqueta "Alternativo" automática
INSERT OR IGNORE INTO settings (key, value) VALUES ('component_brands', 'Walbro, Zama, Tillotson, Bosch, NGK, Champion, Huayi, Ruixing, Oregon');
