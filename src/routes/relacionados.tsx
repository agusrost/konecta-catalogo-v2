import { Hono } from 'hono';
import { addRelated, adminProduct, adminSearch, moveRelated, productDetail, relatedOverview, removeRelated, type AdminItem } from '../lib/related';
import type { Env } from '../lib/types';
import { Shell } from '../views/config';

// ---------- Detalle de producto para el panel lateral (público) ----------
export const productoApi = new Hono<Env>();
productoApi.get('/:sku', async (c) => {
  const d = await productDetail(c.env.DB, c.get('role'), c.req.param('sku'));
  c.header('Cache-Control', 'private, no-store');
  return d ? c.json(d) : c.json({ error: 'No encontrado' }, 404);
});

// ---------- Configuración › Relacionados ----------
export const relacionadosAdmin = new Hono<Env>();
const back = (sku: string, msg?: string) => `/konconfig/relacionados?sku=${encodeURIComponent(sku)}${msg ? `&ok=${encodeURIComponent(msg)}` : ''}`;

relacionadosAdmin.get('/', async (c) => {
  const db = c.env.DB;
  const q = (c.req.query('q') ?? '').trim().slice(0, 60);
  const sku = c.req.query('sku') ?? '';
  const [results, detail, overview] = await Promise.all([
    q ? adminSearch(db, q) : Promise.resolve(null),
    sku ? adminProduct(db, sku) : Promise.resolve(null),
    relatedOverview(db),
  ]);
  const ok = c.req.query('ok');
  return c.html(<RelacionadosPage q={q} results={results} detail={detail} overview={overview} msg={ok ?? undefined} />);
});

relacionadosAdmin.post('/agregar', async (c) => {
  const b = await c.req.parseBody();
  const sku = String(b.sku ?? '');
  const codes = String(b.codigos ?? '').split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean).slice(0, 40);
  const r = await addRelated(c.env.DB, sku, codes);
  const parts = [r.added.length ? `Agregados: ${r.added.join(', ')}` : 'No se agregó ninguno'];
  if (r.missing.length) parts.push(`No existen en el catálogo: ${r.missing.join(', ')}`);
  if (r.skipped.length) parts.push(`Omitidos (es el mismo producto o se llegó al máximo de 12): ${r.skipped.join(', ')}`);
  return c.redirect(back(sku, parts.join(' · ')));
});

relacionadosAdmin.post('/quitar', async (c) => {
  const b = await c.req.parseBody();
  await removeRelated(c.env.DB, String(b.sku), String(b.rel));
  return c.redirect(back(String(b.sku), `Se quitó ${b.rel}`));
});

relacionadosAdmin.post('/mover', async (c) => {
  const b = await c.req.parseBody();
  await moveRelated(c.env.DB, String(b.sku), String(b.rel), b.dir === 'arriba' ? -1 : 1);
  return c.redirect(back(String(b.sku)));
});

const Thumb = (p: { it: AdminItem }) => (
  <span class="rthumb">{p.it.img ? <img src={p.it.img} alt="" loading="lazy" /> : null}</span>
);

