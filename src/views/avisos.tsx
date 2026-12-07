import { listName, roleLabel } from '../lib/prices';
import { Shell, fmt } from './config';
import type { Role } from '../lib/types';

export type NoticeRow = {
  id: number; batch_id: string; title: string; category: string; summary: string | null; visibility: string;
  pdf_key: string; pdf_name: string | null; pages: number; page_keys: string; width: number | null; height: number | null;
  active: number; published_at: string; created_at: string; xlsx_key: string | null; xlsx_name: string | null;
};

const CAT: Record<string, string> = { precios: 'Cambio de precios', novedad: 'Novedad', comunicado: 'Comunicado' };
const VISL: Record<string, string> = { todos: 'Todos (también invitados)', registrados: 'Clientes y distribuidores', distribuidores: 'Solo distribuidores' };
const day = (iso: string) => new Date(iso).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: 'numeric', month: 'long', year: 'numeric' });
const firstPage = (n: NoticeRow) => `/media/${(JSON.parse(n.page_keys) as string[])[0]}`;
const today = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

// ---------- Panel ----------
export const AvisosAdminPage = (p: { items: NoticeRow[]; msg?: string; error?: string }) => (
  <Shell tab="avisos" msg={p.msg}>
    <h1>Avisos</h1>
    <p class="muted">Publicaciones en PDF que aparecen en la sección Avisos del catálogo: listados de cambios de precios, comunicados y noticias. Los clientes las pueden ver página por página o descargar el PDF.</p>
    {p.error && <div class="err">{p.error}</div>}
    <form id="pdf-form" data-max-pages="40" data-width="1240" class="card" method="post" action="/konconfig/avisos" enctype="multipart/form-data">
      <h2>Publicar aviso</h2>
      <div class="row">
        <div style="flex:2"><label for="title">Título</label><input id="title" name="title" maxlength={140} required placeholder="Ej.: Lista de precios actualizada · diciembre" /></div>
        <div><label for="pdf">Archivo PDF (máx. 40 MB, 40 páginas)</label><input id="pdf" name="pdf" type="file" accept="application/pdf,.pdf" required /></div>
      </div>
      <div class="row">
        <div><label for="category">Categoría</label>
          <select id="category" name="category">{Object.entries(CAT).map(([k, v]) => <option value={k}>{v}</option>)}</select></div>
        <div><label for="visibility">Quién lo puede ver</label>
          <select id="visibility" name="visibility">{Object.entries(VISL).map(([k, v]) => <option value={k} selected={k === 'registrados'}>{v}</option>)}</select></div>
        <div><label for="published_at">Fecha de publicación</label><input id="published_at" name="published_at" type="date" value={today()} /></div>
      </div>
      <label for="xlsx">Excel adjunto (opcional, .xlsx · máx. 10 MB)</label>
      <input id="xlsx" name="xlsx" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" />
      <label for="summary">Resumen (opcional, se muestra en la tarjeta)</label>
      <input id="summary" name="summary" maxlength={300} placeholder="Ej.: Ajuste en carburadores y kits de juntas desde el lunes 9." />
      <p class="muted">Recomendación: los listados con precios, para "Clientes y distribuidores" o "Solo distribuidores". Lo que es "Todos" lo ve cualquier visitante.</p>
      <div id="pdf-preview" style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px"></div>
      <p id="pdf-status" class="muted" aria-live="polite"></p>
      <p><button class="btn" type="submit" id="pdf-submit">Publicar</button></p>
    </form>
    <div class="card" style="overflow-x:auto">
      <h2>Publicados ({p.items.length})</h2>
      <table>
        <thead><tr><th></th><th>Título</th><th>Categoría</th><th>Quién lo ve</th><th>Fecha</th><th>Acciones</th></tr></thead>
        <tbody>
          {p.items.map((n) => (
            <tr style={n.active ? '' : 'opacity:.55'}>
              <td><img src={firstPage(n)} alt="" style="width:56px;height:72px;object-fit:cover;border:1px solid var(--line);border-radius:6px;background:#fff" /></td>
              <td><b>{n.title}</b><div class="muted">{n.pages} {n.pages === 1 ? 'página' : 'páginas'}{n.xlsx_key ? ' · con Excel' : ''}{n.active ? '' : ' · oculto'}</div></td>
              <td>{CAT[n.category]}</td>
              <td>
                <form method="post" action={`/konconfig/avisos/${n.id}/visibilidad`} style="margin:0;display:flex;gap:6px">
                  <label class="sr-only" for={`v${n.id}`}>Quién lo ve</label>
                  <select id={`v${n.id}`} name="visibility" style="padding:6px 8px;font-size:13px">{Object.entries(VISL).map(([k, v]) => <option value={k} selected={n.visibility === k}>{v}</option>)}</select>
                  <button class="btn" type="submit" style="padding:6px 10px;font-size:13px">OK</button>
                </form>
              </td>
              <td class="muted">{fmt(n.published_at)}</td>
              <td style="white-space:nowrap">
                <a href={`/avisos/${n.id}`} target="_blank" rel="noopener">Ver</a>{' · '}
                <form method="post" action={`/konconfig/avisos/${n.id}/estado`} style="display:inline;margin:0">
                  <button type="submit" style="background:none;border:0;color:var(--ink);cursor:pointer;font:inherit;padding:0;text-decoration:underline">{n.active ? 'Ocultar' : 'Mostrar'}</button>
                </form>{' · '}
                <form method="post" action={`/konconfig/avisos/${n.id}/borrar`} style="display:inline;margin:0">
                  <button type="submit" style="background:none;border:0;color:var(--red);cursor:pointer;font:inherit;padding:0">Borrar</button>
                </form>
              </td>
            </tr>
          ))}
          {!p.items.length && <tr><td colspan={6} class="muted">Todavía no hay avisos publicados.</td></tr>}
        </tbody>
      </table>
    </div>
    <script type="module" src="/js/pdf-upload.js"></script>
  </Shell>
);

