import { Shell, fmt } from './config';

export type Flyer = {
  id: number; batch_id: string; title: string; page: number; pages: number; image_key: string;
  width: number | null; height: number | null; active: number; starts_at: string | null; ends_at: string | null; created_at: string;
  codes: string | null;
};
export type Announcement = {
  id: number; text: string; link: string | null; active: number; sort_order: number;
  starts_at: string | null; ends_at: string | null; created_at: string;
};

const day = (iso: string | null) => (iso ? iso.slice(0, 10) : '');
const small = 'padding:6px 10px;font-size:13px';
const ghost = `${small};background:#fff;color:var(--ink);border:1px solid var(--line)`;

export const NovedadesPage = (p: { flyers: Flyer[]; msg?: string; error?: string }) => (
  <Shell tab="novedades" msg={p.msg}>
    <h1>Novedades (flyers)</h1>
    <p class="muted">Subí los flyers de marketing en imagen (PNG, JPG, WebP) o PDF. Podés elegir varios a la vez. Todos quedan en 1080×1920 (formato vertical 9:16) para que el carrusel se vea parejo; si alguno viene en otra proporción, se completa el fondo sin recortarlo. La portada muestra al azar hasta 7 de los activos.</p>
    {p.error && <div class="err">{p.error}</div>}
    <form id="pdf-form" data-max-pages="20" data-normalize="1080x1920" data-allow-images="1" class="card" method="post" action="/konconfig/novedades" enctype="multipart/form-data">
      <h2>Importar flyers</h2>
      <div class="row">
        <div><label for="title">Título interno</label><input id="title" name="title" placeholder="Ej.: Ingresos diciembre" required /></div>
        <div><label for="pdf">Imágenes o PDF (hasta 20 piezas por vez)</label><input id="pdf" name="pdf" type="file" accept="image/png,image/jpeg,image/webp,application/pdf,.pdf" multiple required /></div>
      </div>
      <div class="row">
        <div><label for="starts_at">Mostrar desde (opcional)</label><input id="starts_at" name="starts_at" type="date" /></div>
        <div><label for="ends_at">Mostrar hasta (opcional)</label><input id="ends_at" name="ends_at" type="date" /></div>
      </div>
      <label for="codes">Códigos de producto que muestra (opcional)</label>
      <input id="codes" name="codes" placeholder="Ej.: CR-17007, CR-17008, CR-17009" />
      <p class="muted" style="margin-top:4px">Si subís varios flyers juntos, cargá los códigos de cada uno después, en su tarjeta.</p>
      <div id="pdf-preview" style="display:flex;gap:12px;flex-wrap:wrap;margin-top:12px"></div>
      <p id="pdf-status" class="muted" aria-live="polite"></p>
      <p><button class="btn" type="submit" id="pdf-submit">Importar</button></p>
    </form>
    <div class="card">
      <h2>Flyers importados ({p.flyers.length})</h2>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:16px">
        {p.flyers.map((f) => (
          <div style={`border:1px solid var(--line);border-radius:14px;overflow:hidden;background:#fff;${f.active ? '' : 'opacity:.55'}`}>
            <div style="background:var(--bg);aspect-ratio:9/16;display:flex;align-items:center;justify-content:center">
              <img src={`/media/${f.image_key}`} alt={f.title} loading="lazy" style="width:100%;height:100%;object-fit:contain" />
            </div>
            <div style="padding:10px 12px;display:flex;flex-direction:column;gap:6px">
              <b style="font-size:14px">{f.title}{f.pages > 1 ? ` · ${f.page}/${f.pages}` : ''}</b>
              {f.width && <span class="muted">{f.width}×{f.height}</span>}
              <span class="muted">Subido {fmt(f.created_at)}</span>
              {(f.starts_at || f.ends_at) && <span class="muted">Vigencia: {day(f.starts_at) || '…'} → {day(f.ends_at) || '…'}</span>}
              <form method="post" action={`/konconfig/novedades/${f.id}/codigos`} style="margin:0;display:flex;flex-direction:column;gap:4px">
                <label for={`c${f.id}`} style="margin:0;font-size:12px">Códigos (para "Ver en el catálogo")</label>
                <div style="display:flex;gap:4px">
                  <input id={`c${f.id}`} name="codes" value={f.codes ?? ''} placeholder="14050, 17261" style="padding:6px 8px;font-size:13px" />
                  <button class="btn" type="submit" style="padding:6px 10px;font-size:13px">OK</button>
                </div>
              </form>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <form method="post" action={`/konconfig/novedades/${f.id}/estado`} style="margin:0">
                  <button class="btn" type="submit" style={f.active ? ghost : small}>{f.active ? 'Pausar' : 'Activar'}</button>
                </form>
                <form method="post" action={`/konconfig/novedades/${f.id}/borrar`} style="margin:0">
                  <button type="submit" style="background:none;border:0;color:var(--red);cursor:pointer;font:inherit;font-size:13px;padding:6px 4px">Borrar</button>
                </form>
              </div>
            </div>
          </div>
        ))}
      </div>
      {!p.flyers.length && <p class="muted">Todavía no hay flyers.</p>}
    </div>
    <script type="module" src="/js/pdf-upload.js"></script>
  </Shell>
);

