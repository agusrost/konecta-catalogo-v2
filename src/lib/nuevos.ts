import { normSku } from './sync';

// Apartado "Nuevos ingresos": lista semanal de códigos nuevos de los últimos N días (60 por defecto).
const nowIso = () => new Date().toISOString();

async function days(db: D1Database) {
  const r = await db.prepare("SELECT value FROM settings WHERE key = 'new_arrivals_days'").first<{ value: string }>();
  return Math.min(365, Math.max(1, Number(r?.value) || 60));
}

// Se corre los lunes a las 6:00 (Argentina) y con el botón del panel
export async function refreshNewArrivals(db: D1Database) {
  const d = await days(db);
  const cutoff = new Date(Date.now() - d * 86400_000).toISOString();
  const now = nowIso();
  const added = await db.prepare(`
    INSERT OR IGNORE INTO new_arrivals (sku, first_seen, source, added_at)
    SELECT sku, first_seen_at, 'auto', ? FROM products
    WHERE active = 1 AND is_baseline = 0 AND first_seen_at >= ?`).bind(now, cutoff).run();
  const removed = await db.prepare('DELETE FROM new_arrivals WHERE first_seen < ?').bind(cutoff).run();
  await db.prepare("UPDATE settings SET value = ? WHERE key = 'new_arrivals_updated_at'").bind(now).run();
  const total = await db.prepare('SELECT COUNT(*) AS n FROM new_arrivals').first<{ n: number }>();
  return { added: added.meta.changes ?? 0, removed: removed.meta.changes ?? 0, total: total?.n ?? 0, days: d };
}

export async function newArrivalSkus(db: D1Database) {
  const { results } = await db.prepare('SELECT sku FROM new_arrivals').all<{ sku: string }>();
  return new Set(results.map((r) => r.sku));
}

// Agregar códigos a mano (por ejemplo, los de una importación que se cargó antes de que existiera el catálogo nuevo)
export async function addManualArrivals(db: D1Database, codes: string[], since: string) {
  const original = new Map(codes.map((c) => [normSku(c), c]));
  const norms = [...original.keys()].filter(Boolean);
  if (!norms.length) return { added: [] as string[], missing: [] as string[] };
  const { results } = await db.prepare('SELECT sku, sku_norm FROM products WHERE sku_norm IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify(norms)).all<{ sku: string; sku_norm: string }>();
  const found = new Map(results.map((r) => [r.sku_norm, r.sku]));
  const now = nowIso();
  const stmts = [...found.values()].map((sku) => db.prepare(`
    INSERT INTO new_arrivals (sku, first_seen, source, added_at) VALUES (?, ?, 'manual', ?)
    ON CONFLICT(sku) DO UPDATE SET first_seen = excluded.first_seen, source = 'manual', added_at = excluded.added_at`).bind(sku, since, now));
  if (stmts.length) await db.batch(stmts);
  return { added: [...found.values()], missing: norms.filter((n) => !found.has(n)).map((n) => original.get(n) ?? n) };
}

// Próximo lunes 6:00 de Argentina (09:00 UTC)
export function nextMonday6(from = new Date()) {
  const d = new Date(from);
  d.setUTCHours(9, 0, 0, 0);
  const add = (1 - d.getUTCDay() + 7) % 7;
  d.setUTCDate(d.getUTCDate() + add);
  if (d <= from) d.setUTCDate(d.getUTCDate() + 7);
  return d.toISOString();
}

export const isWeeklySlot = (t: Date) => t.getUTCDay() === 1 && t.getUTCHours() === 9;
