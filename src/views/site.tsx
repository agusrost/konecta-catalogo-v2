import { listName, roleLabel } from '../lib/prices';
import type { Child } from 'hono/jsx';
import type { CatalogItem } from '../lib/catalog';
import { prettyFamilia, prettyGroup, prettyMarca, type IndexNode } from '../lib/catalog';
import type { Role } from '../lib/types';

const money = (n: number) => n.toLocaleString('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2 });

export type Notice = { text: string; link: string | null };

const Icon = {
  search: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>,
  prev: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>,
  next: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>,
  close: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>,
};

export const SitePage = (p: { title: string; description?: string; role: Role; notices: Notice[]; children: Child; scripts?: string[] }) => (
  <html lang="es">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>{p.title}</title>
      {p.description && <meta name="description" content={p.description} />}
      <link rel="stylesheet" href="/css/site.css" />
    </head>
    <body>
      {p.notices.length > 0 && (
        <div class="notice" role="region" aria-label="Avisos">
          {p.notices.map((n, i) => (
            <div class={`notice__item${i === 0 ? ' on' : ''}`} aria-hidden={i === 0 ? undefined : 'true'}>
              {n.link ? <a href={n.link}>{n.text}</a> : n.text}
            </div>
          ))}
        </div>
      )}
      <header class="header">
        <div class="wrap">
          <a class="header__logo" href="/"><img src="/img/konecta-oscuro.png" alt="Konecta Repuestos" width="175" height="28" /></a>
          <nav aria-label="Principal">
            <a href="/indice">Índice</a>
            <a href="/avisos">Avisos</a>
            <a href="/buscar?nuevos=1">Nuevos ingresos</a>
            <a href="/#contacto">Contacto</a>
          </nav>
          {p.role === 'guest'
            ? <div style="display:flex;gap:8px"><a class="btn btn--ghost" href="/registro">Registrarse</a><a class="btn" href="/ingresar">Ingresar</a></div>
            : <form method="post" action="/salir" style="margin:0;display:flex;gap:12px;align-items:center">
                <span class="user-chip">{roleLabel(p.role)}</span>
                <button class="btn btn--ghost" type="submit">Salir</button>
              </form>}
        </div>
      </header>
      <main>{p.children}</main>
      <a class="back" href="/" data-back hidden>← Volver</a>
      <footer class="footer" id="contacto">
        <div class="wrap">
          <span>Konecta Repuestos · Más que repuestos, soluciones</span>
          <span>Ventas <a href="https://wa.me/5491130895601">+54 9 11 3089-5601</a> · Administración <a href="https://wa.me/5491155039409">+54 9 11 5503-9409</a></span>
        </div>
      </footer>
      <script src="/js/site.js" defer></script>
      {(p.scripts ?? []).map((s) => <script src={s} defer></script>)}
    </body>
  </html>
);

export const ProductCard = (p: { item: CatalogItem; role: Role }) => {
  const it = p.item;
  return (
    <article class="card">
      <div class="card__img">
        {it.images[0]
          ? <img src={it.images[0]} alt={`${it.pieza} ${it.compatibilidad}`} loading="lazy" />
          : <span class="card__sku">Sin foto</span>}
        {it.isNew && <span class="badge">Nuevo</span>}
      </div>
      <div class="card__body">
        <span class="card__sku">SKU {it.sku}</span>
        <span class="card__name">{it.pieza || it.sku}</span>
        <span class="card__comp">{[it.compatibilidad, it.medida].filter(Boolean).join(' · ')}</span>
        <div class="card__foot">
          {p.role === 'guest'
            ? <a class="price-login" href="/ingresar">Ingresá para ver precios</a>
            : <span class="price">{it.price ? money(it.price) : 'Consultar'}</span>}
        </div>
      </div>
    </article>
  );
};

export type FlyerItem = { id: number; title: string; image_key: string; codes?: string | null };

export const Showcase = (p: { flyers: FlyerItem[] }) => (
  <section class="showcase" aria-label="Novedades">
    <div class="wrap">
      <div class="showcase__head"><h2 class="fit" data-min="18">Novedades</h2><span class="card__sku">Tocá un flyer para verlo en grande</span></div>
      <div class="stage">
        {p.flyers.map((f, i) => (
          <button class="fly" type="button" data-pos={i === 0 ? '0' : 'hidden'} data-codes={f.codes ?? ''} aria-label={`Ver en grande: ${f.title}`}>
            <img src={`/media/${f.image_key}`} alt={f.title} loading={i < 3 ? 'eager' : 'lazy'} />
          </button>
        ))}
        {p.flyers.length > 1 && <>
          <button class="stage__nav stage__nav--prev" type="button" aria-label="Anterior">{Icon.prev}</button>
          <button class="stage__nav stage__nav--next" type="button" aria-label="Siguiente">{Icon.next}</button>
        </>}
      </div>
      {p.flyers.length > 1 && <div class="dots">{p.flyers.map((f, i) => <button type="button" aria-label={`Flyer ${i + 1}`} aria-current={i === 0 ? 'true' : 'false'}></button>)}</div>}
    </div>
    <div class="viewer" id="viewer" role="dialog" aria-modal="true" aria-label="Flyer ampliado" aria-hidden="true">
      <button class="viewer__close" type="button">{Icon.close} Cerrar</button>
      {p.flyers.length > 1 && <>
        <button class="viewer__nav viewer__prev" type="button" aria-label="Flyer anterior">{Icon.prev}</button>
        <button class="viewer__nav viewer__next" type="button" aria-label="Flyer siguiente">{Icon.next}</button>
      </>}
      <img src="" alt="" />
      <a class="viewer__cta btn" href="/buscar" hidden>Ver en el catálogo</a>
    </div>
  </section>
);

export const SearchBox = (p: { q?: string; big?: boolean }) => (
  <form class="search" method="get" action="/buscar" role="search">
    {Icon.search}
    <label class="sr-only" for="q">Buscar repuestos</label>
    <input id="q" name="q" value={p.q ?? ''} placeholder="Código o repuesto" autocomplete="off" />
    <button class="btn" type="submit">Buscar</button>
  </form>
);

export const HomeView = (p: { role: Role; flyers: FlyerItem[]; nuevos: CatalogItem[]; familias: { familia: string; n: number }[]; total: number }) => (
  <>
    {p.flyers.length > 0 && <Showcase flyers={p.flyers} />}
    <section class="hero">
      <div class="wrap">
        <h1 class="fit" data-min="18">Más que repuestos, soluciones.</h1>
        <p>{p.total.toLocaleString('es-AR')} productos para motosierras, desmalezadoras, grupos electrógenos y más.</p>
        <SearchBox />
        <p class="dl-row" style="justify-content:center;margin:14px 0 0">
          <span>{p.role === 'guest' ? 'Listado de productos:' : 'Lista de precios:'}</span>
          <a href="/descargas/catalogo.xlsx">Excel ↓</a>
          <a href="/catalogo/pdf">Catálogo PDF ↓</a>
          <a href="/indice">Ver índice</a>
        </p>
        <div class="chips" id="maquinas">
          {p.familias.slice(0, 10).map((f) => (
            <a class="chip" href={`/buscar?familia=${encodeURIComponent(f.familia)}`}>{prettyFamilia(f.familia)}</a>
          ))}
        </div>
      </div>
    </section>
    {p.nuevos.length > 0 && (
      <section class="section">
        <div class="wrap">
          <div class="section__head"><h2 class="fit" data-min="18">Nuevos ingresos</h2><a href="/buscar?nuevos=1">Ver todos →</a></div>
          <div class="grid">{p.nuevos.map((it) => <ProductCard item={it} role={p.role} />)}</div>
        </div>
      </section>
    )}
  </>
);

export const SearchView = (p: { role: Role; q: string; familia?: string; grupo?: string; marca?: string; tree: IndexNode[]; nuevos: boolean; codigos?: string[]; total: number; page: number; limit: number; items: CatalogItem[] }) => {
  const crumbs = [p.grupo && prettyGroup(p.grupo), p.familia && prettyFamilia(p.familia), p.marca && prettyMarca(p.marca)].filter(Boolean) as string[];
  const title = p.codigos?.length ? 'Productos del flyer' : p.nuevos ? 'Nuevos ingresos' : crumbs.length ? crumbs[crumbs.length - 1] : p.q ? `Resultados para "${p.q}"` : 'Catálogo';
  const pdfQs = new URLSearchParams();
  if (p.grupo) pdfQs.set('grupo', p.grupo);
  if (p.familia) pdfQs.set('familia', p.familia);
  const qs = (page: number) => {
    const u = new URLSearchParams();
    if (p.q) u.set('q', p.q);
    if (p.grupo) u.set('grupo', p.grupo);
    if (p.familia) u.set('familia', p.familia);
    if (p.marca) u.set('marca', p.marca);
    if (p.nuevos) u.set('nuevos', '1');
    if (p.codigos?.length) u.set('codigos', p.codigos.join(','));
    u.set('page', String(page));
    return `/buscar?${u}`;
  };
  const pages = Math.ceil(p.total / p.limit);
  return (
    <section class="section">
      <div class="wrap">
        <div style="margin-bottom:20px"><SearchBox q={p.q} /></div>
        <div class="catalog">
          <aside class="catalog__side">
            <details class="index-toggle">
              <summary>Índice de repuestos</summary>
              <IndexNav tree={p.tree} sel={{ grupo: p.grupo, familia: p.familia, marca: p.marca }} />
            </details>
            <div class="index-desktop"><b class="index__title">Índice de repuestos</b><IndexNav tree={p.tree} sel={{ grupo: p.grupo, familia: p.familia, marca: p.marca }} /></div>
          </aside>
          <div class="catalog__main">
            {crumbs.length > 1 && <p class="crumbs">{crumbs.join(' › ')}</p>}
            <div class="section__head"><h2 class="fit" data-min="18">{title}</h2><span class="card__sku">{p.total.toLocaleString('es-AR')} productos</span></div>
            {(p.grupo || p.familia) && <p class="dl-row"><a href={`/catalogo/pdf?${pdfQs}`}>Descargar esta sección en PDF ↓</a></p>}
            {p.items.length
              ? <div class="grid grid--3">{p.items.map((it) => <ProductCard item={it} role={p.role} />)}</div>
              : <p class="empty">No encontramos productos. Probá con el código o con otra palabra.</p>}
        {pages > 1 && (
          <nav class="pager" aria-label="Páginas">
            {p.page > 1 && <a class="btn btn--ghost" href={qs(p.page - 1)}>← Anterior</a>}
            <span class="card__sku" style="align-self:center">Página {p.page} de {pages}</span>
            {p.page < pages && <a class="btn btn--ghost" href={qs(p.page + 1)}>Siguiente →</a>}
          </nav>
        )}
          </div>
        </div>
      </div>
    </section>
  );
};

const qsIndex = (g: string, f?: string, m?: string) => {
  const u = new URLSearchParams({ grupo: g });
  if (f) u.set('familia', f);
  if (m) u.set('marca', m);
  return `/buscar?${u}`;
};

export const IndexNav = (p: { tree: IndexNode[]; sel?: { grupo?: string; familia?: string; marca?: string } }) => (
  <nav class="index" aria-label="Índice de repuestos">
    {p.tree.map((g) => (
      <div class="index__group">
        <a class={`index__g${p.sel?.grupo === g.key && !p.sel?.familia ? ' on' : ''}`} href={qsIndex(g.key)}>
          <span>{g.label}</span><span class="index__n">{g.count}</span>
        </a>
        {g.familias.map((f) => {
          const open = p.sel?.grupo === g.key && p.sel?.familia === f.key;
          return f.marcas.length > 1 ? (
            <details class="index__f" open={open}>
              <summary class={open && !p.sel?.marca ? 'on' : ''}><a href={qsIndex(g.key, f.key)}>{f.label}</a><span class="index__n">{f.count}</span></summary>
              {f.marcas.map((m) => (
                <a class={`index__m${open && p.sel?.marca === m.key ? ' on' : ''}`} href={qsIndex(g.key, f.key, m.key)}><span>{m.label}</span><span class="index__n">{m.count}</span></a>
              ))}
            </details>
          ) : (
            <a class={`index__f index__f--leaf${open ? ' on' : ''}`} href={qsIndex(g.key, f.key)}><span>{f.label}</span><span class="index__n">{f.count}</span></a>
          );
        })}
      </div>
    ))}
  </nav>
);

export const IndexPage = (p: { tree: IndexNode[] }) => (
  <section class="section">
    <div class="wrap" style="max-width:760px">
      <div class="section__head"><h2 class="fit" data-min="18">Índice de repuestos</h2></div>
      <p style="color:var(--muted);margin:-6px 0 18px">Por grupo, máquina y marca, en el mismo orden del catálogo.</p>
      <IndexNav tree={p.tree} />
    </div>
  </section>
);

export const LoginView = (p: { error?: string; username?: string }) => (
  <section class="section">
    <div class="wrap" style="max-width:420px">
      <h1 class="page-title" style="margin:8px 0 6px">Ingresar</h1>
      <p style="color:var(--muted);margin:0 0 20px">Con tu usuario o email para ver los precios.</p>
      {p.error && <p style="background:#FDECEC;color:var(--red-dark);padding:10px 14px;border-radius:12px">{p.error}</p>}
      <form method="post" action="/ingresar" style="display:flex;flex-direction:column;gap:12px">
        <label for="u" style="font-weight:600;font-size:14px">Usuario o email</label>
        <input id="u" name="username" required autocomplete="username" value={p.username ?? ''} style="padding:12px 14px;border:1px solid var(--line);border-radius:12px;font:inherit" />
        <label for="p" style="font-weight:600;font-size:14px">Contraseña</label>
        <input id="p" name="password" type="password" required autocomplete="current-password" style="padding:12px 14px;border:1px solid var(--line);border-radius:12px;font:inherit" />
        <button class="btn" type="submit" style="margin-top:8px">Ingresar</button>
      </form>
      <p style="color:var(--muted);font-size:14px;margin-top:18px">¿No tenés cuenta? <a href="/registro">Registrate</a></p>
    </div>
  </section>
);
