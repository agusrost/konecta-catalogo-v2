// Ranking de ventas: cada lunes toma los 4 últimos "reporte de ventas semanal AAAA-MM-DD.xls" de Zeus
// (carpeta "Reportes Ventas" de Drive), suma unidades por código y guarda config/ventas y ventas/<semana>.
import * as XLSX from "xlsx/xlsx.mjs";
import { googleToken, parseSA } from "./planilla.js";

export const CARPETA_VENTAS = "1S_N8f_2TV28xdHHx4tX_RStYScioPBY1";
const RANK = /^\d{1,3}(?:\.\d{3})*\s*º$/;
const dmyToIso = s => { const [d, m, y] = s.split("/"); return `${y}-${m}-${d}`; };
const plusDays = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// Lee un reporte (ArrayBuffer) → {desde, total, unidades: Map código→u., desc: Map código→descripción}
export function leerReporte(buf, nombre = "") {
  const wb = XLSX.read(new Uint8Array(buf), { type: "array" });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: "" });
  const head = rows.slice(0, 15).map(r => r.join(" ")).join(" ");
  const m = head.match(/DESDE FECHA\s*:\s*(\d\d\/\d\d\/\d{4})/);
  if (!m) throw new Error(`${nombre} no parece un reporte de ventas semanal`);
  let qc = -1;
  for (const r of rows.slice(0, 40)) { const i = r.findIndex(v => String(v).trim().toUpperCase() === "CANTIDAD"); if (i >= 0) { qc = i; break; } }
  if (qc < 0) throw new Error(`${nombre}: no encontré la columna CANTIDAD`);
  const unidades = new Map(), desc = new Map(); let total = null, todo = 0;
  for (const r of rows) {
    if (String(r.find(v => /TOTALES GENERALES/.test(String(v))) ?? "")) { const t = Number(r[qc]); if (Number.isFinite(t)) total = t; continue; }
    if (!RANK.test(String(r[0]).trim())) continue;
    const code = String(r[2] ?? "").trim(); const q = Number(r[qc]);
    if (!code || !Number.isFinite(q)) continue;
    todo += q;
    if (!/[A-Za-z0-9]/.test(code)) continue;   // filas sin código real (ej. "*")
    unidades.set(code, (unidades.get(code) || 0) + q);
    const d = r.slice(3, qc).find(v => typeof v === "string" && v.trim());
    if (d) desc.set(code, d.trim());
  }
  const suma = Math.round(todo);
  if (total != null && Math.abs(total - suma) > 0.5) throw new Error(`${nombre}: la suma ${suma} no coincide con TOTALES GENERALES ${total}`);
  return { desde: dmyToIso(m[1]), total: suma, unidades, desc };
}

// Arma los documentos igual que el script semanal que se usaba
export function armarRanking(reportes, archivos, now = Date.now()) {
  const semanas = [], acc = new Map(), DES = new Map(), docs = [];
  reportes.forEach((r, i) => {
    const items = [...r.unidades].map(([k, v]) => [k, Math.round(v)]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    docs.push({ c: "ventas", id: r.desde, d: { desde: r.desde, hasta: plusDays(r.desde, 6), archivo: archivos[i], items, total: r.total, en: now, por: "Actualización semanal" } });
    semanas.push(r.desde);
    for (const [k, v] of r.unidades) acc.set(k, (acc.get(k) || 0) + v);
    for (const [k, v] of r.desc) DES.set(k, v);
  });
  semanas.sort();
  const items = [...acc].filter(([k, v]) => k.toUpperCase() !== "ENVIO" && v > 0).map(([k, v]) => [k, Math.round(v), DES.get(k) || ""])
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  docs.push({ c: "config", id: "ventas", d: { desde: semanas[0], hasta: plusDays(semanas.at(-1), 6), semanas, items, en: now, por: "Actualización semanal" } });
  return docs;
}

async function guardar(env, docs) {
  const u = await env.DB.prepare("UPDATE meta SET v = CAST(v AS INTEGER) + ? WHERE k = 'seq' RETURNING v").bind(docs.length).first();
  let n = Number(u.v) - docs.length;
  await env.DB.batch(docs.map(x => env.DB.prepare("INSERT INTO docs (c, id, d, u) VALUES (?, ?, ?, ?) ON CONFLICT(c, id) DO UPDATE SET d = excluded.d, u = excluded.u").bind(x.c, x.id, JSON.stringify(x.d), ++n)));
}

// force=false: no hace nada si el ranking ya incluye la última semana disponible
export async function actualizarVentas(env, force = false) {
  const sa = parseSA(env.GOOGLE_SA_JSON);
  if (!sa) return { error: "Falta la cuenta automática de Google." };
  try {
    const token = await googleToken(sa, "https://www.googleapis.com/auth/drive.readonly");
    const q = `'${env.CARPETA_VENTAS || CARPETA_VENTAS}' in parents and trashed = false and name contains 'reporte de ventas semanal'`;
    const r = await fetch(`https://www.googleapis.com/drive/v3/files?${new URLSearchParams({ q, orderBy: "name desc", pageSize: "20", fields: "files(id,name)", supportsAllDrives: "true", includeItemsFromAllDrives: "true" })}`, { headers: { authorization: `Bearer ${token}` } });
    if (!r.ok) throw new Error(`No se pudo listar la carpeta de reportes (${r.status}). ¿Está compartida con ${sa.client_email}?`);
    const files = (await r.json()).files.filter(f => /\d{4}-\d\d-\d\d/.test(f.name))
      .sort((a, b) => b.name.match(/\d{4}-\d\d-\d\d/)[0].localeCompare(a.name.match(/\d{4}-\d\d-\d\d/)[0])).slice(0, 4);
    if (files.length < 4) throw new Error("Hay menos de 4 reportes semanales en la carpeta.");
    const actual = await env.DB.prepare("SELECT d FROM docs WHERE c = 'config' AND id = 'ventas'").first();
    const ultimaFecha = files[0].name.match(/\d{4}-\d\d-\d\d/)[0];
    if (!force && actual && (JSON.parse(actual.d).hasta || "") >= plusDays(ultimaFecha, -1)) return { omitido: "El ranking ya está al día.", hasta: JSON.parse(actual.d).hasta };
    const reportes = [];
    for (const f of files) {
      const b = await fetch(`https://www.googleapis.com/drive/v3/files/${f.id}?alt=media&supportsAllDrives=true`, { headers: { authorization: `Bearer ${token}` } });
      if (!b.ok) throw new Error(`No se pudo bajar ${f.name} (${b.status}).`);
      reportes.push(leerReporte(await b.arrayBuffer(), f.name));
    }
    const docs = armarRanking(reportes, files.map(f => f.name));
    await guardar(env, docs);
    const cfg = docs.at(-1).d;
    return { desde: cfg.desde, hasta: cfg.hasta, codigos: cfg.items.length, top5: cfg.items.slice(0, 5) };
  } catch (e) {
    return { error: String(e.message || e) };
  }
}
