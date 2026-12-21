import { listFor, pickPrice } from './prices';
import { marcaLabel, prettyFamilia, prettyGroup, prettyMarca } from './catalog';
import { FICHA_NOTE, brandInfo, loadBrands } from './marcas';
import { normSku } from './sync';
import type { Role } from './types';

type Row = {
  sku: string; description: string; pieza: string; compatibilidad: string; medida: string; grupo: string; familia: string; marca: string;
  price_list_1: number; price_list_2: number; price_list_4: number | null; stock: number | null; images: string; active: number;
};

export const MAX_RELATED = 12;

async function priceList(db: D1Database, role: Role) {
  const { results } = await db.prepare("SELECT key, value FROM settings WHERE key IN ('price_list_client','price_list_distributor')").all<{ key: string; value: string }>();
  return listFor(role, Object.fromEntries(results.map((r) => [r.key, r.value])));
}

const mini = (p: Row, list: ReturnType<typeof listFor>) => ({
  sku: p.sku, pieza: p.pieza || p.sku, comp: [p.compatibilidad, p.medida].filter(Boolean).join(' · '),
  img: (JSON.parse(p.images || '[]') as string[])[0] ?? null,
  price: pickPrice(list, p), available: (p.stock ?? 0) > 0,
});

// Detalle para el panel lateral. El precio se decide acá, en el servidor, según el rol (invitado: null).
export async function productDetail(db: D1Database, role: Role, sku: string) {
  const p = await db.prepare('SELECT * FROM products WHERE sku = ? AND active = 1').bind(sku).first<Row>();
  if (!p) return null;
  const [list, brands] = await Promise.all([priceList(db, role), loadBrands(db)]);
  const bi = brandInfo(brands, p);
  const [rel, isNew] = await Promise.all([
    db.prepare(`SELECT p.* FROM product_related r JOIN products p ON p.sku = r.related_sku
                WHERE r.sku = ? AND p.active = 1 ORDER BY r.position, r.created_at LIMIT ?`).bind(sku, MAX_RELATED).all<Row>(),
    db.prepare('SELECT 1 AS x FROM new_arrivals WHERE sku = ?').bind(sku).first(),
  ]);
  const datos = [
    ['Código', p.sku],
    ['Grupo', p.grupo ? prettyGroup(p.grupo) : ''],
    ['Familia', p.familia ? prettyFamilia(p.familia) : ''],
    // Estos campos a veces llevan información adicional: se muestran sin título
    // Con "Apto para" arriba no se repite la marca de máquina
    ['', p.marca && !bi.apto ? marcaLabel(brands, p.marca) : ''],
    ['', p.compatibilidad],
    ['', p.medida],
  ].filter(([, v]) => v);
  // La descripción completa solo se muestra si agrega algo a lo que ya está en los datos
  const plain = (t: string) => t.replace(/[|\s]+/g, ' ').trim().toLowerCase();
  const desc = plain(p.description ?? '') === plain([p.pieza, p.compatibilidad, p.medida].join(' ')) ? '' : p.description;
  return {
    sku: p.sku, pieza: p.pieza || p.sku, description: desc,
    images: JSON.parse(p.images || '[]') as string[],
    datos, isNew: !!isNew, available: (p.stock ?? 0) > 0,
    alt: bi.alternativo, apto: bi.apto, part: bi.partBrand, note: bi.alternativo ? FICHA_NOTE : '',
    price: pickPrice(list, p), guest: role === 'guest',
    related: rel.results.map((r) => mini(r, list)),
  };
}

// ---------- Administración ----------
export type AdminItem = { sku: string; pieza: string; comp: string; img: string | null; active: number; familia: string; marca: string };
const adminItem = (p: Row): AdminItem => ({
  sku: p.sku, pieza: p.pieza || p.sku, comp: [p.compatibilidad, p.medida].filter(Boolean).join(' · '),
  img: (JSON.parse(p.images || '[]') as string[])[0] ?? null, active: p.active,
  familia: p.familia ? prettyFamilia(p.familia) : '', marca: p.marca ? prettyMarca(p.marca) : '',
});