const RelacionadosPage = (p: {
  q: string; results: AdminItem[] | null; msg?: string;
  detail: Awaited<ReturnType<typeof adminProduct>>;
  overview: { sku: string; pieza: string; n: number }[];
}) => (
  <Shell tab="relacionados" msg={p.msg}>
    <style dangerouslySetInnerHTML={{ __html: `
      .rthumb{width:44px;height:44px;border-radius:8px;background:#F5F5F7;display:inline-flex;align-items:center;justify-content:center;overflow:hidden;flex:none}
      .rthumb img{width:90%;height:90%;object-fit:contain;mix-blend-mode:multiply}
      .ritem{display:flex;align-items:center;gap:12px;padding:8px 0;border-bottom:1px solid var(--line)}
      .ritem:last-child{border-bottom:0}.ritem .tx{flex:1;min-width:0}.ritem .tx b{margin-right:6px}
      .ritem form{margin:0;flex:none}.ritem .acts{display:flex;gap:6px}
      .rgrid{display:grid;grid-template-columns:1fr 1fr;gap:20px}@media (max-width:900px){.rgrid{grid-template-columns:1fr}}
      a.ritem{text-decoration:none;color:inherit}a.ritem:hover{background:#FAFAFA}
      textarea{width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:8px;font:inherit}
    ` }} />
    <h1>Productos relacionados</h1>
    <p class="muted">Elegí un producto y cargale los códigos relacionados. Se muestran en su panel de detalle, debajo de la ficha, en el orden que pongas acá
      (máximo 12). Solo aparecen en el producto que configurás. Si un producto no tiene relacionados, en la web no se muestra nada.</p>

    <form method="get" action="/konconfig/relacionados" class="card">
      <label for="rq">Buscar producto por código o nombre</label>
      <div class="row"><input id="rq" name="q" value={p.q} placeholder="17072, arnés, carburador..." autofocus={!p.detail} /><button class="btn" type="submit" style="flex:0">Buscar</button></div>
      {p.results && (p.results.length
        ? <div style="margin-top:12px">{p.results.map((it) => (
            <a class="ritem" href={`/konconfig/relacionados?sku=${encodeURIComponent(it.sku)}`}>
              <Thumb it={it} /><span class="tx"><b>{it.sku}</b>{it.pieza}<br /><span class="muted">{[it.familia, it.marca, it.comp].filter(Boolean).join(' · ')}</span></span>
            </a>))}</div>
        : <p class="muted">No hay productos que coincidan.</p>)}
    </form>

    {p.detail && (
      <>
        <div class="card">
          <div class="ritem" style="border:0"><Thumb it={p.detail.product} />
            <span class="tx"><span class="muted">Configurando</span><br /><b>{p.detail.product.sku}</b>{p.detail.product.pieza}
              <br /><span class="muted">{[p.detail.product.familia, p.detail.product.marca, p.detail.product.comp].filter(Boolean).join(' · ')}</span></span>
          </div>
        </div>
        <div class="rgrid">
          <div class="card">
            <h2>Relacionados ({p.detail.related.length}/12)</h2>
            {p.detail.related.length ? p.detail.related.map((it, i) => (
              <div class="ritem"><Thumb it={it} />
                <span class="tx"><b>{it.sku}</b>{it.pieza}{!it.active && <span class="tag baja" style="margin-left:6px">no se muestra</span>}<br /><span class="muted">{it.comp}</span></span>
                <span class="acts">
                  <form method="post" action="/konconfig/relacionados/mover"><input type="hidden" name="sku" value={p.detail!.product.sku} /><input type="hidden" name="rel" value={it.sku} /><input type="hidden" name="dir" value="arriba" />
                    <button class="btn light" type="submit" disabled={i === 0} title="Subir" aria-label={`Subir ${it.sku}`}>↑</button></form>
                  <form method="post" action="/konconfig/relacionados/mover"><input type="hidden" name="sku" value={p.detail!.product.sku} /><input type="hidden" name="rel" value={it.sku} /><input type="hidden" name="dir" value="abajo" />
                    <button class="btn light" type="submit" disabled={i === p.detail!.related.length - 1} title="Bajar" aria-label={`Bajar ${it.sku}`}>↓</button></form>
                  <form method="post" action="/konconfig/relacionados/quitar"><input type="hidden" name="sku" value={p.detail!.product.sku} /><input type="hidden" name="rel" value={it.sku} />
                    <button class="btn light" type="submit" aria-label={`Quitar ${it.sku}`}>Quitar</button></form>
                </span>
              </div>)) : <p class="muted">Todavía no tiene. En la web no se muestra la sección.</p>}
            <form method="post" action="/konconfig/relacionados/agregar" style="margin-top:16px">
              <input type="hidden" name="sku" value={p.detail.product.sku} />
              <label for="rc">Agregar códigos (separados por coma, espacio o renglón)</label>
              <textarea id="rc" name="codigos" rows={2} placeholder="14001, 14004"></textarea>
              <p><button class="btn" type="submit">Agregar</button></p>
            </form>
          </div>
          <div class="card">
            <h2>Sugerencias</h2>
            <p class="muted" style="margin-top:0">Misma compatibilidad, o misma familia y marca. Solo las ves vos: en la web aparecen únicamente las que agregues.</p>
            {p.detail.suggestions.length ? p.detail.suggestions.map((it) => (
              <div class="ritem"><Thumb it={it} />
                <span class="tx"><b>{it.sku}</b>{it.pieza}<br /><span class="muted">{it.comp}</span></span>
                <form method="post" action="/konconfig/relacionados/agregar"><input type="hidden" name="sku" value={p.detail!.product.sku} /><input type="hidden" name="codigos" value={it.sku} />
                  <button class="btn light" type="submit" aria-label={`Agregar ${it.sku}`}>+ Agregar</button></form>
              </div>)) : <p class="muted">No hay sugerencias para este producto.</p>}
          </div>
        </div>
      </>
    )}

    <div class="card">
      <h2>Productos con relacionados ({p.overview.length})</h2>
      {p.overview.length
        ? <table><thead><tr><th>Código</th><th>Producto</th><th>Relacionados</th></tr></thead>
            <tbody>{p.overview.map((r) => <tr><td><a href={`/konconfig/relacionados?sku=${encodeURIComponent(r.sku)}`}><b>{r.sku}</b></a></td><td>{r.pieza}</td><td>{r.n}</td></tr>)}</tbody></table>
        : <p class="muted">Todavía no cargaste ninguno.</p>}
    </div>
  </Shell>
);
