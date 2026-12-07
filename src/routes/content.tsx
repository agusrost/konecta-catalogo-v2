import { Hono } from 'hono';
import { nowIso, type Env } from '../lib/types';
import { BarraPage, NovedadesPage, type Announcement, type Flyer } from '../views/content';

const MAX_PDF = 20 * 1024 * 1024;
const MAX_IMG = 6 * 1024 * 1024;
const MAX_PAGES = 10;

const dateOrNull = (v: unknown) => {
  const s = String(v ?? '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};
// "Hasta" incluye el día completo
const endOfDay = (d: string | null) => (d ? `${d}T23:59:59.999Z` : null);
const startOfDay = (d: string | null) => (d ? `${d}T00:00:00.000Z` : null);

async function startsWith(file: File, magic: number[]) {
  const head = new Uint8Array(await file.slice(0, magic.length).arrayBuffer());
  return magic.every((b, i) => head[i] === b);
}
const isWebpOrPng = async (f: File) =>
  (await startsWith(f, [0x89, 0x50, 0x4e, 0x47])) || // PNG
  ((await startsWith(f, [0x52, 0x49, 0x46, 0x46])) && new TextDecoder().decode(await f.slice(8, 12).arrayBuffer()) === 'WEBP');

// "CR-17007, cr 17008; 14050" -> ['CR-17007','CR-17008','14050'] (sin repetidos, máx. 30)
export const parseCodes = (v: unknown) =>
  [...new Set(String(v ?? '').split(/[,;\n]+/).map((x) => x.trim().toUpperCase()).filter(Boolean))].slice(0, 30);

// ---------- /konconfig/novedades ----------
export const novedadesAdmin = new Hono<Env>();

const list = async (db: D1Database) =>
  (await db.prepare('SELECT * FROM flyers ORDER BY created_at DESC, page ASC').all<Flyer>()).results;

novedadesAdmin.get('/', async (c) =>
  c.html(<NovedadesPage flyers={await list(c.env.DB)} msg={c.req.query('ok') ? decodeURIComponent(c.req.query('ok')!) : undefined} />));

const MAX_FLYERS = 20;
const ORIGINAL_TYPES: { ext: string; type: string; magic: number[] }[] = [
  { ext: 'pdf', type: 'application/pdf', magic: [0x25, 0x50, 0x44, 0x46] },
  { ext: 'png', type: 'image/png', magic: [0x89, 0x50, 0x4e, 0x47] },
  { ext: 'jpg', type: 'image/jpeg', magic: [0xff, 0xd8, 0xff] },
];
async function originalType(f: File) {
  for (const t of ORIGINAL_TYPES) if (await startsWith(f, t.magic)) return t;
  if ((await startsWith(f, [0x52, 0x49, 0x46, 0x46])) && new TextDecoder().decode(await f.slice(8, 12).arrayBuffer()) === 'WEBP')
    return { ext: 'webp', type: 'image/webp', magic: [] };
  return null;
}

// Recibe los archivos originales (PDF o imágenes) y las piezas ya normalizadas a 1080x1920 en el navegador
novedadesAdmin.post('/', async (c) => {
  const fail = async (error: string) => c.html(<NovedadesPage flyers={await list(c.env.DB)} error={error} />, 400);
  const form = await c.req.formData();
  const title = String(form.get('title') ?? '').trim().slice(0, 120);
  const originals = form.getAll('originals').filter((x): x is File => x instanceof File && x.size > 0);
  const images = form.getAll('images').filter((x): x is File => x instanceof File);
  const sizes = String(form.get('sizes') ?? '').split(',').map((s) => s.split('x').map(Number));
  const origins = String(form.get('origins') ?? '').split(',').map(Number);

  if (!title) return fail('Poné un título.');
  if (!originals.length) return fail('Elegí al menos un archivo (PDF o imagen).');
  if (!images.length) return fail('No llegaron las piezas procesadas. Volvé a intentar (hace falta JavaScript activo).');
  if (images.length > MAX_FLYERS) return fail(`Se pueden importar hasta ${MAX_FLYERS} flyers por vez.`);
  const types = [];
  for (const f of originals) {
    if (f.size > MAX_PDF) return fail(`${f.name} supera los 20 MB.`);
    const t = await originalType(f);
    if (!t) return fail(`${f.name}: solo se aceptan PDF, PNG, JPG o WebP.`);
    types.push(t);
  }
  for (const img of images) {
    if (img.size > MAX_IMG || !(await isWebpOrPng(img))) return fail('Una de las piezas procesadas no es válida.');
  }

  const batch = crypto.randomUUID();
  const originalKeys: string[] = [];
  for (let k = 0; k < originals.length; k++) {
    const key = `flyers/${batch}/original-${k + 1}.${types[k].ext}`;
    await c.env.FILES.put(key, originals[k].stream(), { httpMetadata: { contentType: types[k].type } });
    originalKeys.push(key);
  }
  const now = nowIso();
  const starts = startOfDay(dateOrNull(form.get('starts_at')));
  const ends = endOfDay(dateOrNull(form.get('ends_at')));
  const codes = parseCodes(form.get('codes'));
  const stmts: D1PreparedStatement[] = [];
  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    const png = await startsWith(img, [0x89, 0x50, 0x4e, 0x47]);
    const key = `flyers/${batch}/pagina-${i + 1}.${png ? 'png' : 'webp'}`;
    await c.env.FILES.put(key, img.stream(), {
      httpMetadata: { contentType: png ? 'image/png' : 'image/webp', cacheControl: 'public, max-age=31536000, immutable' },
    });
    const [w, h] = sizes[i] ?? [];
    const origin = originalKeys[Number.isInteger(origins[i]) && origins[i] < originalKeys.length ? origins[i] : 0];
    stmts.push(c.env.DB.prepare(`INSERT INTO flyers (batch_id, title, page, pages, pdf_key, image_key, width, height, active, starts_at, ends_at, created_at, codes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`).bind(batch, title, i + 1, images.length, origin, key,
      Number.isFinite(w) ? w : null, Number.isFinite(h) ? h : null, starts, ends, now, codes.length ? codes.join(', ') : null));
  }
  await c.env.DB.batch(stmts);
  const msg = images.length === 1 ? `"${title}" importado.` : `"${title}" importado: ${images.length} flyers.`;
  return c.redirect(`/konconfig/novedades?ok=${encodeURIComponent(msg)}`);
});

// Códigos de cada flyer: avisa cuáles no existen en el catálogo
novedadesAdmin.post('/:id{[0-9]+}/codigos', async (c) => {
  const codes = parseCodes((await c.req.parseBody()).codes);
  await c.env.DB.prepare('UPDATE flyers SET codes = ? WHERE id = ?').bind(codes.length ? codes.join(', ') : null, Number(c.req.param('id'))).run();
  let msg = codes.length ? `Códigos guardados (${codes.length}).` : 'Códigos borrados.';
  if (codes.length) {
    const norm = codes.map((x) => x.toLowerCase().replace(/[\s\-_.\/]/g, ''));
    const { results } = await c.env.DB.prepare('SELECT sku_norm FROM products WHERE active = 1 AND sku_norm IN (SELECT value FROM json_each(?))')
      .bind(JSON.stringify(norm)).all<{ sku_norm: string }>();
    const found = new Set(results.map((r) => r.sku_norm));
    const missing = codes.filter((_, i) => !found.has(norm[i]));
    if (missing.length) msg += ` Atención: no están en el catálogo: ${missing.join(', ')}.`;
  }
  return c.redirect(`/konconfig/novedades?ok=${encodeURIComponent(msg)}`);
});

novedadesAdmin.post('/:id{[0-9]+}/estado', async (c) => {
  await c.env.DB.prepare('UPDATE flyers SET active = 1 - active WHERE id = ?').bind(Number(c.req.param('id'))).run();
  return c.redirect('/konconfig/novedades');
});

novedadesAdmin.post('/:id{[0-9]+}/borrar', async (c) => {
  const db = c.env.DB;
  const f = await db.prepare('SELECT image_key, pdf_key FROM flyers WHERE id = ?').bind(Number(c.req.param('id'))).first<{ image_key: string; pdf_key: string }>();
  if (f) {
    await db.prepare('DELETE FROM flyers WHERE id = ?').bind(Number(c.req.param('id'))).run();
    await c.env.FILES.delete(f.image_key);
    // El PDF original se borra cuando ya no queda ninguna página suya
    const left = await db.prepare('SELECT COUNT(*) AS n FROM flyers WHERE pdf_key = ?').bind(f.pdf_key).first<{ n: number }>();
    if (!left?.n) await c.env.FILES.delete(f.pdf_key);
  }
  return c.redirect(`/konconfig/novedades?ok=${encodeURIComponent('Flyer borrado.')}`);
});

// ---------- /konconfig/barra ----------
export const barraAdmin = new Hono<Env>();

const listBarra = async (db: D1Database) =>
  (await db.prepare('SELECT * FROM announcements ORDER BY sort_order, id').all<Announcement>()).results;

const cleanLink = (v: unknown) => {
  const s = String(v ?? '').trim();
  if (!s) return null;
  // Solo links internos (/...) o https, para que nadie pueda inyectar javascript:
  return s.startsWith('/') || /^https:\/\//i.test(s) ? s.slice(0, 300) : undefined;
};

barraAdmin.get('/', async (c) =>
  c.html(<BarraPage items={await listBarra(c.env.DB)} msg={c.req.query('ok') ? decodeURIComponent(c.req.query('ok')!) : undefined} />));

barraAdmin.post('/', async (c) => {
  const b = await c.req.parseBody();
  const text = String(b.text ?? '').trim().slice(0, 140);
  const link = cleanLink(b.link);
  if (!text) return c.html(<BarraPage items={await listBarra(c.env.DB)} error="Escribí el texto del mensaje." />, 400);
  if (link === undefined) return c.html(<BarraPage items={await listBarra(c.env.DB)} error="El link tiene que empezar con / o con https://" />, 400);
  await c.env.DB.prepare('INSERT INTO announcements (text, link, active, sort_order, starts_at, ends_at, created_at) VALUES (?, ?, 1, ?, ?, ?, ?)')
    .bind(text, link, Number(b.sort_order) || 0, startOfDay(dateOrNull(b.starts_at)), endOfDay(dateOrNull(b.ends_at)), nowIso()).run();
  return c.redirect(`/konconfig/barra?ok=${encodeURIComponent('Mensaje agregado.')}`);
});

barraAdmin.post('/:id{[0-9]+}', async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.parseBody();
  if (b.op === 'borrar') {
    await c.env.DB.prepare('DELETE FROM announcements WHERE id = ?').bind(id).run();
    return c.redirect(`/konconfig/barra?ok=${encodeURIComponent('Mensaje borrado.')}`);
  }
  const text = String(b.text ?? '').trim().slice(0, 140);
  const link = cleanLink(b.link);
  if (!text || link === undefined)
    return c.html(<BarraPage items={await listBarra(c.env.DB)} error="Revisá el texto y el link (tiene que empezar con / o https://)." />, 400);
  await c.env.DB.prepare('UPDATE announcements SET text = ?, link = ?, active = ?, sort_order = ?, starts_at = ?, ends_at = ? WHERE id = ?')
    .bind(text, link, b.active === '0' ? 0 : 1, Number(b.sort_order) || 0, startOfDay(dateOrNull(b.starts_at)), endOfDay(dateOrNull(b.ends_at)), id).run();
  return c.redirect(`/konconfig/barra?ok=${encodeURIComponent('Mensaje guardado.')}`);
});

