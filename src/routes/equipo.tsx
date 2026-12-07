import { Hono } from 'hono';
import { nowIso, type Env } from '../lib/types';
import { Shell } from '../views/config';

// ---------- "Nuestro equipo": tarjetas con foto, nombre, cargo y WhatsApp ----------
export type Member = { id: number; name: string; role_title: string | null; phone: string; photo_key: string | null; sort_order: number; active: number };

// Número para wa.me: solo dígitos, con 549 adelante para celulares de Argentina escritos sin código de país
export function waNumber(phone: string) {
  let d = phone.replace(/\D/g, '');
  if (d.startsWith('549')) return d;
  if (d.startsWith('54')) return '549' + d.slice(2);
  d = d.replace(/^0/, '');
  if (d.length === 12 && d.slice(2, 4) === '15') d = d.slice(0, 2) + d.slice(4);   // 11 15 xxxx xxxx
  return d.length === 10 ? '549' + d : d;
}

export async function activeMembers(db: D1Database) {
  const { results } = await db.prepare('SELECT * FROM team_members WHERE active = 1 ORDER BY sort_order, id').all<Member>();
  return results;
}

const PHOTO_TYPES: Record<string, string> = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };

async function savePhoto(c: { env: Env['Bindings'] }, file: unknown): Promise<string | null | 'error'> {
  if (!(file instanceof File) || file.size === 0) return null;
  const ext = PHOTO_TYPES[file.type];
  if (!ext || file.size > 3_000_000) return 'error';
  const key = `equipo/${crypto.randomUUID()}.${ext}`;
  await c.env.FILES.put(key, file.stream(), { httpMetadata: { contentType: file.type } });
  return key;
}

const str = (v: unknown, max = 80) => String(v ?? '').trim().slice(0, max);

export const equipoAdmin = new Hono<Env>();

equipoAdmin.get('/', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM team_members ORDER BY sort_order, id').all<Member>();
  const edit = Number(c.req.query('editar')) || 0;
  const ok = c.req.query('ok'); const error = c.req.query('error');
  return c.html(<EquipoAdminPage members={results} edit={results.find((m) => m.id === edit)} msg={ok ? decodeURIComponent(ok) : undefined} error={error ? decodeURIComponent(error) : undefined} />);
});

const back = (c: any, msg: string, err = false) => c.redirect(`/konconfig/equipo?${err ? 'error' : 'ok'}=${encodeURIComponent(msg)}`);