export const BarraPage = (p: { items: Announcement[]; msg?: string; error?: string }) => (
  <Shell tab="barra" msg={p.msg}>
    <h1>Barra superior</h1>
    <p class="muted">Aparecen arriba de todo en el catálogo, rotando cada 5 segundos. Ej.: compra mínima, descuentos, envíos, feriados.</p>
    {p.error && <div class="err">{p.error}</div>}
    <form method="post" action="/konconfig/barra" class="card">
      <h2>Nuevo mensaje</h2>
      <div class="row">
        <div style="flex:3"><label for="text">Texto (máx. 140 caracteres)</label><input id="text" name="text" maxlength={140} required placeholder="Compra mínima $150.000 · Envíos a todo el país" /></div>
        <div style="flex:2"><label for="link">Link (opcional)</label><input id="link" name="link" placeholder="/maquinas/motosierras o https://…" /></div>
      </div>
      <div class="row">
        <div><label for="n_starts">Desde (opcional)</label><input id="n_starts" name="starts_at" type="date" /></div>
        <div><label for="n_ends">Hasta (opcional)</label><input id="n_ends" name="ends_at" type="date" /></div>
        <div><label for="n_order">Orden</label><input id="n_order" name="sort_order" type="number" value="0" /></div>
      </div>
      <p><button class="btn" type="submit">Agregar mensaje</button></p>
    </form>
    <div class="card">
      <h2>Mensajes cargados</h2>
      {p.items.map((a) => (
        <form method="post" action={`/konconfig/barra/${a.id}`} style="border-bottom:1px solid var(--line);padding:12px 0;margin:0">
          <div class="row">
            <div style="flex:3"><label for={`t${a.id}`}>Texto</label><input id={`t${a.id}`} name="text" maxlength={140} value={a.text} required /></div>
            <div style="flex:2"><label for={`l${a.id}`}>Link</label><input id={`l${a.id}`} name="link" value={a.link ?? ''} /></div>
          </div>
          <div class="row">
            <div><label for={`s${a.id}`}>Desde</label><input id={`s${a.id}`} name="starts_at" type="date" value={day(a.starts_at)} /></div>
            <div><label for={`e${a.id}`}>Hasta</label><input id={`e${a.id}`} name="ends_at" type="date" value={day(a.ends_at)} /></div>
            <div><label for={`o${a.id}`}>Orden</label><input id={`o${a.id}`} name="sort_order" type="number" value={String(a.sort_order)} /></div>
            <div><label for={`a${a.id}`}>Estado</label>
              <select id={`a${a.id}`} name="active"><option value="1" selected={!!a.active}>Visible</option><option value="0" selected={!a.active}>Oculto</option></select></div>
            <div style="flex:0;white-space:nowrap;display:flex;gap:8px;align-items:center">
              <button class="btn" type="submit" name="op" value="guardar">Guardar</button>
              <button type="submit" name="op" value="borrar" style="background:none;border:0;color:var(--red);cursor:pointer;font:inherit">Borrar</button>
            </div>
          </div>
        </form>
      ))}
      {!p.items.length && <p class="muted">No hay mensajes.</p>}
    </div>
  </Shell>
);
