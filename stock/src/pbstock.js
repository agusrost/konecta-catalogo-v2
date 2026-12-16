// Stock de Planta Baja (picking) "en vivo": lo informa maspedidos (Zeus) en su lista de productos.
// Formato: un producto por renglón separado por <br>, campos separados por " - ":
// CÓDIGO - descripción - ... - <stock Planta Baja> - <url de la foto>. Tomamos el anteúltimo campo.
export const PB_URL = "https://api2.maspedidos.com.ar/Konecta/productos";

export function leerMaspedidos(texto) {
  const items = {};
  for (const rec of texto.replace(/^﻿/, "").split(/<br\s*\/?>/i)) {
    const f = rec.split(" - ");
    if (f.length < 4) continue;
    const code = f[0].trim().toUpperCase();
    const v = Number(String(f[f.length - 2]).trim());
    if (!code || !Number.isFinite(v)) continue;
    items[code] = v;
  }
  return items;
}

export async function actualizarPB(env, motivo = "automática") {
  try {
    const r = await fetch(env.PB_URL || PB_URL, { headers: { "user-agent": "konecta-stock" }, cf: { cacheTtl: 0 } });
    if (!r.ok) throw new Error(`maspedidos respondió ${r.status}`);
    const items = leerMaspedidos(await r.text());
    const n = Object.keys(items).length;
    if (n < 100) throw new Error(`maspedidos devolvió solo ${n} productos: no se actualiza`);
    const doc = { en: Date.now(), n, items, por: motivo };
    const u = await env.DB.prepare("UPDATE meta SET v = CAST(v AS INTEGER) + 1 WHERE k = 'seq' RETURNING v").first();
    await env.DB.prepare("INSERT INTO docs (c, id, d, u) VALUES ('config', 'pbstock', ?, ?) ON CONFLICT(c, id) DO UPDATE SET d = excluded.d, u = excluded.u").bind(JSON.stringify(doc), Number(u.v)).run();
    return { en: doc.en, n };
  } catch (e) {
    return { error: String(e.message || e) };
  }
}
