-- Flyers de ejemplo que pasó Konecta, precargados para la ventana emergente de la portada.
-- Las imágenes las sube a R2 el script de publicación (seed/flyers -> flyers/inicial/).
-- Se pueden desactivar o borrar desde /config/novedades como cualquier otro flyer.
INSERT INTO flyers (batch_id, title, page, pages, pdf_key, image_key, width, height, active, created_at, codes) VALUES
  ('inicial', 'Cabezales portatanza de carga rápida', 1, 1, 'flyers/inicial/cabezales.webp', 'flyers/inicial/cabezales.webp', 1080, 1918, 1, '2026-12-04T00:00:00.000Z', 'CR-17007, CR-17008, CR-17009, CR-17010'),
  ('inicial', 'Juego de calibres y cabezal de desmalezadora', 1, 1, 'flyers/inicial/calibres.webp', 'flyers/inicial/calibres.webp', 1080, 1919, 1, '2026-12-04T00:00:01.000Z', '14050'),
  ('inicial', 'Tapa de arranque eléctrico para GN 5,5/6,5 hp', 1, 1, 'flyers/inicial/arranque-gn.webp', 'flyers/inicial/arranque-gn.webp', 1080, 1918, 1, '2026-12-04T00:00:02.000Z', '18001-E'),
  ('inicial', 'Arranque eléctrico para desmalezadoras DC 43/52', 1, 1, 'flyers/inicial/arranque-dc.webp', 'flyers/inicial/arranque-dc.webp', 1080, 1918, 1, '2026-12-04T00:00:03.000Z', '17013-E'),
  ('inicial', 'Arnés profesional reforzado', 1, 1, 'flyers/inicial/arnes.webp', 'flyers/inicial/arnes.webp', 1080, 1920, 1, '2026-12-04T00:00:04.000Z', '17261');
