import { brandInfo, codesForQuery, loadBrands, machineOf, partOfMarca, type Brands } from './marcas';
import { normSku } from './sync';
import type { Role } from './types';
import { listFor, pickPrice } from './prices';
import { newArrivalSkus } from './nuevos';

export type CatalogItem = {
  sku: string; pieza: string; compatibilidad: string; medida: string; grupo: string; familia: string; marca: string;
  images: string[]; price: number | null; isNew: boolean; firstSeen: string;
  alt: boolean; apto: string | null; part: string | null;   // repuesto alternativo / "Apto para: máquinas X" (solo con equivalencia activa)
};

type Row = {
  sku: string; pieza: string; compatibilidad: string; medida: string; grupo: string; familia: string; marca: string;
  price_list_1: number; price_list_2: number; price_list_4: number | null; images: string; first_seen_at: string; is_baseline: number;
  description: string;
};

async function settings(db: D1Database) {
  const { results } = await db.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>();
  return Object.fromEntries(results.map((r) => [r.key, r.value]));
}

// Única función que decide qué precio sale del servidor: el invitado nunca recibe uno
export async function searchProducts(db: D1Database, role: Role, opts: { q?: string; familia?: string; grupo?: string; marca?: string; page?: number; limit?: number; onlyNew?: boolean; codigos?: string[]; bestSellers?: boolean }) {
  const [s, brands] = await Promise.all([settings(db), loadBrands(db)]);
  const limit = Math.min(60, Math.max(1, opts.limit ?? 24));
  const page = Math.max(1, opts.page ?? 1);
  const nuevos = await newArrivalSkus(db);

  const where = ['active = 1'];
  const binds: unknown[] = [];
  const orderBinds: unknown[] = [];
  let order = 'sku';
  if (opts.grupo) { const raws = groupRaw(opts.grupo); where.push(`grupo IN (${raws.map(() => '?').join(',')})`); binds.push(...raws); }
  if (opts.familia) { where.push('familia = ?'); binds.push(opts.familia); }
  if (opts.marca) { where.push('marca = ?'); binds.push(opts.marca); }
  if (opts.codigos?.length) {
    where.push('sku_norm IN (SELECT value FROM json_each(?))');
    binds.push(JSON.stringify(opts.codigos.map(normSku)));
  }
  // Nuevos ingresos: la lista semanal (lunes 6:00), del más reciente al más viejo
  if (opts.onlyNew) { where.push('sku IN (SELECT sku FROM new_arrivals)'); order = '(SELECT first_seen FROM new_arrivals na WHERE na.sku = products.sku) DESC, sku'; }
  // Más vendidos: el top del mes, en orden de ranking
  if (opts.bestSellers) { where.push('sku IN (SELECT sku FROM best_sellers)'); order = '(SELECT rank FROM best_sellers b WHERE b.sku = products.sku), sku'; }
  const q = (opts.q ?? '').trim();
  // Buscar el nombre de una marca de máquina ("stihl") trae los productos de esa equivalencia activa
  const brandMatches = q ? codesForQuery(brands, q) : [];
  if (q) {
    const n = normSku(q);
    // Cada palabra tiene que aparecer en la descripción, o el texto coincide con el comienzo del SKU
    const words = q.split(/\s+/).filter(Boolean).slice(0, 6);
    // el número de marca es lo que va antes del guion: "03-STIHL" → "03"
    const byBrand = brandMatches.length ? ` OR TRIM(substr(marca, 1, instr(marca || '-', '-') - 1)) IN (${brandMatches.map(() => '?').join(',')})` : '';
    where.push(`(sku_norm LIKE ? OR (${words.map(() => 'description LIKE ? COLLATE NOCASE').join(' AND ')})${byBrand})`);
    binds.push(`${n}%`, ...words.map((w) => `%${w}%`), ...brandMatches.map((m) => m.code));
    order = 'CASE WHEN sku_norm = ? THEN 0 WHEN sku_norm LIKE ? THEN 1 ELSE 2 END, sku';
    orderBinds.push(n, `${n}%`);
  }
  const sqlWhere = where.join(' AND ');
  const [rows, total] = await Promise.all([
    db.prepare(`SELECT * FROM products WHERE ${sqlWhere} ORDER BY ${order} LIMIT ? OFFSET ?`)
      .bind(...binds, ...orderBinds, limit, (page - 1) * limit).all<Row>(),
    db.prepare(`SELECT COUNT(*) AS n FROM products WHERE ${sqlWhere}`).bind(...binds).first<{ n: number }>(),
  ]);
  const list = listFor(role, s);
  const items: CatalogItem[] = rows.results.map((p) => ({
    sku: p.sku, pieza: p.pieza, compatibilidad: p.compatibilidad, medida: p.medida,
    grupo: p.grupo, familia: p.familia, marca: p.marca, images: JSON.parse(p.images || '[]'),
    price: pickPrice(list, p),
    isNew: nuevos.has(p.sku),
    firstSeen: p.first_seen_at,
    ...altOf(brands, p),
  }));
  return { total: total?.n ?? 0, page, limit, items, brandMatches: brandMatches.map((m) => m.name) };
}

