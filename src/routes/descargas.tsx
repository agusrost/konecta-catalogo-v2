import { Hono } from 'hono';
import { prettyFamilia } from '../lib/catalog';
import { LEGAL_NOTICE, brandInfo, loadBrands } from '../lib/marcas';
import { listFor, listName, pickPrice } from '../lib/prices';
import type { Env, Role } from '../lib/types';
import { buildXlsx, xlsxResponse, type Column } from '../lib/xlsx';

export const descargas = new Hono<Env>();

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'short', timeStyle: 'short' });
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
const cleanDesc = (d: string) => d.split('|').map((s) => s.trim()).filter(Boolean).join(' · ');
const pretty = (s: string) => s.replace(/^\d+\s*-\s*/, '').trim();

async function priceKey(db: D1Database, role: Role) {
  const { results } = await db.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>();
  return listFor(role, Object.fromEntries(results.map((r) => [r.key, r.value]))) ?? 1;
}

async function lastSync(db: D1Database) {
  const r = await db.prepare("SELECT finished_at FROM sync_runs WHERE status = 'ok' ORDER BY id DESC LIMIT 1").first<{ finished_at: string }>();
  return r?.finished_at ? fmtDate(r.finished_at) : 'sin datos';
}

// Listado general: el invitado lo descarga sin precios; con sesión, con el precio de su lista
descargas.get('/catalogo.xlsx', async (c) => {
  const role = c.get('role');
  const db = c.env.DB;
  const [{ results }, list, sync, brands] = await Promise.all([
    db.prepare("SELECT sku, description, grupo, familia, marca, price_list_1, price_list_2, price_list_4 FROM products WHERE active = 1 ORDER BY familia = '', familia, sku")
      .all<{ sku: string; description: string; grupo: string; familia: string; marca: string; price_list_1: number; price_list_2: number; price_list_4: number | null }>(),
    priceKey(db, role),
    lastSync(db),
    loadBrands(db),
  ]);
  const withPrice = role !== 'guest';
  const columns: Column[] = [
    { header: 'Código', width: 16 },
    { header: 'Descripción', width: 60 },
    { header: 'Máquina', width: 24 },
    { header: 'Rubro', width: 16 },
    // "Marca del repuesto" queda vacía mientras no haya un dato seguro de si es Konecta o RI
    { header: 'Marca del repuesto', width: 18 },
    { header: 'Apto para', width: 22 },
    ...(withPrice ? [{ header: `Precio ${listName(role)}`, width: 16, type: 'money' as const }] : []),
  ];
  const rows = results.map((p) => {
    const bi = brandInfo(brands, p);
    return [
      p.sku, cleanDesc(p.description), p.familia ? prettyFamilia(p.familia) : '', pretty(p.grupo ?? ''),
      bi.partBrand ?? '', bi.apto ? `Máquinas ${bi.apto}` : '',
      ...(withPrice ? [pickPrice(list, p)] : []),
    ];
  });
  const data = buildXlsx([{
    name: 'Productos',
    title: [
      withPrice ? `Konecta Repuestos · Lista de precios ${listName(role)}` : 'Konecta Repuestos · Listado de productos',
      `Precios actualizados al ${sync} · ${results.length} productos${withPrice ? '' : ' · Ingresá en konecta.com.ar para descargarlo con precios'}`,
      LEGAL_NOTICE,
    ],
    columns, rows,
  }]);
  return xlsxResponse(data, `Konecta ${withPrice ? `lista ${listName(role)}` : 'productos'} ${today()}.xlsx`);
});

// Cambios de precios detectados automáticamente en las sincronizaciones con Zeus
descargas.get('/cambios-de-precios.xlsx', async (c) => {
  const role = c.get('role');
  if (role === 'guest') return c.redirect('/ingresar');
  const dias = [7, 15, 30, 60, 90].includes(Number(c.req.query('dias'))) ? Number(c.req.query('dias')) : 30;
  const since = new Date(Date.now() - dias * 86400_000).toISOString();
  const list = await priceKey(c.env.DB, role);
  const { results } = await c.env.DB.prepare(`
    SELECT e.sku, e.created_at, e.old_p1, e.new_p1, e.old_p2, e.new_p2, e.old_p4, e.new_p4, p.description, p.familia
    FROM product_events e JOIN products p ON p.sku = e.sku
    WHERE e.kind = 'actualizacion' AND e.new_p1 IS NOT NULL AND e.created_at > ? AND p.active = 1
    ORDER BY e.id`).bind(since).all<{ sku: string; created_at: string; old_p1: number; new_p1: number; old_p2: number; new_p2: number; old_p4: number | null; new_p4: number | null; description: string; familia: string }>();

  // Si un producto cambió varias veces en el período: primer precio anterior y último precio nuevo
  const bySku = new Map<string, { sku: string; desc: string; fam: string; old: number; new: number; date: string }>();
  for (const r of results) {
    const o = list === 4 ? r.old_p4 : list === 2 ? r.old_p2 : r.old_p1, n = list === 4 ? r.new_p4 : list === 2 ? r.new_p2 : r.new_p1;
    if (o == null || n == null) continue;
    const prev = bySku.get(r.sku);
    if (prev) { prev.new = n; prev.date = r.created_at; }
    else bySku.set(r.sku, { sku: r.sku, desc: cleanDesc(r.description), fam: r.familia ? prettyFamilia(r.familia) : '', old: o, new: n, date: r.created_at });
  }
  const rows = [...bySku.values()].filter((x) => x.old !== x.new)
    .sort((a, b) => a.fam.localeCompare(b.fam) || a.sku.localeCompare(b.sku))
    .map((x) => [x.sku, x.desc, x.fam, x.old, x.new, x.old ? x.new / x.old - 1 : null, fmtDate(x.date)]);
  const data = buildXlsx([{
    name: 'Cambios de precios',
    title: [`Konecta Repuestos · Cambios de precios ${listName(role)}`, `Últimos ${dias} días · ${rows.length} productos con cambios · generado ${fmtDate(new Date().toISOString())}`],
    columns: [
      { header: 'Código', width: 16 }, { header: 'Descripción', width: 56 }, { header: 'Máquina', width: 22 },
      { header: 'Precio anterior', width: 16, type: 'money' }, { header: 'Precio nuevo', width: 16, type: 'money' },
      { header: 'Variación', width: 11, type: 'percent' }, { header: 'Fecha del cambio', width: 18 },
    ],
    rows,
  }]);
  return xlsxResponse(data, `Konecta cambios de precios ${listName(role)} ${today()}.xlsx`);
});
