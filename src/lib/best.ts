import * as XLSX from 'xlsx/xlsx.mjs';
import { downloadFile, driveToken, listReports, parseSA } from './drive';
import { normSku } from './sync';

// Ranking "Más vendidos": suma de unidades por código, top 20 de los que están en el catálogo
export const TOP = 20;
const nowIso = () => new Date().toISOString();

const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const isCode = (h: string) => /^(cod|codigo|cod\.?\s*art|articulo|sku|cod\s*producto|codigo\s*articulo)/.test(h) || h === 'item';
const isQty = (h: string) => /(cant|unid|u\.?\s*vend|vendid)/.test(h) && !/(precio|importe|\$)/.test(h);
const num = (v: unknown) => {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').trim().replace(/\s/g, '');
  if (!s) return NaN;
  if (/^-?[\d.]+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, '');
  return Number(s);
};

// Lee un reporte (xls/xlsx/csv) y devuelve unidades por código.
// 1) Busca la fila de títulos (Código / Cantidad). 2) Si no la encuentra, reconoce la columna de
// códigos porque sus valores coinciden con los del catálogo, y la de unidades como la primera
// columna numérica entera a su derecha.
export function salesFromWorkbook(buf: ArrayBuffer, catalog?: Set<string>) {
  const wb = XLSX.read(new Uint8Array(buf), { type: 'array' });
  const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
  // Período del reporte ("DESDE FECHA : 30/11/2026 - HASTA FECHA : 07/12/2026")
  const head = rows.slice(0, 15).map((x) => (x || []).join(' ')).join(' ');
  const m = head.match(/DESDE\s*FECHA\s*:?\s*(\d{2}\/\d{2}\/\d{4}).*?HASTA\s*FECHA\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i);
  const range = m ? { from: m[1], to: m[2] } : null;
  const collect = (start: number, c: number, q: number) => {
    const items: { code: string; qty: number }[] = [];
    for (let i = start; i < rows.length; i++) {
      const code = String(rows[i]?.[c] ?? '').trim(); const qty = num(rows[i]?.[q]);
      if (code && !/^total/i.test(code) && Number.isFinite(qty) && qty > 0) items.push({ code, qty });
    }
    return items;
  };
  for (let r = 0; r < Math.min(rows.length, 60); r++) {
    const hs = (rows[r] || []).map(norm);
    const c = hs.findIndex(isCode), q = hs.findIndex(isQty);
    if (c >= 0 && q >= 0) { const items = collect(r + 1, c, q); if (items.length) return { items, range, how: `títulos en la fila ${r + 1}` }; }
  }
  if (catalog?.size) {
    const width = Math.max(...rows.slice(0, 400).map((x) => (x || []).length), 0);
    let best = -1, bestHits = 0;
    for (let c = 0; c < width; c++) {
      let hits = 0;
      for (const row of rows) { const v = String(row?.[c] ?? '').trim(); if (v && catalog.has(normSku(v))) hits++; }
      if (hits > bestHits) { bestHits = hits; best = c; }
    }
    if (best >= 0 && bestHits >= 5) {
      const dataRows = rows.filter((row) => catalog.has(normSku(String(row?.[best] ?? '').trim())));
      // Títulos cercanos a los datos, para preferir una columna llamada Cantidad / Unidades
      const firstIdx = rows.findIndex((row) => catalog.has(normSku(String(row?.[best] ?? '').trim())));
      const headerish = rows.slice(Math.max(0, firstIdx - 4), firstIdx).map((row) => (row || []).map(norm));
      let q = -1;
      for (let c = 0; c < width && q < 0; c++) if (c !== best && headerish.some((h) => isQty(h[c] ?? ''))) q = c;
      if (q < 0) {
        for (let c = best + 1; c < width; c++) {
          const vals = dataRows.map((row) => num(row?.[c])).filter((v) => Number.isFinite(v));
          if (vals.length >= dataRows.length * 0.8 && vals.every((v) => Number.isInteger(v) && v >= 0) && vals.some((v) => v > 0)) { q = c; break; }
        }
      }
      if (q >= 0) {
        const items = dataRows.map((row) => ({ code: String(row[best]).trim(), qty: num(row[q]) })).filter((x) => Number.isFinite(x.qty) && x.qty > 0);
        if (items.length) return { items, range, how: `columna ${best + 1} = código, columna ${q + 1} = unidades (reconocidas por los datos)` };
      }
    }
  }
  const sample = rows.slice(0, 30).map((x, i) => `${i + 1}: ${(x || []).map((v) => String(v).trim()).join(' | ')}`).join('\n');
  const err = new Error('No encontré las columnas de código y cantidad en el reporte.') as Error & { sample?: string };
  err.sample = sample.slice(0, 4000);
  throw err;
}