// ---------- Público ----------
const Lock = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>
);

export const AvisosList = (p: { items: (NoticeRow & { allowed: boolean })[]; cat: string; role: Role }) => (
  <section class="section">
    <div class="wrap">
      <div class="section__head"><h2 class="fit" data-min="18">Avisos</h2></div>
      <p style="color:var(--muted);margin:-6px 0 18px">Cambios de precios, comunicados y novedades de Konecta.</p>
      <div class="card" style="padding:18px 20px;margin:0 0 20px;flex-direction:row;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px">
        <div>
          <b>Listados para descargar</b>
          <div class="card__comp">Se generan al momento con los precios vigentes{p.role === 'guest' ? '. Ingresá para descargarlos con precios.' : ` de tu lista (${listName(p.role)}).`}</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <a class="btn btn--ghost" href="/descargas/catalogo.xlsx">{p.role === 'guest' ? 'Listado de productos (Excel)' : 'Lista de precios (Excel)'}</a>
          <a class="btn btn--ghost" href="/catalogo/pdf">Catálogo en PDF</a>
          {p.role !== 'guest' && <>
            <a class="btn btn--ghost" href="/descargas/cambios-de-precios.xlsx?dias=30">Cambios de precios · 30 días</a>
            <a class="btn btn--ghost" href="/descargas/cambios-de-precios.xlsx?dias=7">Últimos 7 días</a>
          </>}
        </div>
      </div>
      <div class="chips" style="justify-content:flex-start;margin:0 0 24px">
        <a class="chip" href="/avisos" aria-current={p.cat === '' ? 'page' : undefined} style={p.cat === '' ? 'background:var(--ink);color:#fff;border-color:var(--ink)' : ''}>Todos</a>
        {Object.entries(CAT).map(([k, v]) => (
          <a class="chip" href={`/avisos?tipo=${k}`} aria-current={p.cat === k ? 'page' : undefined} style={p.cat === k ? 'background:var(--ink);color:#fff;border-color:var(--ink)' : ''}>{v}</a>
        ))}
      </div>
      {p.items.length ? (
        <div class="grid">
          {p.items.map((n) => (
            <a class="card" href={`/avisos/${n.id}`} style="text-decoration:none;color:inherit">
              <div class="card__img" style="aspect-ratio:3/4;background:var(--surface)">
                {n.allowed
                  ? <img src={firstPage(n)} alt="" loading="lazy" style="max-width:88%;max-height:90%;mix-blend-mode:normal;box-shadow:0 6px 20px rgba(0,0,0,.08)" />
                  : <div style="display:flex;flex-direction:column;align-items:center;gap:8px;color:var(--muted);text-align:center;padding:16px"><Lock /><span style="font-size:13px">{n.visibility === 'distribuidores' ? 'Solo para distribuidores' : 'Ingresá para verlo'}</span></div>}
                <span class="badge" style={n.category === 'precios' ? '' : 'background:var(--ink)'}>{CAT[n.category]}</span>
              </div>
              <div class="card__body">
                <span class="card__sku">{day(n.published_at)}</span>
                <span class="card__name">{n.title}</span>
                {n.summary && <span class="card__comp">{n.summary}</span>}
                <span class="card__sku" style="margin-top:6px">PDF{n.xlsx_key ? ' · Excel' : ''}</span>
              </div>
            </a>
          ))}
        </div>
      ) : <p class="empty">No hay avisos publicados{p.cat ? ' en esta categoría' : ''}.</p>}
    </div>
  </section>
);

export const AvisoDetail = (p: { n: NoticeRow; allowed: boolean; role: Role }) => {
  const n = p.n;
  const pages = JSON.parse(n.page_keys) as string[];
  return (
    <section class="section">
      <div class="wrap" style="max-width:920px">
        <span class="card__sku">{CAT[n.category]} · {day(n.published_at)}</span>
        <h1 class="page-title" style="margin:6px 0 8px">{n.title}</h1>
        {n.summary && <p style="color:var(--muted);margin:0 0 18px">{n.summary}</p>}
        {p.allowed ? (
          <>
            <p style="display:flex;gap:8px;flex-wrap:wrap">
              <a class="btn" href={`/avisos/${n.id}/pdf`}>Descargar PDF</a>
              {n.xlsx_key && <a class="btn btn--ghost" href={`/avisos/${n.id}/xlsx`}>Descargar Excel</a>}
            </p>
            <div style="display:flex;flex-direction:column;gap:18px;margin-top:20px">
              {pages.map((k, i) => (
                <img src={`/media/${k}`} alt={`${n.title}, página ${i + 1} de ${pages.length}`} loading={i < 2 ? 'eager' : 'lazy'}
                  width={n.width ?? undefined} height={n.height ?? undefined}
                  style={`width:100%;height:auto;border:1px solid var(--line);border-radius:12px;background:#fff${n.width && n.height ? `;aspect-ratio:${n.width}/${n.height}` : ''}`} />
              ))}
            </div>
          </>
        ) : (
          <div class="card" style="padding:32px;align-items:center;text-align:center;gap:12px;margin-top:12px">
            <Lock />
            <p style="margin:0">{n.visibility === 'distribuidores' ? 'Este aviso es solo para distribuidores.' : 'Este aviso es para clientes registrados.'}</p>
            {p.role === 'guest' && <p style="margin:0;display:flex;gap:8px;justify-content:center"><a class="btn" href="/ingresar">Ingresar</a><a class="btn btn--ghost" href="/registro">Registrarse</a></p>}
          </div>
        )}
      </div>
    </section>
  );
};
