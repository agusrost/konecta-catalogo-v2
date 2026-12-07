import { Hono } from 'hono';
import type { Context } from 'hono';
import { nowIso, type Env, type Role } from '../lib/types';
import { homeContent } from './content';
import { readSession } from '../lib/session';
import { SitePage } from '../views/site';
import { AvisosAdminPage, AvisoDetail, AvisosList, type NoticeRow } from '../views/avisos';

const MAX_PDF = 40 * 1024 * 1024;
const MAX_IMG = 6 * 1024 * 1024;
const MAX_PAGES = 40;
export const CATEGORIES: Record<string, string> = { precios: 'Cambio de precios', novedad: 'Novedad', comunicado: 'Comunicado' };
const VIS = ['todos', 'registrados', 'distribuidores'] as const;

// Quién puede ver cada aviso: los listados de precios no deberían quedar a la vista de cualquiera
export const canSee = (role: Role, visibility: string) =>
  visibility === 'todos' || (visibility === 'registrados' && role !== 'guest') || (visibility === 'distribuidores' && role === 'distributor');

async function startsWith(file: File, magic: number[]) {
  const head = new Uint8Array(await file.slice(0, magic.length).arrayBuffer());
  return magic.every((b, i) => head[i] === b);
}
const isPng = (f: File) => startsWith(f, [0x89, 0x50, 0x4e, 0x47]);
const isWebp = async (f: File) =>
  (await startsWith(f, [0x52, 0x49, 0x46, 0x46])) && new TextDecoder().decode(await f.slice(8, 12).arrayBuffer()) === 'WEBP';

// ---------- Panel: /konconfig/avisos ----------
export const avisosAdmin = new Hono<Env>();

const listAll = async (db: D1Database) =>
  (await db.prepare('SELECT * FROM notices ORDER BY published_at DESC, id DESC').all<NoticeRow>()).results;

avisosAdmin.get('/', async (c) =>
  c.html(<AvisosAdminPage items={await listAll(c.env.DB)} msg={c.req.query('ok') ? decodeURIComponent(c.req.query('ok')!) : undefined} />));

