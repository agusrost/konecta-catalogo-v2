// Unidades físicas en picking: consulta Bandeja (sistema de pedidos) y ML (programa de Mercado Libre)
// desde el servidor, con claves guardadas en la base (nunca se mandan al navegador).
export const ML_URL_DEF = "https://konecta-mercado-libre.replit.app";

async function meta(env, k) { const r = await env.DB.prepare("SELECT v FROM meta WHERE k = ?").bind(k).first(); return r ? r.v : null; }
const setMeta = (env, k, v) => env.DB.prepare("INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(k, String(v));

export async function fisicoCfg(env) {
  return {
    urlPed: (await meta(env, "pk_url_ped")) || "",
    urlMl: (await meta(env, "pk_url_ml")) || ML_URL_DEF,
    tokPed: !!(await meta(env, "pk_tok_ped")),
    tokMl: !!(await meta(env, "pk_tok_ml")),
  };
}
export async function guardarFisicoCfg(env, f) {
  const st = [];
  const url = normUrl;
  if (f.urlPed != null) st.push(setMeta(env, "pk_url_ped", url(f.urlPed)));
  if (f.urlMl != null && url(f.urlMl)) st.push(setMeta(env, "pk_url_ml", url(f.urlMl)));
  if (f.tokPed && String(f.tokPed).trim()) st.push(setMeta(env, "pk_tok_ped", limpiarClave(f.tokPed)));
  if (f.tokMl && String(f.tokMl).trim()) st.push(setMeta(env, "pk_tok_ml", limpiarClave(f.tokMl)));
  if (st.length) await env.DB.batch(st);
}

// Acepta lo que se pegue: sin https://, con la ruta completa de la API o con barra al final.
export function normUrl(v) {
  let u = String(v || "").trim();
  if (!u) return "";
  if (!/^https?:\/\//i.test(u)) u = "https://" + u.replace(/^\/+/, "");
  try { const x = new URL(u); return x.origin + x.pathname.replace(/\/api(\/.*)?$/i, "").replace(/\/+$/, ""); } catch { return u.replace(/\/+$/, ""); }
}

const motivo = (data, txt) => { const m = data && (data.error || data.message || data.detail); const t = m ? String(m) : String(txt || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(); return t ? `: ${t.slice(0, 120)}` : ""; };
const limpiarClave = v => String(v || "").trim().replace(/^(bearer\s+)/i, "").replace(/^["'`]+|["'`]+$/g, "").trim();

async function consultar(base, token, codigo, nombre) {
  const en = Date.now();
  if (!base) return { ok: false, en, error: `Falta la dirección del ${nombre} en Configuración` };
  if (!token) return { ok: false, en, error: `Falta la clave del ${nombre} en Configuración` };
  base = normUrl(base);
  let destino; try { destino = new URL(`${base}/api/picking/codigo/${encodeURIComponent(codigo)}`); } catch { return { ok: false, en, error: `La dirección del ${nombre} no es válida: ${base}` }; }
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(destino, { headers: { authorization: `Bearer ${limpiarClave(token)}`, accept: "application/json" }, signal: ctrl.signal });
    const txt = await r.text();
    let data; try { data = JSON.parse(txt); } catch { data = null; }
    if (r.status === 401 || r.status === 403) return { ok: false, en, error: `El ${nombre} rechazó la clave (${r.status})${motivo(data, txt)}` };
    if (!r.ok) return { ok: false, en, error: `El ${nombre} respondió ${r.status}${data && data.error ? `: ${data.error}` : ""}` };
    if (!data || typeof data !== "object") return { ok: false, en, error: `El ${nombre} no devolvió datos válidos` };
    return { ok: true, en, data };
  } catch (e) {
    return { ok: false, en, error: e && e.name === "AbortError" ? `El ${nombre} no respondió en 20 segundos` : `No se pudo conectar con el ${nombre} (${destino.host}): ${(e && e.message) || "error desconocido"}` };
  } finally { clearTimeout(t); }
}

export async function fisico(env, codigo) {
  const urlPed = (await meta(env, "pk_url_ped")) || "", urlMl = (await meta(env, "pk_url_ml")) || ML_URL_DEF;
  const [ped, ml] = await Promise.all([
    consultar(urlPed, await meta(env, "pk_tok_ped"), codigo, "sistema de pedidos"),
    consultar(urlMl, await meta(env, "pk_tok_ml"), codigo, "programa de Mercado Libre"),
  ]);
  return { codigo, ped, ml };
}