// ---------- Archivos públicos (imágenes de flyers) ----------
export const media = new Hono<Env>();

media.get('/flyers/:batch/:file', async (c) => {
  const { batch, file } = c.req.param();
  // Lotes subidos desde el panel (uuid/pagina-N) o los flyers iniciales precargados (inicial/nombre.webp)
  const ok = (/^[0-9a-f-]{36}$/.test(batch) && /^pagina-\d+\.(webp|png)$/.test(file))
    || (batch === 'inicial' && /^[a-z0-9-]+\.webp$/.test(file));
  if (!ok) return c.notFound();
  const obj = await c.env.FILES.get(`flyers/${batch}/${file}`);
  if (!obj) return c.notFound();
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('etag', obj.httpEtag);
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  return new Response(obj.body, { headers });
});

// Datos para la portada: avisos vigentes y flyers al azar
export async function homeContent(db: D1Database) {
  const now = nowIso();
  const vigente = '(starts_at IS NULL OR starts_at <= ?1) AND (ends_at IS NULL OR ends_at >= ?1)';
  const [avisos, flyers] = await Promise.all([
    db.prepare(`SELECT text, link FROM announcements WHERE active = 1 AND ${vigente} ORDER BY sort_order, id`).bind(now).all<{ text: string; link: string | null }>(),
    db.prepare(`SELECT id, title, image_key, width, height, codes FROM flyers WHERE active = 1 AND ${vigente} ORDER BY RANDOM() LIMIT 7`).bind(now).all<{ id: number; title: string; image_key: string; width: number | null; height: number | null; codes: string | null }>(),
  ]);
  return { avisos: avisos.results, flyers: flyers.results };
}
