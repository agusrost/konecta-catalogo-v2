-- Quita "Mercado Libre Lomas" (dato interno de Zeus) del final de las descripciones ya guardadas.
-- La sincronización ya lo limpia al leer la API; esto deja igual lo que estaba cargado,
-- así no se registra como un cambio de descripción.
UPDATE products SET description = rtrim(substr(description, 1, length(description) - length(' - Mercado Libre Lomas')))
  WHERE description LIKE '% - Mercado Libre Lomas';
UPDATE products SET medida = CASE WHEN medida LIKE '- Mercado Libre Lomas' THEN ''
  ELSE rtrim(substr(medida, 1, length(medida) - length(' - Mercado Libre Lomas'))) END
  WHERE medida LIKE '%- Mercado Libre Lomas';
UPDATE products SET compatibilidad = CASE WHEN compatibilidad LIKE '- Mercado Libre Lomas' THEN ''
  ELSE rtrim(substr(compatibilidad, 1, length(compatibilidad) - length(' - Mercado Libre Lomas'))) END
  WHERE compatibilidad LIKE '%- Mercado Libre Lomas';
UPDATE products SET pieza = rtrim(substr(pieza, 1, length(pieza) - length(' - Mercado Libre Lomas')))
  WHERE pieza LIKE '% - Mercado Libre Lomas';
