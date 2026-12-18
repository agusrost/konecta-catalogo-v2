-- 18/12/2026: maspedidos agregó un campo numérico al final de cada producto y el lector viejo
-- (que contaba desde la derecha) corrió todo un lugar: la lista 1 mostraba la lista 2 y las
-- categorías quedaron desplazadas. El lector nuevo busca el bloque de precios por su forma.
-- 1) La próxima sincronización aplica la corrección aunque cambien todos los precios.
INSERT INTO settings (key, value) VALUES ('sync_force_next', '1')
  ON CONFLICT(key) DO UPDATE SET value = '1';
-- 2) Se borran los "cambios" falsos que generó la lectura corrida (sincronizaciones con cambios masivos).
DELETE FROM product_events
  WHERE kind IN ('actualizacion', 'reposicion')
    AND sync_id IN (SELECT sync_id FROM product_events WHERE kind = 'actualizacion'
                    GROUP BY sync_id HAVING COUNT(*) > 300);
