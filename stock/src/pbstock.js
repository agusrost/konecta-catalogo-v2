// Stock de Planta Baja (picking) "en vivo": lo informa maspedidos (Zeus) en su lista de productos.
// Formato: un producto por renglón separado por <br>, campos separados por " - ":
// CÓDIGO - descripción - ... - <x> - <y> - <url de la foto>. Stock Planta Baja = x + y.
export const PB_URL = "https://api2.maspedidos.com.ar/Konecta/productos";

export function leerMaspedidos(texto) {
  const items = {};
  for (const rec of texto.replace(/^﻿/, "").split(/<br\s*\/?>/i)) {
    const f = rec.split(" - ");
    if (f.length < 4) continue;
    const code = f[0].trim().toUpperCase();
    // Stock de Planta Baja = suma de los dos últimos números antes de la foto (coincide con "PLANTA BAJA - ALMAC." de Zeus)
    const a = Number(String(f[f.length - 3]).trim()), b = Number(String(f[f.length - 2]).trim());
    if (!code || !Number.isFinite(a) || !Number.isFinite(b)) continue;
    const v = a + b;
    items[code] = v;
  }
  return items;
}

async function guardarDoc(env, id, doc) {
  const u = await env.DB.prepare("UPDATE meta SET v = CAST(v AS INTEGER) + 1 WHERE k = 'seq' RETURNING v").first();
  await env.DB.prepare("INSERT INTO docs (c, id, d, u) VALUES ('config', ?, ?, ?) ON CONFLICT(c, id) DO UPDATE SET d = excluded.d, u = excluded.u").bind(id, JSON.stringify(doc), Number(u.v)).run();
}

export async function actualizarPB(env, motivo = "automática") {
  const intento = Date.now();
  try {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 60000);
    let r;
    try { r = await fetch(env.PB_URL || PB_URL, { headers: { "user-agent": "konecta-stock" }, signal: ctrl.signal, cf: { cacheTtl: 0 } }); }
    finally { clearTimeout(t); }
    if (!r.ok) throw new Error(`maspedidos respondió ${r.status}`);
    const items = leerMaspedidos(await r.text());
    const n = Object.keys(items).length;
    if (n < 100) throw new Error(`maspedidos devolvió solo ${n} productos: no se actualiza`);
    const doc = { en: Date.now(), n, items, por: motivo };
    await guardarDoc(env, "pbstock", doc);
    await guardarDoc(env, "pbstock_estado", { en: intento, ok: true, n, por: motivo });
    return { en: doc.en, n };
  } catch (e) {
    const error = e && e.name === "AbortError" ? "maspedidos no respondió en 60 segundos" : String(e.message || e);
    await guardarDoc(env, "pbstock_estado", { en: intento, ok: false, error, por: motivo }).catch(() => {});
    return { error };
  }
}

/* Horarios de lectura: lunes a viernes 07:30, 10:30, 13:30 y 16:30 (hora argentina, UTC-3).
   Devuelve el último horario que ya pasó (ms), o 0. */
export function ultimoHorario(now = Date.now()) {
  const SLOTS = [[7, 30], [10, 30], [13, 30], [16, 30]];
  for (let d = 0; d < 7; d++) {
    const ar = new Date(now - 3 * 3600e3 - d * 864e5);          // fecha "de pared" argentina
    const dow = ar.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    for (let i = SLOTS.length - 1; i >= 0; i--) {
      const t = Date.UTC(ar.getUTCFullYear(), ar.getUTCMonth(), ar.getUTCDate(), SLOTS[i][0] + 3, SLOTS[i][1]);
      if (t <= now) return t;
    }
  }
  return 0;
}

/* Lo llama la revisión de cada 5 minutos: si pasó un horario y todavía no se leyó, lee.
   Si falla, reintenta cada 10 minutos hasta que salga. */
export async function pbSiCorresponde(env) {
  const due = ultimoHorario();
  if (!due) return { omitido: true };
  const doc = await env.DB.prepare("SELECT d FROM docs WHERE c = 'config' AND id = 'pbstock'").first();
  const en = doc ? (JSON.parse(doc.d).en || 0) : 0;
  if (en >= due) return { omitido: "al día" };
  const now = Date.now();
  const last = await env.DB.prepare("SELECT v FROM meta WHERE k = 'pb_try'").first();
  if (last && now - Number(last.v) < 10 * 60e3) return { omitido: "reintento pendiente" };
  await env.DB.prepare("INSERT INTO meta (k, v) VALUES ('pb_try', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(String(now)).run();
  return actualizarPB(env, "automática");
}
