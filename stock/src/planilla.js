// Picking Serpiente: ubicaciones actuales de Planta Baja, lista para otros programas
// y copia automática a la planilla de Google (hoja "Ubicaciones").
//
// Las ubicaciones salen de: planilla base importada (pb/pw) → config/picking (formato viejo)
// → colección "pick" (una edición por código). Lo último manda, igual que en la app.

const FIRST = 807;            // primera fila de datos de la hoja "Ubicaciones"
const HOJA = "Ubicaciones";
const HIST_SHEET_ID = 777001; // hoja "Historial ubicaciones"
const UBIC_SHEET_ID = 0;      // hoja "Ubicaciones"
const TZ = "America/Argentina/Buenos_Aires";

export const up = v => String(v ?? "").trim().toUpperCase();
export const pkId = k => [...k].map(ch => /[A-Za-z0-9_\-.:@+]/.test(ch) ? ch : "~" + ch.codePointAt(0).toString(16).padStart(4, "0")).join("");
export function serp(pas, lado, col) {
  const p = Number(pas), c = Number(col);
  if (!String(pas).trim() || !String(col).trim() || isNaN(p) || isNaN(c)) return null;
  return p * 1000 + (up(lado) === "I" ? c : 1000 - c);
}
const locTxt = l => l.slice(0, 4).join("-");