equipoAdmin.post('/guardar', async (c) => {
  const db = c.env.DB;
  const b = await c.req.parseBody();
  const id = Number(b.id) || 0;
  const name = str(b.nombre), phone = str(b.telefono, 30), role = str(b.cargo) || null;
  const active = b.activo === '1' ? 1 : 0;
  if (!name || phone.replace(/\D/g, '').length < 8) return back(c, 'Completá el nombre y un teléfono válido (con código de área).', true);
  const photo = await savePhoto(c, b.foto);
  if (photo === 'error') return back(c, 'La foto tiene que ser JPG, PNG o WEBP de hasta 3 MB.', true);
  if (id) {
    const prev = await db.prepare('SELECT photo_key FROM team_members WHERE id = ?').bind(id).first<{ photo_key: string | null }>();
    if (!prev) return back(c, 'No se encontró la tarjeta.', true);
    await db.prepare('UPDATE team_members SET name = ?, role_title = ?, phone = ?, active = ?, photo_key = COALESCE(?, photo_key) WHERE id = ?')
      .bind(name, role, phone, active, photo, id).run();
    if (photo && prev.photo_key) await c.env.FILES.delete(prev.photo_key);
    return back(c, `Se guardaron los cambios de ${name}.`);
  }
  const max = await db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM team_members').first<{ m: number }>();
  await db.prepare('INSERT INTO team_members (name, role_title, phone, photo_key, sort_order, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(name, role, phone, photo, (max?.m ?? 0) + 1, active, nowIso()).run();
  return back(c, `Se agregó a ${name}.`);
});

equipoAdmin.post('/:id{[0-9]+}/mover', async (c) => {
  const db = c.env.DB;
  const id = Number(c.req.param('id'));
  const dir = (await c.req.parseBody()).dir === 'arriba' ? -1 : 1;
  const { results } = await db.prepare('SELECT id FROM team_members ORDER BY sort_order, id').all<{ id: number }>();
  const ids = results.map((r) => r.id);
  const i = ids.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return c.redirect('/konconfig/equipo');
  [ids[i], ids[j]] = [ids[j], ids[i]];
  await db.batch(ids.map((x, k) => db.prepare('UPDATE team_members SET sort_order = ? WHERE id = ?').bind(k + 1, x)));
  return c.redirect('/konconfig/equipo');
});

equipoAdmin.post('/:id{[0-9]+}/eliminar', async (c) => {
  const id = Number(c.req.param('id'));
  const m = await c.env.DB.prepare('SELECT name, photo_key FROM team_members WHERE id = ?').bind(id).first<{ name: string; photo_key: string | null }>();
  if (!m) return back(c, 'No se encontró la tarjeta.', true);
  await c.env.DB.prepare('DELETE FROM team_members WHERE id = ?').bind(id).run();
  if (m.photo_key) await c.env.FILES.delete(m.photo_key);
  return back(c, `Se eliminó la tarjeta de ${m.name}.`);
});

// Fotos del equipo (públicas)
export async function serveTeamPhoto(c: any) {
  const file = c.req.param('file');
  if (!/^[0-9a-f-]{36}\.(webp|jpg|png)$/.test(file)) return c.notFound();
  const obj = await c.env.FILES.get(`equipo/${file}`);
  if (!obj) return c.notFound();
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  return new Response(obj.body, { headers });
}

const Avatar = (p: { m: Member; size: number }) => p.m.photo_key
  ? <img src={`/media/${p.m.photo_key}`} alt="" width={p.size} height={p.size} style={`width:${p.size}px;height:${p.size}px;border-radius:50%;object-fit:cover;display:block`} />
  : <span style={`width:${p.size}px;height:${p.size}px;border-radius:50%;background:#F5F5F7;color:#6E6E73;display:flex;align-items:center;justify-content:center;font-weight:700`}>{p.m.name.slice(0, 1).toUpperCase()}</span>;

export const EquipoAdminPage = (p: { members: Member[]; edit?: Member; msg?: string; error?: string }) => {
  const e = p.edit;
  return (
    <Shell tab="equipo" msg={p.msg}>
      <h1>Nuestro equipo</h1>
      <p class="muted">Las tarjetas de la página "Nuestro equipo" del sitio. Se muestran en este orden; las ocultas no aparecen.</p>
      {p.error && <div class="err">{p.error}</div>}
      <div class="card">
        <h2>{e ? `Editar a ${e.name}` : 'Agregar una persona'}</h2>
        <form method="post" action="/konconfig/equipo/guardar" enctype="multipart/form-data" data-team-form>
          {e && <input type="hidden" name="id" value={String(e.id)} />}
          <div class="row">
            <div><label for="nombre">Nombre</label><input id="nombre" name="nombre" required maxlength={80} value={e?.name ?? ''} /></div>
            <div><label for="cargo">Cargo (opcional)</label><input id="cargo" name="cargo" maxlength={80} placeholder="Vendedor" value={e?.role_title ?? ''} /></div>
          </div>
          <div class="row">
            <div><label for="telefono">Teléfono de WhatsApp</label><input id="telefono" name="telefono" required maxlength={30} placeholder="11 3089-5601" value={e?.phone ?? ''} /></div>
            <div>
              <label for="foto">Foto {e?.photo_key ? '(dejala vacía para no cambiarla)' : ''}</label>
              <input id="foto" name="foto" type="file" accept="image/jpeg,image/png,image/webp" />
            </div>
          </div>
          <p class="muted" data-team-preview-note>La foto se recorta cuadrada desde el centro y se achica sola. Conviene una foto de frente, con la cara centrada.</p>
          <div data-team-preview style="margin:8px 0"></div>
          <label style="display:flex;gap:8px;align-items:center;font-weight:500"><input type="checkbox" name="activo" value="1" checked={!e || e.active === 1} style="width:auto" /> Mostrar en el sitio</label>
          <p style="display:flex;gap:10px;align-items:center"><button class="btn" type="submit">{e ? 'Guardar cambios' : 'Agregar'}</button>{e && <a href="/konconfig/equipo">Cancelar</a>}</p>
        </form>
      </div>
      <div class="card">
        <h2>Tarjetas ({p.members.length})</h2>
        {p.members.length ? (
          <table>
            <thead><tr><th></th><th>Nombre</th><th>Teléfono</th><th>Estado</th><th>Orden</th><th></th></tr></thead>
            <tbody>{p.members.map((m, i) => (
              <tr>
                <td style="width:56px"><Avatar m={m} size={44} /></td>
                <td><b>{m.name}</b>{m.role_title && <div class="muted">{m.role_title}</div>}</td>
                <td>{m.phone}</td>
                <td>{m.active ? <span class="tag reposicion">Visible</span> : <span class="tag baja">Oculta</span>}</td>
                <td style="white-space:nowrap">
                  <form method="post" action={`/konconfig/equipo/${m.id}/mover`} style="display:inline"><input type="hidden" name="dir" value="arriba" /><button class="btn light" type="submit" disabled={i === 0} aria-label="Subir">↑</button></form>{' '}
                  <form method="post" action={`/konconfig/equipo/${m.id}/mover`} style="display:inline"><input type="hidden" name="dir" value="abajo" /><button class="btn light" type="submit" disabled={i === p.members.length - 1} aria-label="Bajar">↓</button></form>
                </td>
                <td style="white-space:nowrap">
                  <a class="btn light" href={`/konconfig/equipo?editar=${m.id}`}>Editar</a>{' '}
                  <details style="display:inline-block;position:relative">
                    <summary class="btn light" style="list-style:none">Eliminar</summary>
                    <form method="post" action={`/konconfig/equipo/${m.id}/eliminar`} style="position:absolute;right:0;z-index:2;background:#fff;border:1px solid #E5E5EA;border-radius:12px;padding:10px;width:200px;margin-top:6px">
                      <p class="muted" style="margin:0 0 8px">¿Eliminar la tarjeta de {m.name}?</p>
                      <button class="btn" type="submit">Sí, eliminar</button>
                    </form>
                  </details>
                </td>
              </tr>
            ))}</tbody>
          </table>
        ) : <p class="muted">Todavía no hay tarjetas. Agregá la primera con el formulario de arriba.</p>}
      </div>
      <script src="/js/team-upload.js" defer></script>
    </Shell>
  );
};

// ---------- Página pública ----------
const waIcon = <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4 5.2 5.2 0 0 0 3.2.7 2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3z" /></svg>;

export const TeamView = (p: { members: Member[] }) => (
  <section class="contact">
    <div class="wrap">
      <h1 class="contact__title">Nuestro equipo</h1>
      <p class="contact__sub">Escribile directo por WhatsApp a quien te atiende.</p>
      {p.members.length ? (
        <div class="team__grid">
          {p.members.map((m) => {
            const first = m.name.split(/\s+/)[0];
            const href = `https://wa.me/${waNumber(m.phone)}?text=${encodeURIComponent(`Hola ${first}, te escribo desde el catálogo de Konecta.`)}`;
            return (
              <article class="tcard">
                <div class="tcard__photo">
                  {m.photo_key ? <img src={`/media/${m.photo_key}`} alt={m.name} loading="lazy" /> : <span>{m.name.slice(0, 1).toUpperCase()}</span>}
                </div>
                <h2 class="tcard__name">{m.name}</h2>
                {m.role_title && <p class="tcard__role">{m.role_title}</p>}
                <a class="tcard__phone" href={href} target="_blank" rel="noopener">{m.phone}</a>
                <a class="btn ccard__btn" href={href} target="_blank" rel="noopener">{waIcon} Enviar mensaje</a>
              </article>
            );
          })}
        </div>
      ) : <p class="empty" style="text-align:center">Pronto vas a ver acá a nuestro equipo.</p>}
    </div>
  </section>
);
