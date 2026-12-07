-- "Más vendidos": top 20 de códigos por unidades vendidas en el mes.
-- Se carga desde /konconfig/mas-vendidos subiendo los reportes de ventas (Excel) de ese mes.
CREATE TABLE IF NOT EXISTS best_sellers (
  rank INTEGER PRIMARY KEY,
  sku  TEXT NOT NULL,
  qty  REAL NOT NULL
);
INSERT OR IGNORE INTO settings (key, value) VALUES ('best_sellers_period', ''), ('best_sellers_updated_at', '');
