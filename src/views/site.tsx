import { listName, roleLabel } from '../lib/prices';
import type { Child } from 'hono/jsx';
import type { CatalogItem, CatalogSection } from '../lib/catalog';
import { prettyFamilia, prettyGroup, prettyMarca, type IndexNode } from '../lib/catalog';
import type { Role } from '../lib/types';
import { LEGAL_NOTICE, TOPBAR_LINE, sectionNotice } from '../lib/marcas';

const money = (n: number) => n.toLocaleString('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2 });

export type Notice = { text: string; link: string | null };

const Icon = {
  download: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/></svg>,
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
      <div class="topbar">
      {(() => { const notices = [...p.notices, { text: TOPBAR_LINE, link: null }]; return (
        // Barra de avisos que se desplaza de derecha a izquierda; el texto se repite para que nunca quede vacía
        <div class="notice" role="region" aria-label="Avisos">
          <div class="notice__track">
            {[0, 1].map((copy) => (
              <div class="notice__group" aria-hidden={copy ? 'true' : undefined}>
                {notices.flatMap((n) => n.text.split(/\s+-\s+/).filter(Boolean).map((seg) => (
                  <span class="notice__seg">{n.link ? <a href={n.link} tabindex={copy ? -1 : undefined}>{seg}</a> : seg}</span>
                )))}
              </div>
            ))}
          </div>
        </div>
      ); })()}
      <header class="header">
        <div class="wrap">
          <a class="header__logo" href="/"><img src="/img/konecta-oscuro.png" alt="Konecta Repuestos" width="175" height="28" /></a>
          <nav aria-label="Principal">
            <a href="/">Inicio</a>
            <a href="/avisos">Avisos</a>
            <a href="/buscar?nuevos=1">Nuevos ingresos</a>
            <a href="/mas-vendidos" class="nav-hot">{fire(16)} Más vendidos</a>
            <a href="/contacto">Contacto</a>
            <a href="/equipo">Nuestro equipo</a>
          </nav>
          <a class="btn btn--orders" href="https://www.pedidoskonecta.com.ar/#/catalogo" target="_blank" rel="noopener">
            <span class="orders__long">Ir a plataforma de pedidos</span><span class="orders__short">Pedidos</span> <span aria-hidden="true">↗</span>
          </a>
          {p.role === 'guest'
            ? <div style="display:flex;gap:8px"><a class="btn btn--ghost hdr-reg" href="/registro">Registrarse</a><a class="btn" href="/ingresar">Ingresar</a></div>
            : <form method="post" action="/salir" style="margin:0;display:flex;gap:12px;align-items:center">
                <span class="user-chip">{roleLabel(p.role)}</span>
                <button class="btn btn--ghost" type="submit">Salir</button>
              </form>}
          {/* Menú del celular: en pantallas chicas el menú de arriba no entra */}
          <details class="mnav">
            <summary class="mnav__btn" aria-label="Abrir menú">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            </summary>
            <div class="mnav__panel" role="navigation" aria-label="Menú">
              <a href="/">Inicio</a>
              <a href="/avisos">Avisos</a>
              <a href="/buscar?nuevos=1">Nuevos ingresos</a>
              <a href="/mas-vendidos" class="nav-hot">{fire(16)} Más vendidos</a>
              <a href="/contacto">Contacto</a>
              <a href="/equipo">Nuestro equipo</a>
              <a class="mnav__orders" href="https://www.pedidoskonecta.com.ar/#/catalogo" target="_blank" rel="noopener">Ir a plataforma de pedidos ↗</a>
              {p.role === 'guest'
                ? <a class="mnav__reg" href="/registro">Registrarse</a>
                : <span class="mnav__who">Ingresaste como {roleLabel(p.role)}</span>}
            </div>
          </details>
        </div>
      </header>
      </div>
      <main>{p.children}</main>
      <a class="back" href="/" data-back hidden>← Volver</a>
      <footer class="footer" id="contacto">
        <div class="wrap">
          <span>Konecta Repuestos · Más que repuestos, soluciones</span>
          <span>Ventas <a href="https://wa.me/5491130895601">+54 9 11 3089-5601</a> · Administración <a href="https://wa.me/5491155039409">+54 9 11 5503-9409</a></span>
          <p class="footer__legal">{LEGAL_NOTICE}</p>
        </div>
      </footer>
      <script src="/js/site.js" defer></script>
      <script src="/js/producto.js" defer></script>
      <script src="/js/pwd.js" defer></script>
      {(p.scripts ?? []).map((s) => <script src={s} defer></script>)}
    </body>
  </html>
);

export const ProductCard = (p: { item: CatalogItem; role: Role }) => {
  const it = p.item;
  return (
    <article class="card card--open" data-sku={it.sku} tabindex={0} role="button" aria-haspopup="dialog" aria-label={`Ver detalle de ${it.pieza || it.sku}, código ${it.sku}`}>
      <div class="card__img">
        {it.images[0]
          ? <img src={it.images[0]} alt={`${it.pieza} ${it.compatibilidad}`} loading="lazy" />
          : <span class="card__sku">Sin foto</span>}
        {it.isNew && <span class="badge">Nuevo</span>}
      </div>
      <div class="card__body">
        <span class="card__sku">Código {it.sku}</span>
        <span class="card__name">{it.pieza || it.sku}</span>
        <span class="card__comp">{[it.compatibilidad, it.medida].filter(Boolean).join(' · ')}</span>
        {(it.apto || it.part) && <span class="card__apto">{it.alt && <span class="tag-alt">Alternativo</span>}
          {it.part && <span>Marca: {it.part}</span>}{it.apto && <span class="apto-line">Apto para: máquinas {it.apto}</span>}</span>}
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
  <form class="search" method="get" action="/buscar" role="search" data-suggest>
    {Icon.search}
    <label class="sr-only" for="q">Buscar repuestos</label>
    <input id="q" name="q" value={p.q ?? ''} placeholder="Código o repuesto" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="sug" />
    <ul class="sug" id="sug" role="listbox" hidden></ul>
    <button class="btn btn--ghost search__btn" type="submit">Buscar</button>
  </form>
);

// ---------- Portada: catálogo completo con índice navegable ----------
export const CatalogHome = (p: { role: Role; sections: CatalogSection[]; total: number; flyers: FlyerItem[] }) => {
  const count = (f: CatalogSection['familias'][number]) => f.marcas.reduce((a, m) => a + m.items.length, 0);
  const gcount = (g: CatalogSection) => g.familias.reduce((a, f) => a + count(f), 0);
  return (
    <>
      {p.flyers.length > 0 && <FlyerPopup flyers={p.flyers} />}
      <section class="cat" id="catalogo">
        <div class="wrap cat__wrap">
          <aside class="cat__side" aria-label="Índice de repuestos">
            <details class="cat__drawer" open>
              <summary class="cat__drawer-btn">Índice de repuestos</summary>
              <nav class="tree">
                <a class="tree__all" href="#todo"><span>Todos los productos</span><span class="tree__n">{p.total.toLocaleString('es-AR')}</span></a>
                {p.sections.map((g) => (
                  <details class="tree__g" data-anchor={g.anchor}>
                    <summary><span>{g.label}</span><span class="tree__n">{gcount(g)}</span></summary>
                    <div class="tree__body">
                      <a class="tree__f tree__f--all" href={`#${g.anchor}`}><span>Ver todo {g.label.toLowerCase()}</span></a>
                      {g.familias.map((f) => (f.marcas.length > 1 ? (
                        <details class="tree__fd" data-anchor={f.anchor}>
                          <summary><span>{f.label}</span><span class="tree__n">{count(f)}</span></summary>
                          <a class="tree__m" href={`#${f.anchor}`}><span>Ver todas</span></a>
                          {f.marcas.map((m) => <a class="tree__m" href={`#${m.anchor}`} data-anchor={m.anchor}><span>{m.label || 'Otras marcas'}</span><span class="tree__n">{m.items.length}</span></a>)}
                        </details>
                      ) : (
                        <a class="tree__f" href={`#${f.anchor}`} data-anchor={f.anchor}><span>{f.label}</span><span class="tree__n">{count(f)}</span></a>
                      )))}
                    </div>
                  </details>
                ))}
              </nav>
            </details>
          </aside>
          <div class="cat__main">
            <div class="cat__bar">
              <SearchBox />
              <div class="cat__dl">
                {p.role === 'guest' ? <>
                  <a class="dlbtn" href="/descargas/catalogo.xlsx">{Icon.download} Descargar listado en Excel</a>
                  <a class="dlbtn" href="/catalogo/pdf">{Icon.download} Catálogo en PDF</a>
                </> : <>
                  <a class="dlbtn" href="/descargas/catalogo.xlsx">{Icon.download} Descargar lista de precios en Excel</a>
                  <a class="dlbtn" href="/catalogo/pdf">{Icon.download} Catálogo en PDF</a>
                  <a class="dlbtn" href="/catalogo/pdf?precios=no">{Icon.download} Descargar PDF sin precios</a>
                </>}
              </div>
            </div>
            <div id="todo" class="cat__head">
              <h1 class="cat__title">Más que repuestos, soluciones.</h1>
              <span class="card__sku">{p.total.toLocaleString('es-AR')} productos{p.role === 'guest' ? ' · ingresá para ver precios' : ''}</span>
            </div>
            {p.sections.map((g) => (
              <section class="sec" id={g.anchor} data-sec={g.anchor}>
                <h2 class="sec__g">{g.label}</h2>
                {g.familias.map((f) => (
                  <div class="sec__f" id={f.anchor} data-sec={f.anchor}>
                    <h3 class="sec__fh">{f.label}<span class="tree__n">{count(f)}</span></h3>
                    {f.marcas.map((m) => (
                      <div class="sec__m" id={m.anchor} data-sec={m.anchor}>
                        {f.marcas.length > 1 && <h4 class="sec__mh">{m.label || 'Otras marcas'}</h4>}
                        {m.machine && <p class="brand-note">{sectionNotice(m.machine)}</p>}
                        <div class="grid grid--4">{m.items.map((it) => <ProductCard item={it} role={p.role} />)}</div>
                      </div>
                    ))}
                  </div>
                ))}
              </section>
            ))}
          </div>
        </div>
      </section>
    </>
  );
};

// Ventana emergente con el carrusel de flyers, al entrar a la portada (una vez por visita)
export const FlyerPopup = (p: { flyers: FlyerItem[] }) => (
  <div class="promo" id="promo" role="dialog" aria-modal="true" aria-label="Novedades" hidden>
    <button class="promo__close" type="button" aria-label="Cerrar">{Icon.close}</button>
    <Showcase flyers={p.flyers} />
    <div class="promo__foot">
      <a class="btn promo__cta" href="/buscar" hidden>Ver en el catálogo</a>
      <button class="btn btn--ghost promo__skip" type="button">Ir al catálogo</button>
    </div>
  </div>
);

export const SearchView = (p: { brandNotes?: string[]; role: Role; q: string; familia?: string; grupo?: string; marca?: string; tree: IndexNode[]; nuevos: boolean; codigos?: string[]; total: number; page: number; limit: number; items: CatalogItem[] }) => {
  const selMarca = p.marca ? p.tree.find((g) => g.key === p.grupo)?.familias.find((f) => f.key === p.familia)?.marcas.find((m) => m.key === p.marca) : undefined;
  const crumbs = [p.grupo && prettyGroup(p.grupo), p.familia && prettyFamilia(p.familia), p.marca && (selMarca?.label ?? prettyMarca(p.marca))].filter(Boolean) as string[];
  const notes = [...new Set([...(selMarca?.machine ? [selMarca.machine] : []), ...(p.brandNotes ?? [])])];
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
            {notes.map((n) => <p class="brand-note">{sectionNotice(n)}</p>)}
            {p.nuevos && <p class="muted-line">Códigos que ingresaron en los últimos dos meses, del más reciente al más viejo. Se actualiza todos los lunes.</p>}
            {(p.grupo || p.familia) && <p class="dl-row"><a href={`/catalogo/pdf?${pdfQs}`}>Descargar esta sección en PDF ↓</a></p>}
            {p.items.length
              ? <div class="grid grid--3">{p.items.map((it) => <ProductCard item={it} role={p.role} />)}</div>
              : <p class="empty">{p.nuevos ? 'Todavía no hay nuevos ingresos para mostrar. Se actualiza todos los lunes.' : 'No encontramos productos. Probá con el código o con otra palabra.'}</p>}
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

// ---------- Contacto: tarjetas con WhatsApp ----------
const CONTACTS = [
  { area: 'Ventas', phone: '+54 9 11 3089-5601', wa: '5491130895601', text: 'Hola Konecta, quiero hacer una consulta de ventas.',
    desc: 'Pedidos, precios, stock y disponibilidad de repuestos.',
    icon: <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="20" r="1.4" /><circle cx="18" cy="20" r="1.4" /><path d="M2.5 3.5h2.6l2.4 11.2a1.6 1.6 0 0 0 1.6 1.3h8.4a1.6 1.6 0 0 0 1.6-1.2l1.6-6.6H6.1" /></svg> },
  { area: 'Administración', phone: '+54 9 11 5503-9409', wa: '5491155039409', text: 'Hola Konecta, quiero hacer una consulta administrativa.',
    desc: 'Pagos, facturación, cuenta corriente y cheques.',
    icon: <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2.5h9l4 4v15H6z" /><path d="M15 2.5v4h4" /><path d="M9 11h7M9 14.5h7M9 18h4" /></svg> },
];
const waIcon = <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4 5.2 5.2 0 0 0 3.2.7 2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3z" /></svg>;

export const ContactView = () => (
  <section class="contact">
    <div class="wrap">
      <h1 class="contact__title">Contacto</h1>
      <p class="contact__sub">Escribinos por WhatsApp y te respondemos a la brevedad.</p>
      <div class="contact__grid">
        {CONTACTS.map((c) => {
          const href = `https://wa.me/${c.wa}?text=${encodeURIComponent(c.text)}`;
          return (
            <article class="ccard">
              <div class="ccard__icon">{c.icon}</div>
              <h2 class="ccard__area">{c.area}</h2>
              <p class="ccard__desc">{c.desc}</p>
              <a class="ccard__phone" href={href} target="_blank" rel="noopener">{c.phone}</a>
              <a class="btn ccard__btn" href={href} target="_blank" rel="noopener">{waIcon} Enviar mensaje</a>
            </article>
          );
        })}
      </div>
    </div>
  </section>
);

// Ícono de fueguito (Más vendidos)
export const fire = (size = 18) => <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" class="fire"><path d="M12.6 2.2c.4 3-1 4.8-2.5 6.4C8.6 10.2 7 11.9 7 14.8A5 5 0 0 0 12 20a5 5 0 0 0 5-5.2c0-1.6-.6-2.9-1.4-4 .1 1.3-.4 2.4-1.4 2.9.6-3.6-.7-8.2-1.6-11.5zM12 22a7 7 0 0 1-7-7.2c0-3.6 2-5.7 3.6-7.4C10.2 5.7 11.4 4.4 11 1.3a.9.9 0 0 1 1.3-.9c3.3 2.1 7.7 7.6 7.7 14.4A7 7 0 0 1 12 22z" /></svg>;