export async function familias(db: D1Database) {
  const { results } = await db.prepare(
    "SELECT familia, COUNT(*) AS n FROM products WHERE active = 1 AND familia != '' GROUP BY familia ORDER BY n DESC"
  ).all<{ familia: string; n: number }>();
  return results;
}

// "02- MOTOSIERRAS" -> "Motosierras"
// Zeus guarda los nombres sin acentos; acá se corrigen solo para mostrarlos
const ACENTOS: Record<string, string> = {
  'grupos electrogenos': 'Grupos electrógenos', 'cortadora de cesped': 'Cortadoras de césped',
  'vibro apisonador': 'Vibroapisonadores', 'motor estacionario': 'Motores estacionarios',
};
export const prettyFamilia = (f: string) => {
  const s = f.replace(/^\d+\s*-\s*/, '').trim().toLowerCase();
  return ACENTOS[s] ?? s.charAt(0).toUpperCase() + s.slice(1);
};

// ---------- Índice: Grupo › Máquina › Marca, ordenado por el número de código de Zeus ----------
// Mismo orden que el índice del catálogo anterior. Los grupos eléctricos (103 a 111) se agrupan en
// "09- ELECTRICIDAD" como hacía ese catálogo; "Mercado Libre Lomas" es interno y no va al índice.
const ELECTRICIDAD = '09- ELECTRICIDAD';
const ELECTRIC_RAW = ['103', '106', '109', '110', '111'];
const HIDDEN_GROUPS = ['', 'Mercado Libre Lomas'];

export const groupKey = (raw: string) => (ELECTRIC_RAW.includes(raw) ? ELECTRICIDAD : raw);
export const groupRaw = (key: string) => (key === ELECTRICIDAD ? ELECTRIC_RAW : [key]);
const codeNum = (s: string) => { const m = s.match(/^(\d+)\s*-/); return m ? Number(m[1]) : 999; };
const byCode = (a: string, b: string) => codeNum(a) - codeNum(b) || a.localeCompare(b, 'es');