async function meta(env, k) {
  const r = await env.DB.prepare("SELECT v FROM meta WHERE k = ?").bind(k).first();
  return r ? r.v : null;
}
const setMeta = (env, k, v) => env.DB.prepare("INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(k, String(v));

// ---------- ubicaciones actuales ----------
export async function pickBase(env) {
  let s = await meta(env, "pick_base");
  if (!s) {
    const b = JSON.parse((await meta(env, "base")) || "{}");
    s = JSON.stringify({ pb: b.pb || {}, pw: b.pw || {}, pbn: b.pbn || {} });
    await setMeta(env, "pick_base", s).run();
  }
  return JSON.parse(s);
}

export async function ubicacionesActuales(env) {
  const base = await pickBase(env);
  const out = new Map();
  const put = (c, locs, peso) => {
    const k = up(c); if (!k) return;
    const prev = out.get(k) || { c: base.pbn?.[k] || c, locs: [], peso: "" };
    out.set(k, { c: prev.c, locs: locs ?? prev.locs, peso: peso ?? prev.peso });
  };
  for (const [c, locs] of Object.entries(base.pb || {})) put(c, locs.map(l => l.slice(0, 4).map(up)), base.pw?.[up(c)] ?? base.pw?.[c] ?? "");
  for (const [c, w] of Object.entries(base.pw || {})) if (!out.has(up(c))) put(c, [], String(w));
  const cfg = await env.DB.prepare("SELECT d FROM docs WHERE c = 'config' AND id = 'picking'").first();
  if (cfg) for (const e of JSON.parse(cfg.d).lista || []) put(e.c, (e.locs || []).map(l => l.slice(0, 4).map(up)), undefined);
  const { results } = await env.DB.prepare("SELECT d FROM docs WHERE c = 'pick'").all();
  for (const r of results) {
    const d = JSON.parse(r.d);
    put(d.c, (d.locs || []).map(l => l.slice(0, 4).map(up)), d.peso != null ? String(d.peso) : undefined);
    out.get(up(d.c)).c = d.c;
  }
  return out;
}

export async function listaParaProgramas(env) {
  const m = await ubicacionesActuales(env);
  const items = [];
  for (const [k, x] of m) {
    if (k === "-" || !k) continue;
    const locs = x.locs.filter(l => l.some(v => v && v !== "-"));
    items.push({
      codigo: x.c,
      ubicacion: locs[0] ? locTxt(locs[0]) : "",
      serpiente: locs[0] ? serp(...locs[0]) : null,
      ubicaciones: locs.map(l => ({ texto: locTxt(l), pasillo: l[0], lado: l[1], columna: l[2], estante: l[3], serpiente: serp(...l) })),
      peso: x.peso || ""
    });
  }
  items.sort((a, b) => a.codigo.localeCompare(b.codigo));
  return { generado: new Date().toISOString(), total: items.length, items };
}

// ---------- Google ----------
const b64url = buf => { const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf); let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const encJ = o => b64url(new TextEncoder().encode(JSON.stringify(o)));
export function parseSA(json) { try { const sa = JSON.parse(json || ""); return sa.client_email && sa.private_key ? sa : null; } catch { return null; } }

export async function googleToken(sa, scope = "https://www.googleapis.com/auth/spreadsheets") {
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${encJ({ alg: "RS256", typ: "JWT" })}.${encJ({ iss: sa.client_email, scope, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  const der = Uint8Array.from(atob(sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), ch => ch.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${b64url(sig)}` }) });
  const j = await r.json().catch(() => ({}));
  if (!j.access_token) throw new Error("Google no dio acceso: " + (j.error_description || j.error || r.status));
  return j.access_token;
}
export async function gfetch(token, url, body) {
  const r = await fetch(url, body ? { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) } : { headers: { authorization: `Bearer ${token}` } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = j.error?.message || r.status;
    const proj = /project (\d+)/.exec(String(m));
    if (/has not been used|is disabled/.test(String(m)) && proj) throw new Error(`Falta activar "Google Sheets API" en la cuenta de Google del catálogo: https://console.developers.google.com/apis/api/sheets.googleapis.com/overview?project=${proj[1]}`);
    if (r.status === 403 || r.status === 404) throw new Error(`La planilla no deja escribir a la cuenta automática (${m}). Hay que compartirla como Editor con ${"{SA}"}.`);
    throw new Error("Google Sheets: " + m);
  }
  return j;
}
const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets/";
export async function leerHoja(token, sheetId) {
  const j = await gfetch(token, `${SHEETS}${sheetId}/values/${encodeURIComponent(`'${HOJA}'!B${FIRST}:T`)}?valueRenderOption=UNFORMATTED_VALUE`);
  return (j.values || []).map(r => [...r, ...Array(19).fill("")].slice(0, 19).map(v => String(v ?? "")));
}

// ---------- cálculo de cambios (mismo criterio que la sincronización diaria que se usaba) ----------
function num(v) {
  const t = String(v).trim();
  const s = /^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t.replace(",", ".");
  if (s === "") return null;
  const n = Number(s); return isNaN(n) ? null : n;
}
const same = (a, b) => { const na = num(a), nb = num(b); return na != null && nb != null ? Math.abs(na - nb) < 1e-9 : up(a) === up(b); };
function cell(v) {
  const s = String(v ?? "").trim();
  if (s === "") return {};
  if (/^-?(0|[1-9]\d*)([.,]\d+)?$/.test(s)) return { userEnteredValue: { numberValue: Number(s.replace(",", ".")) } };
  return { userEnteredValue: { stringValue: s } };
}
export function fecha(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms || 0)).map(x => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}
const upd = (r, col, values) => ({ updateCells: { start: { sheetId: UBIC_SHEET_ID, rowIndex: r - 1, columnIndex: col }, rows: [{ values: values.map(cell) }], fields: "userEnteredValue" } });

// rows: valores de B807:T (19 columnas). docs: ediciones {c, locs, peso, por, en}. Devuelve requests de batchUpdate.
export function armarCambios(rows, docs) {
  let last = 0;
  rows.forEach((r, i) => { if (r[0].trim()) last = i; });
  const lastRow = FIRST + last;
  const byCode = new Map();
  rows.slice(0, last + 1).forEach((r, i) => { const k = up(r[0]); if (k) { if (!byCode.has(k)) byCode.set(k, []); byCode.get(k).push(FIRST + i); } });
  // una sola vez por código: la edición más nueva
  const ult = new Map();
  for (const d of [...docs].sort((a, b) => (a.en || 0) - (b.en || 0))) ult.set(up(d.c), d);
  const reqs = [], hist = []; let changed = 0, appended = 0, next = lastRow + 1;
  for (const d of [...ult.values()].sort((a, b) => (a.en || 0) - (b.en || 0))) {
    const k = up(d.c), por = d.por || "", f = fecha(d.en);
    const want = (d.locs || []).map(l => l.slice(0, 4).map(up)).filter(l => l.some(v => v));
    const peso = String(d.peso ?? "").trim();
    const have = byCode.get(k) || [];
    const target = want.length ? want : [["-", "-", "-", "-"]];
    const antesLoc = have.map(r => rows[r - FIRST].slice(1, 5).map(v => v.trim()).join("-")).join(", ") || "(no estaba)";
    const antesPeso = (have.map(r => rows[r - FIRST][11].trim()).find(v => v)) || "";
    let touched = false;
    have.forEach((r, i) => {
      const cur = rows[r - FIRST];
      const loc = target[i] || ["-", "-", "-", "-"];
      let ch = false;
      if (![0, 1, 2, 3].every(j => same(cur[j + 1], loc[j]))) { reqs.push(upd(r, 2, loc)); ch = true; }
      if (!same(cur[11], peso) && !(cur[11].trim() === "" && peso === "")) { reqs.push(upd(r, 12, [peso])); ch = true; }
      if (ch) { reqs.push(upd(r, 18, [por, f])); changed++; touched = true; }
    });
    for (const loc of target.slice(have.length)) {
      if (!have.length && loc.every(v => v === "-")) continue;
      const r = next++;
      reqs.push({ copyPaste: { source: { sheetId: UBIC_SHEET_ID, startRowIndex: lastRow - 1, endRowIndex: lastRow, startColumnIndex: 0, endColumnIndex: 20 }, destination: { sheetId: UBIC_SHEET_ID, startRowIndex: r - 1, endRowIndex: r, startColumnIndex: 0, endColumnIndex: 20 }, pasteType: "PASTE_FORMULA" } });
      reqs.push(upd(r, 1, [d.c, ...loc]));
      reqs.push(upd(r, 7, [""]));
      reqs.push(upd(r, 9, ["", ""]));
      reqs.push(upd(r, 12, [peso, "", "", "", ""]));
      reqs.push(upd(r, 18, [por, f]));
      appended++; changed++; touched = true;
    }
    if (touched) hist.push([f, por, d.c, antesLoc, antesPeso, want.map(l => l.join("-")).join(", ") || "sin ubicación (-)", peso, "", "App Stock Konecta"]);
  }
  if (hist.length) reqs.push({ appendCells: { sheetId: HIST_SHEET_ID, rows: hist.map(h => ({ values: h.map((v, i) => i === 2 ? { userEnteredValue: { stringValue: String(v) } } : cell(v)) })), fields: "userEnteredValue" } });
  return { reqs, hist, changed, appended, lastRow };
}

// ---------- estado y configuración ----------
export async function config(env) {
  const sa = parseSA(env.GOOGLE_SA_JSON);
  const id = (await meta(env, "planilla_id")) ?? env.PLANILLA_ID ?? "";
  const activa = ((await meta(env, "planilla_activa")) ?? env.PLANILLA_ACTIVA ?? "0") === "1";
  return { sa: sa?.client_email || "", planillaId: id, activa, ultimo: Number(await meta(env, "planilla_u")) || 0 };
}

async function escribirEstado(env, est) {
  const u = await env.DB.prepare("UPDATE meta SET v = CAST(v AS INTEGER) + 1 WHERE k = 'seq' RETURNING v").first();
  await env.DB.prepare("INSERT INTO docs (c, id, d, u) VALUES ('config', 'sync', ?, ?) ON CONFLICT(c, id) DO UPDATE SET d = excluded.d, u = excluded.u").bind(JSON.stringify(est), Number(u.v)).run();
}

// Copia a la planilla las ediciones de picking que todavía no pasaron. Se llama después de cada
// cambio de picking y cada 5 minutos (por si una vez falló Google).
export async function sincronizar(env, motivo = "cambio en la app") {
  const cfg = await config(env);
  if (!cfg.activa || !cfg.planillaId) return { omitido: "La copia a la planilla está apagada." };
  const sa = parseSA(env.GOOGLE_SA_JSON);
  if (!sa) return { error: "Falta la cuenta automática de Google." };
  const now = Date.now();
  // un solo proceso a la vez (si quedó trabado, se libera solo al minuto)
  const lock = await env.DB.prepare("INSERT INTO meta (k, v) VALUES ('planilla_lock', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v WHERE CAST(meta.v AS INTEGER) < ? RETURNING v").bind(String(now), now - 60000).first();
  if (!lock) return { omitido: "Ya hay una copia en curso." };
  try {
    let desde = await meta(env, "planilla_u");
    if (desde == null) { desde = await meta(env, "seq"); await setMeta(env, "planilla_u", desde).run(); }
    const { results } = await env.DB.prepare("SELECT d, u FROM docs WHERE c = 'pick' AND u > ? ORDER BY u").bind(Number(desde)).all();
    if (!results.length) return { cambios: 0 };
    const maxU = Math.max(...results.map(r => r.u));
    const docs = results.map(r => JSON.parse(r.d));
    const token = await googleToken(sa);
    const rows = await leerHoja(token, cfg.planillaId);
    const { reqs, hist, changed, appended } = armarCambios(rows, docs);
    for (let i = 0; i < reqs.length; i += 400) await gfetch(token, `${SHEETS}${cfg.planillaId}:batchUpdate`, { requests: reqs.slice(i, i + 400) });
    await setMeta(env, "planilla_u", maxU).run();
    const est = { en: Date.now(), filas: changed, nuevas: appended, por: "Copia automática", nota: motivo, detalle: hist.map(h => `${h[2]}: ${h[3]} → ${h[5]}`).slice(0, 20) };
    await escribirEstado(env, est);
    return est;
  } catch (e) {
    const msg = String(e.message || e).replace("{SA}", sa.client_email);
    await escribirEstado(env, { en: Date.now(), error: msg, por: "Copia automática", nota: motivo }).catch(() => {});
    return { error: msg };
  } finally {
    await env.DB.prepare("DELETE FROM meta WHERE k = 'planilla_lock'").run();
  }
}

// Trae las ubicaciones y pesos de la planilla a la app (para arrancar alineados el día del cambio).
// Los códigos cuya edición en la app no coincide con la planilla quedan como dice la planilla.
export async function traerDePlanilla(env) {
  const cfg = await config(env);
  const sa = parseSA(env.GOOGLE_SA_JSON);
  if (!sa || !cfg.planillaId) throw new Error("Falta la cuenta automática de Google o la planilla.");
  const token = await googleToken(sa);
  let rows;
  try { rows = await leerHoja(token, cfg.planillaId); } catch (e) { throw new Error(String(e.message).replace("{SA}", sa.client_email)); }
  const pb = {}, pw = {}, pbn = {};
  for (const r of rows) {
    const c = r[0].trim(); if (!c) continue;
    const k = up(c);
    if (c !== k) pbn[k] = c;
    const loc = r.slice(1, 5).map(up);
    (pb[c] = pb[c] || []).push([...loc, serp(...loc) ?? 1e12 - 1]);
    if (r[11].trim() && pw[k] == null) pw[k] = r[11].trim();
  }
  const base = JSON.parse((await meta(env, "base")) || "{}");
  Object.assign(base, { pb, pw, pbn: { ...(base.pbn || {}), ...pbn } });
  const actual = new Map();
  for (const [c, locs] of Object.entries(pb)) actual.set(up(c), { locs: locs.map(l => l.slice(0, 4)), peso: pw[up(c)] || "" });
  const { results } = await env.DB.prepare("SELECT id, d FROM docs WHERE c = 'pick'").all();
  const stmts = [setMeta(env, "base", JSON.stringify(base)), setMeta(env, "pick_base", JSON.stringify({ pb, pw, pbn: base.pbn }))];
  let alineados = 0;
  const now = Date.now();
  for (const r of results) {
    const d = JSON.parse(r.d); const p = actual.get(up(d.c)) || { locs: [], peso: "" };
    const igual = JSON.stringify((d.locs || []).map(l => l.slice(0, 4).map(up))) === JSON.stringify(p.locs) && same(d.peso ?? "", p.peso);
    if (igual) continue;
    const nd = { c: d.c, locs: p.locs, peso: p.peso, por: "Planilla", en: now, antes: { locs: d.locs, peso: d.peso } };
    const u = await env.DB.prepare("UPDATE meta SET v = CAST(v AS INTEGER) + 1 WHERE k = 'seq' RETURNING v").first();
    stmts.push(env.DB.prepare("UPDATE docs SET d = ?, u = ? WHERE c = 'pick' AND id = ?").bind(JSON.stringify(nd), Number(u.v), r.id));
    alineados++;
  }
  await env.DB.batch(stmts);
  await setMeta(env, "planilla_u", await meta(env, "seq")).run();
  return { codigos: Object.keys(pb).length, filas: rows.filter(r => r[0].trim()).length, alineados };
}