export async function saveBestSellers(db: D1Database, items: { code: string; qty: number }[], period: string, source: string) {
  const sum = new Map<string, number>();
  for (const it of items) {
    const n = normSku(String(it.code)); const q = Number(it.qty);
    if (n && Number.isFinite(q) && q > 0) sum.set(n, (sum.get(n) ?? 0) + q);
  }
  if (!sum.size) throw new Error('No había códigos con unidades vendidas.');
  const { results } = await db.prepare(`SELECT sku, sku_norm FROM products WHERE active = 1
    AND COALESCE(grupo, '') NOT IN ('', 'Mercado Libre Lomas') AND sku_norm IN (SELECT value FROM json_each(?))`)
    .bind(JSON.stringify([...sum.keys()])).all<{ sku: string; sku_norm: string }>();
  const ranked = results.map((r) => ({ sku: r.sku, qty: sum.get(r.sku_norm) ?? 0 }))
    .sort((a, b) => b.qty - a.qty || a.sku.localeCompare(b.sku)).slice(0, TOP);
  if (!ranked.length) throw new Error('Ninguno de los códigos vendidos está en el catálogo.');
  const set = (k: string, v: string) => db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, v);
  await db.batch([
    db.prepare('DELETE FROM best_sellers'),
    ...ranked.map((r, i) => db.prepare('INSERT INTO best_sellers (rank, sku, qty) VALUES (?, ?, ?)').bind(i + 1, r.sku, r.qty)),
    set('best_sellers_period', period), set('best_sellers_updated_at', nowIso()), set('best_sellers_source', source),
  ]);
  return ranked.length;
}

const dmy = (iso: string) => { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };

// Automático: toma el reporte más nuevo de la carpeta de Drive. Si ya se procesó, no hace nada.
export async function syncBestFromDrive(db: D1Database, env: { GOOGLE_SA_JSON?: string; DRIVE_REPORTS_FOLDER?: string }, force = false) {
  const set = (k: string, v: string) => db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, v).run();
  const sa = parseSA(env.GOOGLE_SA_JSON);
  if (!sa || !env.DRIVE_REPORTS_FOLDER) return { status: 'sin-configurar' as const };
  try {
    const token = await driveToken(sa);
    const files = await listReports(token, env.DRIVE_REPORTS_FOLDER);
    const latest = files[0];
    if (!latest) throw new Error('La carpeta de Drive no tiene reportes de ventas.');
    const last = (await db.prepare("SELECT value FROM settings WHERE key = 'best_sellers_drive_file'").first<{ value: string }>())?.value;
    await set('best_sellers_checked_at', nowIso());
    if (!force && last === latest.id) return { status: 'sin-cambios' as const, file: latest.name };
    const { results: cat } = await db.prepare('SELECT sku_norm FROM products').all<{ sku_norm: string }>();
    const { items, how, range } = salesFromWorkbook(await downloadFile(token, latest.id), new Set(cat.map((r) => r.sku_norm)));
    await set('best_sellers_debug', `${latest.name}: ${how}`);
    const fecha = latest.name.match(/(\d{4}-\d{2}-\d{2})/)?.[1];
    const period = range ? `la semana del ${range.from.slice(0, 5)} al ${range.to}` : fecha ? `la última semana (reporte del ${dmy(fecha)})` : 'la última semana';
    const n = await saveBestSellers(db, items, period, `Drive: ${latest.name}`);
    await set('best_sellers_drive_file', latest.id);
    await set('best_sellers_auto_error', '');
    return { status: 'actualizado' as const, file: latest.name, n };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await set('best_sellers_auto_error', `${new Date().toISOString()} · ${msg}`.slice(0, 600));
    const sample = (e as { sample?: string })?.sample;
    if (sample) await set('best_sellers_debug', sample);
    return { status: 'error' as const, error: msg };
  }
}