const titleCase = (s: string) => {
  const t = s.replace(/^\d+\s*-\s*/, '').trim().toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
};
export const prettyGroup = (k: string) => titleCase(k);
const altOf = (b: Brands, p: { grupo: string; marca: string; description: string }) => {
  const i = brandInfo(b, p);
  return { alt: i.alternativo, apto: i.apto, part: i.partBrand };
};
// Etiqueta de marca para menú, títulos y fichas: con equivalencia activa, "Para máquinas X"
export const marcaLabel = (b: Brands, m: string) => {
  const name = machineOf(b, m);
  if (!name) return prettyMarca(m);
  const part = partOfMarca(b, m);
  return part ? `${part} para máquinas ${name}` : `Para máquinas ${name}`;
};
// Marcas: Zeus guarda algunas solo con número (los nombres se quitaron por motivos legales)
export const prettyMarca = (m: string) => {
  if (/^\d+$/.test(m.trim())) return `Marca ${m.trim()}`;
  const words = m.replace(/^\d+\s*-\s*/, '').trim().toLowerCase().replace(/\s*\/\s*/g, ' / ').split(' ');
  return words.map((w) => (w === 'ri' || w === 'jmp' ? w.toUpperCase() : w === 'maquinas' ? 'Máquinas' : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
};

export type IndexNode = { key: string; label: string; count: number; familias: { key: string; label: string; count: number; marcas: { key: string; label: string; machine: string | null; count: number }[] }[] };

export async function indexTree(db: D1Database): Promise<IndexNode[]> {
  const [{ results }, brands] = await Promise.all([db.prepare(
    "SELECT grupo, familia, marca, COUNT(*) AS n FROM products WHERE active = 1 GROUP BY grupo, familia, marca"
  ).all<{ grupo: string; familia: string; marca: string; n: number }>(), loadBrands(db)]);
  const groups = new Map<string, Map<string, Map<string, number>>>();
  for (const r of results) {
    if (HIDDEN_GROUPS.includes(r.grupo ?? '')) continue;
    const g = groupKey(r.grupo);
    const f = r.familia || 'Sin clasificar';
    if (!groups.has(g)) groups.set(g, new Map());
    const fams = groups.get(g)!;
    if (!fams.has(f)) fams.set(f, new Map());
    const m = r.marca || '';
    fams.get(f)!.set(m, (fams.get(f)!.get(m) ?? 0) + r.n);
  }
  return [...groups.keys()].sort(byCode).map((g) => {
    const fams = groups.get(g)!;
    const familias = [...fams.keys()].sort(byCode).map((f) => {
      const ms = fams.get(f)!;
      const marcas = [...ms.keys()].filter(Boolean).sort(byCode).map((m) => ({ key: m, label: marcaLabel(brands, m), machine: machineOf(brands, m), count: ms.get(m)! }));
      return { key: f, label: prettyFamilia(f), count: [...ms.values()].reduce((a, b) => a + b, 0), marcas };
    });
    return { key: g, label: prettyGroup(g), count: familias.reduce((a, f) => a + f.count, 0), familias };
  });
}

// ---------- Catálogo completo para la portada, en el orden del índice ----------
export type CatalogSection = {
  key: string; label: string; anchor: string;
  familias: { key: string; label: string; anchor: string; marcas: { key: string; label: string; machine: string | null; anchor: string; items: CatalogItem[] }[] }[];
};

const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const anchorOf = (...parts: string[]) => parts.map(slug).join('--');

export async function catalogSections(db: D1Database, role: Role): Promise<{ sections: CatalogSection[]; total: number }> {
  const [tree, s, rows, nuevos, brands] = await Promise.all([
    indexTree(db),
    settings(db),
    db.prepare('SELECT * FROM products WHERE active = 1 ORDER BY sku').all<Row>(),
    newArrivalSkus(db),
    loadBrands(db),
  ]);
  const list = listFor(role, s);
  const bucket = new Map<string, CatalogItem[]>();
  for (const p of rows.results) {
    if (HIDDEN_GROUPS.includes(p.grupo ?? '')) continue;
    const k = `${groupKey(p.grupo)}|${p.familia || 'Sin clasificar'}|${p.marca || ''}`;
    if (!bucket.has(k)) bucket.set(k, []);
    bucket.get(k)!.push({
      sku: p.sku, pieza: p.pieza, compatibilidad: p.compatibilidad, medida: p.medida,
      grupo: p.grupo, familia: p.familia, marca: p.marca, images: JSON.parse(p.images || '[]'),
      price: pickPrice(list, p), isNew: nuevos.has(p.sku), firstSeen: p.first_seen_at,
      ...altOf(brands, p),
    });
  }
  let total = 0;
  const sections = tree.map((g) => ({
    key: g.key, label: g.label, anchor: anchorOf(g.key),
    familias: g.familias.map((f) => {
      const marcaKeys = f.marcas.length ? f.marcas.map((m) => m.key) : [''];
      // productos sin marca dentro de una máquina que sí tiene marcas
      if (f.marcas.length && bucket.has(`${g.key}|${f.key}|`)) marcaKeys.push('');
      return {
        key: f.key, label: f.label, anchor: anchorOf(g.key, f.key),
        marcas: marcaKeys.map((m) => {
          const items = bucket.get(`${g.key}|${f.key}|${m}`) ?? [];
          total += items.length;
          return { key: m, label: m ? marcaLabel(brands, m) : '', machine: m ? machineOf(brands, m) : null, anchor: anchorOf(g.key, f.key, m || 'otros'), items };
        }).filter((m) => m.items.length),
      };
    }).filter((f) => f.marcas.length),
  })).filter((g) => g.familias.length);
  return { sections, total };
}

// Sugerencias del buscador: código que empieza con lo escrito, o descripción que contiene todas las palabras
export async function suggestProducts(db: D1Database, q: string) {
  const r = await searchProducts(db, 'guest', { q, limit: 8 });
  return { total: r.total, items: r.items.map((i) => ({ sku: i.sku, pieza: i.pieza, comp: [i.compatibilidad, i.medida].filter(Boolean).join(' · '), img: i.images[0] ?? null })) };
}
