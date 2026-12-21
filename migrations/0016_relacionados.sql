-- Productos relacionados: los carga el administrador desde /konconfig/relacionados.
-- Van en una dirección (se muestran solo en el producto configurado) y no dependen de Zeus:
-- la sincronización nunca toca esta tabla. Si un código se da de baja, deja de mostrarse pero la relación queda.
CREATE TABLE IF NOT EXISTS product_related (
  sku         TEXT NOT NULL,
  related_sku TEXT NOT NULL,
  position    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  PRIMARY KEY (sku, related_sku)
);
CREATE INDEX IF NOT EXISTS idx_related_sku ON product_related (sku, position);
