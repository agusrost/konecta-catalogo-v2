import { Hono } from 'hono';
import { searchProducts } from '../lib/catalog';
import { normSku } from '../lib/sync';
import type { Env, Role } from '../lib/types';
import { Shell } from '../views/config';
import { ProductCard, fire } from '../views/site';

// ---------- "Más vendidos": top 20 del mes ----------
// Se carga subiendo en el panel los reportes de ventas del mes (los Excel semanales de Zeus).
// El navegador lee los archivos y suma las unidades por código; acá se guarda el ranking
// con los códigos que están en el catálogo.
const TOP = 20;
const nowIso = () => new Date().toISOString();

async function getSetting(db: D1Database, key: string) {
  return (await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>())?.value ?? '';
}

export const masVendidosAdmin = new Hono<Env>();

masVendidosAdmin.get('/', async (c) => {
  const db = c.env.DB;
  const [{ results }, period, updated] = await Promise.all([
    db.prepare('SELECT b.rank, b.sku, b.qty, p.description FROM best_sellers b LEFT JOIN products p ON p.sku = b.sku ORDER BY b.rank').all<BestRow>(),
    getSetting(db, 'best_sellers_period'), getSetting(db, 'best_sellers_updated_at'),
  ]);
  const ok = c.req.query('ok'), error = c.req.query('error');
  return c.html(<MasVendidosAdminPage rows={results} period={period} updated={updated} msg={ok ? decodeURIComponent(ok) : undefined} error={error ? decodeURIComponent(error) : undefined} />);
});

masVendidosAdmin.post('/guardar', async (c) => {
  const db = c.env.DB;
  const b = await c.req.parseBody();
  const fail = (m: string) => c.redirect('/konconfig/mas-vendidos?error=' + encodeURIComponent(m));
  const period = String(b.periodo ?? '').trim().slice(0, 40);
  let items: { code: string; qty: number }[];
  try { items = JSON.parse(String(b.datos ?? '[]')); } catch { return fail('No se pudieron leer los datos. Volvé a subir los archivos.'); }
  if (!Array.isArray(items) || !items.length) return fail('No hay ventas para guardar.');
  // Sumar por código normalizado (por si el mismo código vino escrito distinto)
  const sum = new Map<string, number>();
  for (const it of items.slice(0, 5000)) {
    const n = normSku(String(it?.code ?? '')); const q = Number(it?.qty);
    if (n && Number.isFinite(q) && q > 0) sum.set(n, (sum.get(n) ?? 0) + q);
  }
  const norms = [...sum.keys()];
  if (!norms.length) return fail('Los archivos no tenían códigos con unidades vendidas.');
  // Solo productos del catálogo (activos y fuera de los grupos internos)
  const { results } = await db.prepare(`SELECT sku, sku_norm FROM products WHERE active = 1
    AND COALESCE(grupo, '') NOT IN ('', 'Mercado Libre Lomas') AND sku_norm IN (SELECT value FROM json_each(?))`)
    .bind(JSON.stringify(norms)).all<{ sku: string; sku_norm: string }>();
  const ranked = results.map((r) => ({ sku: r.sku, qty: sum.get(r.sku_norm) ?? 0 })).sort((a, b) => b.qty - a.qty || a.sku.localeCompare(b.sku)).slice(0, TOP);
  if (!ranked.length) return fail('Ninguno de los códigos vendidos está en el catálogo. Revisá que la columna elegida sea la de códigos.');
  await db.batch([
    db.prepare('DELETE FROM best_sellers'),
    ...ranked.map((r, i) => db.prepare('INSERT INTO best_sellers (rank, sku, qty) VALUES (?, ?, ?)').bind(i + 1, r.sku, r.qty)),
    db.prepare("UPDATE settings SET value = ? WHERE key = 'best_sellers_period'").bind(period),
    db.prepare("UPDATE settings SET value = ? WHERE key = 'best_sellers_updated_at'").bind(nowIso()),
  ]);
  return c.redirect('/konconfig/mas-vendidos?ok=' + encodeURIComponent(`Listo: se publicó el top ${ranked.length}${period ? ` de ${period}` : ''}.`));
});

