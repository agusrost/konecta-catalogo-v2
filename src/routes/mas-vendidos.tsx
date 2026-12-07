import { Hono } from 'hono';
import { saveBestSellers, syncBestFromDrive, TOP } from '../lib/best';
import { searchProducts } from '../lib/catalog';
import type { Env, Role } from '../lib/types';
import { Shell } from '../views/config';
import { ProductCard, fire } from '../views/site';

// ---------- "Más vendidos": top 20 del mes ----------
// Se carga subiendo en el panel los reportes de ventas del mes (los Excel semanales de Zeus).
// El navegador lee los archivos y suma las unidades por código; acá se guarda el ranking
// con los códigos que están en el catálogo.

async function getSetting(db: D1Database, key: string) {
  return (await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>())?.value ?? '';
}

export const masVendidosAdmin = new Hono<Env>();

masVendidosAdmin.get('/', async (c) => {
  const db = c.env.DB;
  const [{ results }, period, updated, source, autoError, checked, debug] = await Promise.all([
    db.prepare('SELECT b.rank, b.sku, b.qty, p.description FROM best_sellers b LEFT JOIN products p ON p.sku = b.sku ORDER BY b.rank').all<BestRow>(),
    getSetting(db, 'best_sellers_period'), getSetting(db, 'best_sellers_updated_at'), getSetting(db, 'best_sellers_source'),
    getSetting(db, 'best_sellers_auto_error'), getSetting(db, 'best_sellers_checked_at'), getSetting(db, 'best_sellers_debug'),
  ]);
  let saEmail = ''; try { saEmail = JSON.parse(c.env.GOOGLE_SA_JSON ?? '{}').client_email ?? ''; } catch { /* sin configurar */ }
  const ok = c.req.query('ok'), error = c.req.query('error');
  return c.html(<MasVendidosAdminPage rows={results} period={period} updated={updated} source={source} autoError={autoError} checked={checked} saEmail={saEmail} debug={debug} msg={ok ? decodeURIComponent(ok) : undefined} error={error ? decodeURIComponent(error) : undefined} />);
});

masVendidosAdmin.post('/guardar', async (c) => {
  const b = await c.req.parseBody();
  const fail = (m: string) => c.redirect('/konconfig/mas-vendidos?error=' + encodeURIComponent(m));
  const period = String(b.periodo ?? '').trim().slice(0, 60);
  let items: { code: string; qty: number }[];
  try { items = JSON.parse(String(b.datos ?? '[]')); } catch { return fail('No se pudieron leer los datos. Volvé a subir los archivos.'); }
  if (!Array.isArray(items) || !items.length) return fail('No hay ventas para guardar.');
  try {
    const n = await saveBestSellers(c.env.DB, items.slice(0, 5000), period, 'Carga manual');
    return c.redirect('/konconfig/mas-vendidos?ok=' + encodeURIComponent(`Listo: se publicó el top ${n}${period ? ` de ${period}` : ''}.`));
  } catch (e) { return fail(e instanceof Error ? e.message : 'No se pudo guardar.'); }
});

masVendidosAdmin.post('/drive', async (c) => {
  const r = await syncBestFromDrive(c.env.DB, c.env, true);
  const go = (k: string, m: string) => c.redirect(`/konconfig/mas-vendidos?${k}=` + encodeURIComponent(m));
  if (r.status === 'actualizado') return go('ok', `Actualizado desde Drive con ${r.file}: top ${r.n}.`);
  if (r.status === 'sin-configurar') return go('error', 'Falta conectar Google Drive (ver los pasos en esta página).');
  if (r.status === 'error') return go('error', r.error);
  return go('ok', 'No hay reportes nuevos.');
});

type BestRow = { rank: number; sku: string; qty: number; description: string | null };

const fdt = (iso: string) => iso ? new Date(iso).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

export const MasVendidosAdminPage = (p: { rows: BestRow[]; period: string; updated: string; source: string; autoError: string; checked: string; saEmail: string; debug: string; msg?: string; error?: string }) => (
  <Shell tab="masvendidos" msg={p.msg}>
    <h1>Más vendidos</h1>
    <p class="muted">El top {TOP} de la sección "Más vendidos" del sitio, por unidades vendidas. Solo entran códigos que están en el catálogo.</p>
    {p.error && <div class="err">{p.error}</div>}
    <div class="card">
      <h2>Automático desde Google Drive</h2>
      {p.saEmail ? <>
        <p>Cada hora se revisa la carpeta <b>Reportes Ventas</b>. Cuando aparece un reporte nuevo (hoy, uno por semana, los lunes),
          el ranking se rehace solo con las ventas de ese reporte.</p>
        <p class="muted">Cuenta conectada: <b>{p.saEmail}</b> · Última revisión: {fdt(p.checked) || 'todavía no'}</p>
        {p.autoError && <div class="err">Último problema: {p.autoError}</div>}
        {p.debug && <details style="margin:8px 0"><summary class="muted" style="cursor:pointer">Detalle técnico de la última lectura</summary><pre style="white-space:pre-wrap;font-size:12px;background:#F5F5F7;padding:10px;border-radius:8px;max-height:360px;overflow:auto">{p.debug}</pre></details>}
        <form method="post" action="/konconfig/mas-vendidos/drive"><button class="btn" type="submit">Actualizar ahora desde Drive</button></form>
      </> : <p class="muted">Todavía no está conectado a Google Drive. Mientras tanto, el ranking se puede cargar a mano acá abajo.</p>}
    </div>
    <div class="card">
      <h2>Cargar a mano (opcional)</h2>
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
      {p.updated && <p class="muted">Actualizado el {fdt(p.updated)}{p.source && ` · ${p.source}`}</p>}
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
      <p class="contact__sub">Los {TOP} repuestos que más se vendieron{p.period ? ` en ${p.period}` : ''}.</p>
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