export async function adminProduct(db: D1Database, sku: string) {
  const p = await db.prepare('SELECT * FROM products WHERE sku = ?').bind(sku).first<Row>();
  if (!p) return null;
  const rel = await db.prepare(`SELECT r.related_sku AS rsku, p.* FROM product_related r LEFT JOIN products p ON p.sku = r.related_sku
      WHERE r.sku = ? ORDER BY r.position, r.created_at`).bind(sku).all<Row & { rsku: string }>();
  const related = rel.results.map((r) => (r.sku ? adminItem(r) : { sku: r.rsku, pieza: '(ya no está en Zeus)', comp: '', img: null, active: 0, familia: '', marca: '' }));
  // Sugerencias (solo para el administrador): misma compatibilidad primero, después misma familia y marca
  const exclude = [sku, ...related.map((r) => r.sku)];
  const cand = await db.prepare(`
    SELECT * FROM products
    WHERE active = 1 AND sku NOT IN (SELECT value FROM json_each(?1))
      AND ((?2 != '' AND compatibilidad = ?2) OR (familia = ?3 AND marca = ?4 AND grupo = ?5))
    ORDER BY CASE WHEN ?2 != '' AND compatibilidad = ?2 THEN 0 ELSE 1 END, sku
    LIMIT 12`).bind(JSON.stringify(exclude), p.compatibilidad ?? '', p.familia, p.marca, p.grupo).all<Row>();
  return { product: adminItem(p), related, suggestions: cand.results.map(adminItem) };
}

export async function addRelated(db: D1Database, sku: string, codes: string[]) {
  const norms = [...new Set(codes.map(normSku).filter(Boolean))];
  if (!norms.length) return { added: [] as string[], missing: [] as string[], skipped: [] as string[] };
  const found = await db.prepare('SELECT sku, sku_norm FROM products WHERE sku_norm IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify(norms)).all<{ sku: string; sku_norm: string }>();
  const bySku = new Map(found.results.map((r) => [r.sku_norm, r.sku]));
  const missing = codes.filter((c) => !bySku.has(normSku(c)));
  const max = await db.prepare('SELECT COALESCE(MAX(position), 0) AS m, COUNT(*) AS n FROM product_related WHERE sku = ?').bind(sku).first<{ m: number; n: number }>();
  let pos = max?.m ?? 0, count = max?.n ?? 0;
  const added: string[] = [], skipped: string[] = [];
  const now = new Date().toISOString();
  const stmts: D1PreparedStatement[] = [];
  for (const n of norms) {
    const rs = bySku.get(n);
    if (!rs) continue;
    if (rs === sku || count >= MAX_RELATED) { skipped.push(rs); continue; }
    stmts.push(db.prepare('INSERT OR IGNORE INTO product_related (sku, related_sku, position, created_at) VALUES (?, ?, ?, ?)').bind(sku, rs, ++pos, now));
    added.push(rs); count++;
  }
  if (stmts.length) await db.batch(stmts);
  return { added, missing, skipped };
}

export async function removeRelated(db: D1Database, sku: string, related: string) {
  await db.prepare('DELETE FROM product_related WHERE sku = ? AND related_sku = ?').bind(sku, related).run();
}

export async function moveRelated(db: D1Database, sku: string, related: string, dir: -1 | 1) {
  const { results } = await db.prepare('SELECT related_sku FROM product_related WHERE sku = ? ORDER BY position, created_at').bind(sku).all<{ related_sku: string }>();
  const order = results.map((r) => r.related_sku);
  const i = order.indexOf(related), j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return;
  [order[i], order[j]] = [order[j], order[i]];
  await db.batch(order.map((r, k) => db.prepare('UPDATE product_related SET position = ? WHERE sku = ? AND related_sku = ?').bind(k + 1, sku, r)));
}

// Resumen: productos que ya tienen relacionados cargados
export async function relatedOverview(db: D1Database) {
  const { results } = await db.prepare(`
    SELECT r.sku, COALESCE(p.pieza, '') AS pieza, COUNT(*) AS n FROM product_related r LEFT JOIN products p ON p.sku = r.sku
    GROUP BY r.sku ORDER BY MAX(r.created_at) DESC LIMIT 200`).all<{ sku: string; pieza: string; n: number }>();
  return results;
}

export async function adminSearch(db: D1Database, q: string) {
  const n = normSku(q);
  const words = q.split(/\s+/).filter(Boolean).slice(0, 6);
  if (!words.length) return [];
  const { results } = await db.prepare(`
    SELECT * FROM products WHERE active = 1 AND (sku_norm LIKE ? OR (${words.map(() => 'description LIKE ? COLLATE NOCASE').join(' AND ')}))
    ORDER BY CASE WHEN sku_norm = ? THEN 0 WHEN sku_norm LIKE ? THEN 1 ELSE 2 END, sku LIMIT 20`)
    .bind(`${n}%`, ...words.map((w) => `%${w}%`), n, `${n}%`).all<Row>();
  return results.map(adminItem);
}
