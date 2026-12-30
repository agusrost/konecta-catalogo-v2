// Stock Konecta en Cloudflare: sirve la app, guarda los datos en D1 y pide un acceso único.
// La app usa el mismo modelo de datos que tenía como artifact (colecciones de documentos JSON);
// public/adapter.js traduce sus llamadas a esta API.

import { actualizarVentas } from "./ventas.js";
import { actualizarPB, pbSiCorresponde } from "./pbstock.js";
import { fisico, fisicoCfg, guardarFisicoCfg } from "./fisico.js";
import { listaParaProgramas, sincronizar, traerDePlanilla, config as planillaCfg, fecha } from "./planilla.js";

const COOKIE = "sk_sess";
const SESSION_DAYS = 180;
const COLL_RE = /^[a-z][a-zA-Z0-9_]{0,40}$/;
const ID_RE = /^[^/\s]{1,300}$/;
const enc = new TextEncoder();

const json = (obj, status = 200, extra = {}) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra } });
const rawJson = (text, status = 200) =>
  new Response(text, { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
const sha256 = async s => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));

async function meta(env, k) {
  const r = await env.DB.prepare("SELECT v FROM meta WHERE k = ?").bind(k).first();
  return r ? r.v : null;
}
const setMeta = (env, k, v) => env.DB.prepare("INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(k, v);

async function sessionKey(env) {
  let k = await meta(env, "session_key");
  if (!k) {
    k = hex(crypto.getRandomValues(new Uint8Array(32)));
    await env.DB.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('session_key', ?)").bind(k).run();
    k = await meta(env, "session_key");
  }
  return crypto.subtle.importKey("raw", enc.encode(k), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}
async function sign(env, payload) {
  return hex(await crypto.subtle.sign("HMAC", await sessionKey(env), enc.encode(payload)));
}
function getCookie(req, name) {
  const m = (req.headers.get("cookie") || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? decodeURIComponent(m[1]) : null;
}
async function authed(req, env) {
  const c = getCookie(req, COOKIE); if (!c) return false;
  const [exp, mac] = c.split(".");
  if (!exp || !mac || Number(exp) < Date.now()) return false;
  return mac === await sign(env, "s:" + exp);
}

// Reserva n números de cambio consecutivos y devuelve el último.
async function nextSeq(env, n = 1) {
  const r = await env.DB.prepare("UPDATE meta SET v = CAST(v AS INTEGER) + ? WHERE k = 'seq' RETURNING v").bind(n).first();
  return Number(r.v);
}
const docText = r => `{"c":${JSON.stringify(r.c)},"id":${JSON.stringify(r.id)},"u":${r.u},"d":${r.d}}`;
const newId = () => { const a = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"; const b = crypto.getRandomValues(new Uint8Array(20)); return [...b].map(x => a[x % a.length]).join(""); };

// ---------- páginas ----------
const page = (title, body) => new Response(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Archivo:wght@600;700;800&family=IBM+Plex+Sans:wght@400;500;600&display=swap" rel="stylesheet">
<style>
:root{--ink:#14181d;--muted:#5d6670;--line:#dde1e6;--bg:#eef0f3;--accent:#f2b705;--err:#b3261e}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);font:15px "IBM Plex Sans",system-ui,sans-serif;color:var(--ink)}
.card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:28px 26px;width:min(380px,92vw);box-shadow:0 10px 30px rgba(0,0,0,.06)}
.brand{display:flex;align-items:center;gap:10px;font:800 22px Archivo,sans-serif;margin-bottom:4px}.brand i{display:inline-block;width:12px;height:24px;background:var(--accent);transform:skewX(-14deg);border-radius:2px}
.sub{color:var(--muted);margin:0 0 20px}label{display:block;font-weight:600;font-size:13px;margin:12px 0 6px}
input{width:100%;font:inherit;padding:11px 12px;border:1px solid var(--line);border-radius:9px;background:#fafbfc}input:focus{outline:2px solid var(--accent);border-color:transparent}
button{margin-top:18px;width:100%;font:700 15px Archivo,sans-serif;padding:12px;border:0;border-radius:9px;background:var(--ink);color:#fff;cursor:pointer}
.err{color:var(--err);font-size:13px;margin-top:10px}.hint{color:var(--muted);font-size:13px}
</style></head><body>${body}</body></html>`, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });

const loginPage = (err = "") => page("Stock Konecta · Ingresar", `<form class="card" method="post" action="/login">
<div class="brand"><i></i>Konecta</div><p class="sub">Stock · ingreso del equipo</p>
<label for="u">Usuario</label><input id="u" name="u" autocomplete="username" autocapitalize="none" required autofocus>
<label for="p">Contraseña</label><input id="p" name="p" type="password" autocomplete="current-password" required>
<button>Ingresar</button>${err ? `<div class="err">${err}</div>` : ""}</form>`);

async function appPage(env) {
  const tpl = await (await env.ASSETS.fetch(new Request("https://assets/app.html"))).text();
  const base = (await meta(env, "base")) || '{"rows":[],"desc":{},"pb":{}}';
  const html = tpl.replace("__BASE_JSON__", () => base.replace(/<\//g, "<\\/"));
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

// ---------- API ----------
async function all(env) {
  const seq = Number(await meta(env, "seq")) || 0;
  const { results } = await env.DB.prepare("SELECT c, id, d, u FROM docs").all();
  return rawJson(`{"seq":${seq},"docs":[${results.map(docText).join(",")}]}`);
}
async function changes(env, since) {
  const { results } = await env.DB.prepare("SELECT c, id, d, u FROM docs WHERE u > ? ORDER BY u LIMIT 2000").bind(since).all();
  return rawJson(`{"docs":[${results.map(docText).join(",")}]}`);
}
async function write(env, body, ctx) {
  const { op, c } = body || {}; let { id, data } = body || {};
  if (!COLL_RE.test(c || "")) return json({ code: "bad_collection" }, 400);
  if (!data || typeof data !== "object" || Array.isArray(data)) return json({ code: "bad_data" }, 400);
  if (op === "add") id = newId();
  else if (!ID_RE.test(id || "")) return json({ code: "bad_id" }, 400);
  if (op === "update") {
    const cur = await env.DB.prepare("SELECT d FROM docs WHERE c = ? AND id = ?").bind(c, id).first();
    if (!cur) return json({ code: "not_found", message: "El documento no existe" }, 404);
    data = { ...JSON.parse(cur.d), ...data };
  } else if (op !== "set" && op !== "add") return json({ code: "bad_op" }, 400);
  const d = JSON.stringify(data);
  if (d.length > 1800000) return json({ code: "too_large" }, 413);
  const u = await nextSeq(env);
  await env.DB.prepare("INSERT INTO docs (c, id, d, u) VALUES (?, ?, ?, ?) ON CONFLICT(c, id) DO UPDATE SET d = excluded.d, u = excluded.u").bind(c, id, d, u).run();
  if (c === "pick" && ctx) ctx.waitUntil(sincronizar(env, "cambio de " + (data.por || "la app")));
  return rawJson(`{"id":${JSON.stringify(id)},"docs":[${docText({ c, id, d, u })}]}`);
}
async function importar(env, body) {
  if ((await meta(env, "import_cerrado")) === "1") return json({ code: "import_closed", message: "La importación está cerrada." }, 403);
  const docs = Array.isArray(body.docs) ? body.docs : [];
  const stmts = [];
  if (body.reset) {
    stmts.push(env.DB.prepare("DELETE FROM docs"));
    if (body.base) {
      stmts.push(setMeta(env, "base", JSON.stringify(body.base)));
      stmts.push(setMeta(env, "pick_base", JSON.stringify({ pb: body.base.pb || {}, pw: body.base.pw || {}, pbn: body.base.pbn || {} })));
    }
  }
  if (docs.length > 400) return json({ code: "too_many" }, 413);
  for (const x of docs) if (!COLL_RE.test(x.c || "") || !ID_RE.test(x.id || "") || !x.d || typeof x.d !== "object") return json({ code: "bad_doc", id: x.id }, 400);
  let u = docs.length ? await nextSeq(env, docs.length) - docs.length : 0;
  for (let i = 0; i < docs.length; i += 20) {
    const part = docs.slice(i, i + 20);
    const sql = "INSERT INTO docs (c, id, d, u) VALUES " + part.map(() => "(?, ?, ?, ?)").join(", ") + " ON CONFLICT(c, id) DO UPDATE SET d = excluded.d, u = excluded.u";
    stmts.push(env.DB.prepare(sql).bind(...part.flatMap(x => [x.c, x.id, JSON.stringify(x.d), ++u])));
  }
  if (stmts.length) await env.DB.batch(stmts);
  // lo importado ya está en la planilla: solo se copian los cambios que se hagan desde ahora
  await setMeta(env, "planilla_u", await meta(env, "seq")).run();
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM docs").first();
  return json({ ok: true, guardados: docs.length, total: n.n });
}

const importPage = () => page("Stock Konecta · Importar respaldo", `<div class="card" style="width:min(520px,94vw)">
<div class="brand"><i></i>Importar respaldo</div>
<p class="sub">Carga el archivo de respaldo de la app anterior. <b>Reemplaza todos los datos actuales</b> por los del archivo.</p>
<label for="f">Archivo de respaldo (.json)</label><input id="f" type="file" accept=".json,application/json">
<label for="ok">Escribí REEMPLAZAR para confirmar</label><input id="ok" autocomplete="off">
<button id="go">Importar</button><button id="close" style="background:#fff;color:#14181d;border:1px solid #dde1e6">Cerrar la importación para siempre</button>
<div id="st" class="hint" style="margin-top:14px;white-space:pre-line"></div></div>
<script>
const st = document.getElementById("st");
document.getElementById("go").onclick = async () => {
  const f = document.getElementById("f").files[0];
  if (!f) return st.textContent = "Elegí el archivo.";
  if (document.getElementById("ok").value.trim() !== "REEMPLAZAR") return st.textContent = "Escribí REEMPLAZAR para confirmar.";
  let bk; try { bk = JSON.parse(await f.text()); } catch (e) { return st.textContent = "El archivo no es un respaldo válido."; }
  if (bk.formato !== "stock-konecta-respaldo-1" || !Array.isArray(bk.docs)) return st.textContent = "El archivo no es un respaldo de Stock Konecta.";
  const post = async b => { const r = await fetch("/api/import", {method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify(b)}); const j = await r.json(); if (!r.ok) throw new Error(j.message || j.code || r.status); return j; };
  try {
    let j = await post({reset:true, base:bk.base, docs:[]});
    for (let i = 0; i < bk.docs.length; i += 300) { j = await post({docs:bk.docs.slice(i, i + 300)}); st.textContent = "Importando… " + Math.min(i + 300, bk.docs.length) + " de " + bk.docs.length; }
    const por = {}; bk.docs.forEach(d => por[d.c] = (por[d.c] || 0) + 1);
    st.textContent = "Listo: " + j.total + " documentos en la base.\\n" + Object.entries(por).map(([c, n]) => c + ": " + n).join("\\n") + "\\n\\nYa podés entrar a la app.";
  } catch (e) { st.textContent = "Falló la importación: " + e.message + ". Probá de nuevo (vuelve a empezar de cero)."; }
};
document.getElementById("close").onclick = async () => {
  if (!confirm("Después de esto no se va a poder volver a importar un respaldo. ¿Seguro?")) return;
  const r = await fetch("/api/import/cerrar", {method:"POST"}); st.textContent = r.ok ? "Importación cerrada." : "No se pudo cerrar.";
};
</script>`);

async function apiKey(env) {
  let k = await meta(env, "api_key");
  if (!k) { await env.DB.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('api_key', ?)").bind(hex(crypto.getRandomValues(new Uint8Array(20)))).run(); k = await meta(env, "api_key"); }
  return k;
}
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "x-api-key", "access-control-allow-methods": "GET, OPTIONS" };

const escH = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
async function configPage(env, origin, aviso = "") {
  const cfg = await planillaCfg(env);
  const key = await apiKey(env);
  const fc = await fisicoCfg(env);
  const st = await env.DB.prepare("SELECT d FROM docs WHERE c = 'config' AND id = 'sync'").first();
  const s = st ? JSON.parse(st.d) : null;
  const estado = !s ? "Todavía no se copió nada." : s.error ? `<span style="color:var(--err)">Error (${fecha(s.en)}): ${escH(s.error)}</span>` : `Última copia: ${fecha(s.en)} · ${s.filas ?? 0} fila(s) · ${escH(s.nota || "")}`;
  const link = cfg.planillaId ? `https://docs.google.com/spreadsheets/d/${cfg.planillaId}/edit#gid=0` : "";
  return page("Stock Konecta · Planilla y conexiones", `<div class="card" style="width:min(640px,94vw)">
<div class="brand"><i></i>Planilla y conexiones</div><p class="sub">Picking Serpiente → hoja "Ubicaciones" y otros programas</p>
${aviso ? `<p style="background:#fff7d6;padding:10px;border-radius:8px">${aviso}</p>` : ""}
<label>Copia automática a la planilla</label>
<div class="hint">${cfg.activa ? "<b>Encendida</b>" : "<b>Apagada</b>"} · ${link ? `<a href="${link}" target="_blank">abrir planilla</a>` : "sin planilla"}<br>${estado}</div>
<form method="post" action="/config/sincronizar"><button>Copiar ahora los cambios pendientes</button></form>
<label>Cuenta automática (compartirle la planilla como Editor)</label><input readonly value="${escH(cfg.sa || "falta configurar")}" onclick="this.select()">
<label>Lista de ubicaciones para otros programas</label><input readonly value="${escH(origin)}/api/ubicaciones" onclick="this.select()">
<label>Clave de esa lista</label><input readonly value="${escH(key)}" onclick="this.select()">
<label>Unidades físicas en picking</label>
<div class="hint">Bandeja (sistema de pedidos) y ML (programa de Mercado Libre). Las claves se guardan acá y no se muestran nunca.</div>
<form method="post" action="/config/picking">
<label for="pu">Dirección del sistema de pedidos</label><input id="pu" name="urlPed" placeholder="https://…replit.app" value="${escH(fc.urlPed)}">
<label for="pt">Clave del sistema de pedidos (PICKING_TOKEN_PEDIDOS)</label><input id="pt" name="tokPed" type="password" autocomplete="off" placeholder="${fc.tokPed ? "Cargada ✓ (dejalo vacío para no cambiarla)" : "Pegala acá"}">
<label for="mu">Dirección del programa de Mercado Libre</label><input id="mu" name="urlMl" value="${escH(fc.urlMl)}">
<label for="mt">Clave del programa de Mercado Libre (PICKING_TOKEN_ML)</label><input id="mt" name="tokMl" type="password" autocomplete="off" placeholder="${fc.tokMl ? "Cargada ✓ (dejalo vacío para no cambiarla)" : "Pegala acá"}">
<button>Guardar</button></form>
<label>Ranking de ventas</label><div class="hint">Se renueva solo los lunes desde las 09:43 con los 4 últimos reportes semanales de Zeus (carpeta "Reportes Ventas" de Drive).</div>
<form method="post" action="/config/ventas"><button style="background:#fff;color:#14181d;border:1px solid #dde1e6">Actualizar ranking de ventas ahora</button></form>
<form method="post" action="/config/traer" onsubmit="return prompt('Esto reemplaza todas las ubicaciones y pesos de picking de la app por los de la planilla. Escribí TRAER para confirmar') === 'TRAER'"><button style="background:#fff;color:#14181d;border:1px solid #dde1e6">Traer ubicaciones desde la planilla</button></form>
<p class="hint"><a href="/">← Volver a la app</a></p></div>`);
}

export default {
  async scheduled(event, env, ctx) {
    if (event.cron === "43 12-20 * * 1") ctx.waitUntil(actualizarVentas(env));   // lunes desde las 09:43: ranking de ventas
    else ctx.waitUntil(Promise.all([sincronizar(env, "revisión automática"), pbSiCorresponde(env)]));   // cada 5': planilla pendiente y stock de Planta Baja si ya tocaba
  },
  async fetch(req, env, ctx) {
    const url = new URL(req.url); const p = url.pathname;
    if (p === "/api/ubicaciones" || p === "/api/cajas") {
      if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
      const k = req.headers.get("x-api-key") || url.searchParams.get("key") || "";
      if (!k || k !== await apiKey(env)) return json({ code: "unauthorized", message: "Falta la clave o es incorrecta" }, 401, CORS);
      if (p === "/api/ubicaciones") return json(await listaParaProgramas(env), 200, CORS);
      // Foto de cajas cerradas (la guarda la app sola en config/cajasK) para el sistema de armado
      const r = await env.DB.prepare("SELECT d FROM docs WHERE c = 'config' AND id = 'cajasK'").first();
      return r ? rawJson(r.d) : json({ code: "not_found", message: "Todavía no hay foto de cajas" }, 404, CORS);
    }
    if (p === "/login") {
      if (req.method === "POST") {
        const f = await req.formData();
        const ok = String(f.get("u") || "").trim().toLowerCase() === env.AUTH_USER && await sha256(String(f.get("p") || "")) === env.AUTH_PASS_SHA256;
        if (!ok) return loginPage("Usuario o contraseña incorrectos.");
        const exp = Date.now() + SESSION_DAYS * 864e5;
        const v = `${exp}.${await sign(env, "s:" + exp)}`;
        return new Response(null, { status: 303, headers: { location: "/", "set-cookie": `${COOKIE}=${v}; Path=/; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; Secure; SameSite=Lax` } });
      }
      return loginPage();
    }
    if (p === "/logout") return new Response(null, { status: 303, headers: { location: "/login", "set-cookie": `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax` } });
    if (!(await authed(req, env))) return p.startsWith("/api/") ? json({ code: "unauthorized" }, 401) : Response.redirect(url.origin + "/login", 303);

    try {
      if (p === "/" || p === "/index.html") return appPage(env);
      if (p === "/importar") return importPage();
      if (p === "/api/all" && req.method === "GET") return all(env);
      if (p === "/api/changes" && req.method === "GET") return changes(env, Number(url.searchParams.get("since")) || 0);
      if (p === "/api/write" && req.method === "POST") return write(env, await req.json(), ctx);
      if (p === "/config") return configPage(env, url.origin);
      if (p === "/config/sincronizar" && req.method === "POST") {
        const r = await sincronizar(env, "pedido a mano");
        return configPage(env, url.origin, r.error ? "Error: " + escH(r.error) : r.omitido ? escH(r.omitido) : `Listo: ${r.filas ?? r.cambios ?? 0} fila(s) actualizadas.`);
      }
      if (p === "/api/pbstock/actualizar" && req.method === "POST") return json(await actualizarPB(env, "a mano"));
      if (p === "/api/planilla/sincronizar" && req.method === "POST") return json(await sincronizar(env, "pedido desde la app"));
      if (p === "/config/picking" && req.method === "POST") {
        const f = await req.formData();
        await guardarFisicoCfg(env, { urlPed: f.get("urlPed"), urlMl: f.get("urlMl"), tokPed: f.get("tokPed"), tokMl: f.get("tokMl") });
        return configPage(env, url.origin, "Guardado: unidades físicas en picking.");
      }
      if (p.startsWith("/api/fisico/") && req.method === "GET") return json(await fisico(env, decodeURIComponent(p.slice(12))));
      if (p === "/config/ventas" && req.method === "POST") {
        const r = await actualizarVentas(env, true);
        return configPage(env, url.origin, r.error ? "Error: " + escH(r.error) : `Ranking actualizado: ${r.desde} a ${r.hasta}, ${r.codigos} códigos con ventas.`);
      }
      if (p === "/config/traer" && req.method === "POST") {
        try { const r = await traerDePlanilla(env); return configPage(env, url.origin, `Listo: ${r.codigos} códigos (${r.filas} filas) traídos de la planilla; ${r.alineados} edición(es) de la app alineadas. Recargá la app.`); }
        catch (e) { return configPage(env, url.origin, "Error: " + escH(e.message)); }
      }
      if (p === "/api/import" && req.method === "POST") return importar(env, await req.json());
      if (p === "/api/import/cerrar" && req.method === "POST") { await setMeta(env, "import_cerrado", "1").run(); return json({ ok: true }); }
      if (p === "/app.html") return Response.redirect(url.origin + "/", 302);
      return env.ASSETS.fetch(req);
    } catch (e) {
      return json({ code: "server_error", message: String(e && e.message || e) }, 500);
    }
  }
};