type BestRow = { rank: number; sku: string; qty: number; description: string | null };

export const MasVendidosAdminPage = (p: { rows: BestRow[]; period: string; updated: string; msg?: string; error?: string }) => (
  <Shell tab="masvendidos" msg={p.msg}>
    <h1>Más vendidos</h1>
    <p class="muted">El top {TOP} de la sección "Más vendidos" del sitio. Una vez por mes, subí acá los reportes de ventas semanales de ese mes
      (los Excel "reporte de ventas semanal …" de la carpeta Reportes Ventas de Drive). Se suman las unidades por código y quedan los {TOP} que más se vendieron.</p>
    {p.error && <div class="err">{p.error}</div>}
    <div class="card">
      <h2>Actualizar el ranking</h2>
      <form method="post" action="/konconfig/mas-vendidos/guardar" data-best-form>
        <label for="archivos">Reportes de ventas del mes (podés elegir varios a la vez)</label>
        <input id="archivos" type="file" multiple accept=".xls,.xlsx,.csv" />
        <div data-best-cols style="display:none" class="row">
          <div><label for="colCode">Columna del código</label><select id="colCode"></select></div>
          <div><label for="colQty">Columna de unidades vendidas</label><select id="colQty"></select></div>
        </div>
        <p class="muted" data-best-status></p>
        <div data-best-preview></div>
        <label for="periodo">Mes que se muestra en el sitio</label>
        <input id="periodo" name="periodo" maxlength={40} placeholder="Noviembre 2026" />
        <input type="hidden" name="datos" />
        <p><button class="btn" type="submit" disabled data-best-save>Publicar ranking</button></p>
      </form>
    </div>
    <div class="card">
      <h2>Ranking publicado {p.period && `· ${p.period}`}</h2>
      {p.updated && <p class="muted">Actualizado el {new Date(p.updated).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>}
      {p.rows.length ? (
        <table>
          <thead><tr><th>#</th><th>Código</th><th>Producto</th><th>Unidades</th></tr></thead>
          <tbody>{p.rows.map((r) => <tr><td><b>{r.rank}</b></td><td>{r.sku}</td><td>{r.description ?? '–'}</td><td>{r.qty.toLocaleString('es-AR')}</td></tr>)}</tbody>
        </table>
      ) : <p class="muted">Todavía no se cargó ningún ranking.</p>}
    </div>
    <script src="/vendor/xlsx.full.min.js" defer></script>
    <script src="/js/mas-vendidos-upload.js" defer></script>
  </Shell>
);

// ---------- Página pública ----------
export async function bestSellersPage(db: D1Database, role: Role) {
  const [r, period] = await Promise.all([searchProducts(db, role, { bestSellers: true, limit: TOP }), getSetting(db, 'best_sellers_period')]);
  return { items: r.items, period };
}


export const BestSellersView = (p: { role: Role; items: any[]; period: string }) => (
  <section class="contact">
    <div class="wrap">
      <h1 class="contact__title best__title">{fire(34)} Más vendidos</h1>
      <p class="contact__sub">Los {TOP} repuestos que más se vendieron{p.period ? ` en ${p.period}` : ' en el último mes'}.</p>
      {p.items.length ? (
        <div class="grid grid--4 best__grid">
          {p.items.map((it, i) => (
            <div class="best__item">
              <span class={`best__rank${i < 3 ? ' best__rank--top' : ''}`}>#{i + 1}</span>
              <ProductCard item={it} role={p.role} />
            </div>
          ))}
        </div>
      ) : <p class="empty" style="text-align:center">Pronto vas a ver acá los productos más vendidos del mes.</p>}
    </div>
  </section>
);