avisosAdmin.post('/', async (c) => {
  const fail = async (error: string) => c.html(<AvisosAdminPage items={await listAll(c.env.DB)} error={error} />, 400);
  const form = await c.req.formData();
  const title = String(form.get('title') ?? '').trim().slice(0, 140);
  const category = String(form.get('category') ?? '');
  const visibility = String(form.get('visibility') ?? '');
  const summary = String(form.get('summary') ?? '').trim().slice(0, 300) || null;
  const pubDate = String(form.get('published_at') ?? '');
  const pdf = form.get('pdf');
  const images = form.getAll('images').filter((x): x is File => x instanceof File);
  const sizes = String(form.get('sizes') ?? '').split(',').map((s) => s.split('x').map(Number));

  if (!title) return fail('Poné un título.');
  if (!CATEGORIES[category]) return fail('Elegí una categoría.');
  if (!(VIS as readonly string[]).includes(visibility)) return fail('Elegí quién puede verlo.');
  if (!(pdf instanceof File) || pdf.size === 0) return fail('Elegí un archivo PDF.');
  if (pdf.size > MAX_PDF) return fail('El PDF supera los 40 MB.');
  if (!(await startsWith(pdf, [0x25, 0x50, 0x44, 0x46]))) return fail('El archivo no es un PDF válido.');
  if (!images.length) return fail('No llegaron las páginas convertidas. Volvé a intentar (hace falta JavaScript activo).');
  if (images.length > MAX_PAGES) return fail(`El PDF tiene más de ${MAX_PAGES} páginas.`);
  for (const img of images) if (img.size > MAX_IMG || !((await isPng(img)) || (await isWebp(img)))) return fail('Una de las páginas convertidas no es válida.');

  // Excel opcional (por ejemplo el listado de cambios de precios)
  const xlsx = form.get('xlsx');
  const hasXlsx = xlsx instanceof File && xlsx.size > 0;
  if (hasXlsx) {
    if (xlsx.size > 10 * 1024 * 1024) return fail('El Excel supera los 10 MB.');
    if (!/\.xlsx$/i.test(xlsx.name) || !(await startsWith(xlsx, [0x50, 0x4b, 0x03, 0x04]))) return fail('El archivo de Excel tiene que ser .xlsx.');
  }

  const batch = crypto.randomUUID();
  const pdfKey = `avisos/${batch}/original.pdf`;
  let xlsxKey: string | null = null, xlsxName: string | null = null;
  if (hasXlsx) {
    xlsxKey = `avisos/${batch}/listado.xlsx`;
    xlsxName = xlsx.name.replace(/[^\w.\- áéíóúñÁÉÍÓÚÑ]/g, '').slice(0, 100) || 'listado.xlsx';
    await c.env.FILES.put(xlsxKey, xlsx.stream(), { httpMetadata: { contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' } });
  }
  await c.env.FILES.put(pdfKey, pdf.stream(), { httpMetadata: { contentType: 'application/pdf' } });
  const keys: string[] = [];
  for (let i = 0; i < images.length; i++) {
    const png = await isPng(images[i]);
    const key = `avisos/${batch}/pagina-${i + 1}.${png ? 'png' : 'webp'}`;
    await c.env.FILES.put(key, images[i].stream(), { httpMetadata: { contentType: png ? 'image/png' : 'image/webp' } });
    keys.push(key);
  }
  const published = /^\d{4}-\d{2}-\d{2}$/.test(pubDate) ? `${pubDate}T12:00:00.000Z` : nowIso();
  const [w, h] = sizes[0] ?? [];
  const pdfName = pdf.name.replace(/[^\w.\- áéíóúñÁÉÍÓÚÑ]/g, '').slice(0, 100) || 'aviso.pdf';
  await c.env.DB.prepare(`INSERT INTO notices (batch_id, title, category, summary, visibility, pdf_key, pdf_name, pages, page_keys, width, height, active, published_at, created_at, xlsx_key, xlsx_name)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`).bind(batch, title, category, summary, visibility, pdfKey, pdfName,
    images.length, JSON.stringify(keys), Number.isFinite(w) ? w : null, Number.isFinite(h) ? h : null, published, nowIso(), xlsxKey, xlsxName).run();
  return c.redirect(`/konconfig/avisos?ok=${encodeURIComponent(`"${title}" publicado.`)}`);
});

avisosAdmin.post('/:id{[0-9]+}/estado', async (c) => {
  await c.env.DB.prepare('UPDATE notices SET active = 1 - active WHERE id = ?').bind(Number(c.req.param('id'))).run();
  return c.redirect('/konconfig/avisos');
});

avisosAdmin.post('/:id{[0-9]+}/visibilidad', async (c) => {
  const v = String((await c.req.parseBody()).visibility ?? '');
  if ((VIS as readonly string[]).includes(v))
    await c.env.DB.prepare('UPDATE notices SET visibility = ? WHERE id = ?').bind(v, Number(c.req.param('id'))).run();
  return c.redirect(`/konconfig/avisos?ok=${encodeURIComponent('Visibilidad actualizada.')}`);
});

avisosAdmin.post('/:id{[0-9]+}/borrar', async (c) => {
  const n = await c.env.DB.prepare('SELECT pdf_key, page_keys, xlsx_key FROM notices WHERE id = ?').bind(Number(c.req.param('id'))).first<{ pdf_key: string; page_keys: string; xlsx_key: string | null }>();
  if (n) {
    await c.env.FILES.delete([n.pdf_key, ...(JSON.parse(n.page_keys) as string[]), ...(n.xlsx_key ? [n.xlsx_key] : [])]);
    await c.env.DB.prepare('DELETE FROM notices WHERE id = ?').bind(Number(c.req.param('id'))).run();
  }
  return c.redirect(`/konconfig/avisos?ok=${encodeURIComponent('Aviso borrado.')}`);
});

// ---------- Público: /avisos ----------
export const avisosPublic = new Hono<Env>();

const getNotice = async (c: Context<Env>) =>
  c.env.DB.prepare('SELECT * FROM notices WHERE id = ? AND active = 1').bind(Number(c.req.param('id'))).first<NoticeRow>();

avisosPublic.get('/', async (c) => {
  const role = c.get('role');
  const cat = CATEGORIES[c.req.query('tipo') ?? ''] ? c.req.query('tipo')! : '';
  const [rows, content] = await Promise.all([
    c.env.DB.prepare(`SELECT * FROM notices WHERE active = 1 ${cat ? 'AND category = ?' : ''} ORDER BY published_at DESC, id DESC LIMIT 60`)
      .bind(...(cat ? [cat] : [])).all<NoticeRow>(),
    homeContent(c.env.DB),
  ]);
  c.header('Cache-Control', 'private, no-cache');
  return c.html(<SitePage title="Avisos · Konecta Repuestos" role={role} notices={content.avisos} scripts={['/js/home.js']}>
    <AvisosList items={rows.results.map((n) => ({ ...n, allowed: canSee(role, n.visibility) }))} cat={cat} role={role} />
  </SitePage>);
});

avisosPublic.get('/:id{[0-9]+}', async (c) => {
  const role = c.get('role');
  const n = await getNotice(c);
  if (!n) return c.notFound();
  const content = await homeContent(c.env.DB);
  c.header('Cache-Control', 'private, no-cache');
  return c.html(<SitePage title={`${n.title} · Avisos · Konecta`} role={role} notices={content.avisos} scripts={['/js/home.js']}>
    <AvisoDetail n={n} allowed={canSee(role, n.visibility)} role={role} />
  </SitePage>);
});

avisosPublic.get('/:id{[0-9]+}/pdf', async (c) => {
  const n = await getNotice(c);
  if (!n) return c.notFound();
  if (!canSee(c.get('role'), n.visibility)) return c.redirect('/ingresar');
  const obj = await c.env.FILES.get(n.pdf_key);
  if (!obj) return c.notFound();
  return new Response(obj.body, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(n.pdf_name || 'aviso.pdf')}`,
      'Cache-Control': 'private, no-store',
    },
  });
});

avisosPublic.get('/:id{[0-9]+}/xlsx', async (c) => {
  const n = await getNotice(c);
  if (!n || !n.xlsx_key) return c.notFound();
  if (!canSee(c.get('role'), n.visibility)) return c.redirect('/ingresar');
  const obj = await c.env.FILES.get(n.xlsx_key);
  if (!obj) return c.notFound();
  return new Response(obj.body, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(n.xlsx_name || 'listado.xlsx')}`,
      'Cache-Control': 'private, no-store',
    },
  });
});

// Imágenes de las páginas: se sirven solo a quien puede ver el aviso
export async function serveNoticeImage(c: Context<Env>, batch: string, file: string) {
  if (!/^[0-9a-f-]{36}$/.test(batch) || !/^pagina-\d+\.(webp|png)$/.test(file)) return c.notFound();
  const n = await c.env.DB.prepare('SELECT visibility FROM notices WHERE batch_id = ? AND active = 1').bind(batch).first<{ visibility: string }>();
  if (!n) return c.notFound();
  // El administrador ve todo desde el panel
  if (!canSee(c.get('role'), n.visibility) && !(await readSession(c, 'admin'))) return c.notFound();
  const obj = await c.env.FILES.get(`avisos/${batch}/${file}`);
  if (!obj) return c.notFound();
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('Cache-Control', n.visibility === 'todos' ? 'public, max-age=86400' : 'private, max-age=3600');
  return new Response(obj.body, { headers });
}
