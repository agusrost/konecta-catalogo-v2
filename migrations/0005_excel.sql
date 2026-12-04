-- Excel adjunto a los avisos
ALTER TABLE notices ADD COLUMN xlsx_key TEXT;
ALTER TABLE notices ADD COLUMN xlsx_name TEXT;
-- Precio anterior y nuevo en cada cambio detectado, para armar el listado automático de cambios
ALTER TABLE product_events ADD COLUMN old_p1 REAL;
ALTER TABLE product_events ADD COLUMN new_p1 REAL;
ALTER TABLE product_events ADD COLUMN old_p2 REAL;
ALTER TABLE product_events ADD COLUMN new_p2 REAL;
