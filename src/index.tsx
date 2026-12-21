import { marcasAdmin } from './routes/marcas';
import { productoApi, relacionadosAdmin } from './routes/relacionados';
import { Hono } from 'hono';
import type { Context } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { verifyPassword } from './lib/crypto';
import {
  clearFailures, createSession, destroySession, isLockedOut, readSession, recordFailure, sameOrigin,
} from './lib/session';
import { runSync } from './lib/sync';
import type { Bindings, Env, Role } from './lib/types';
import { AjustesPage, Dashboard, IngresosPage, LoginPage, NuevosPage, type ArrivalRow } from './views/config';
import { addManualArrivals, isWeeklySlot, nextMonday6, refreshNewArrivals, removeArrival } from './lib/nuevos';
import { VENCIDO_MSG, expireTemporary, registro, usersAdmin } from './routes/users';
import { barraAdmin, homeContent, media, novedadesAdmin, parseCodes } from './routes/content';
import { avisosAdmin, avisosPublic, serveNoticeImage } from './routes/avisos';
import { descargas } from './routes/descargas';
import { catalogoPdf } from './routes/catalogo-pdf';
import { TeamView, activeMembers, equipoAdmin, serveTeamPhoto } from './routes/equipo';
import { BestSellersView, bestSellersPage, masVendidosAdmin } from './routes/mas-vendidos';
import { syncBestFromDrive } from './lib/best';
import { catalogSections, familias, indexTree, searchProducts, suggestProducts } from './lib/catalog';
import { roleFromProfile } from './lib/prices';
import { CatalogHome, ContactView, IndexPage, LoginView, SearchView, SitePage } from './views/site';

const app = new Hono<Env>();

// www.konecta.com.ar -> konecta.com.ar (una sola dirección, así la sesión no se separa entre las dos)
app.use('*', async (c, next) => {
  const url = new URL(c.req.url);
  if (url.hostname === 'www.konecta.com.ar') {
    url.hostname = 'konecta.com.ar';
    return c.redirect(url.toString(), 301);
  }
  await next();
});

app.use('*', secureHeaders({
  // no-referrer haría que el navegador mande Origin: null en los formularios
  referrerPolicy: 'strict-origin-when-cross-origin',
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    imgSrc: ["'self'", 'data:', 'blob:', 'https://maspedidos.s3.us-west-2.amazonaws.com'],
    styleSrc: ["'self'", "'unsafe-inline'"],
    frameAncestors: ["'none'"],
  },
}));

// Versión de prueba: no se indexa en buscadores y lleva un cartel fijo para no confundirla con el sitio real
app.use('*', async (c, next) => {
  await next();
  if (c.env.PRUEBA !== '1') return;
  c.res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  if (!(c.res.headers.get('content-type') ?? '').includes('text/html')) return;
  const html = await c.res.text();
  const banner = '<div style="position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:9999;background:#FFD60A;color:#1D1D1F;'
    + 'font:600 13px/1.3 -apple-system,Segoe UI,Arial,sans-serif;padding:8px 14px;border-radius:999px;box-shadow:0 4px 16px rgba(0,0,0,.2);pointer-events:none;text-align:center">'
    + 'VERSIÓN DE PRUEBA · copia de los datos · no afecta a konecta.com.ar</div>';
  c.res = new Response(html.replace('</body>', `${banner}</body>`), c.res);
});

// Sincronización disparada al publicar (token aleatorio que se renueva en cada deploy; sin token no hace nada)
app.post('/interno/sincronizar', async (c) => {
  const t = c.req.header('x-sync-token') ?? '';
  if (!c.env.SYNC_TOKEN || t.length < 32 || t !== c.env.SYNC_TOKEN) return c.text('No', 404);
  const r = await runSync(c.env, 'manual');
  return c.json(r);
});

// ---------- Rol del visitante: se decide SIEMPRE en el servidor, nunca por parámetros del navegador ----------
app.use('*', async (c, next) => {
  c.set('role', 'guest');
  c.set('userId', null);
  const s = await readSession(c, 'user');
  if (s?.user_id) {
    await expireTemporary(c.env.DB, s.user_id);
    const u = await c.env.DB.prepare(
      'SELECT profile_type FROM users WHERE id = ? AND is_active = 1 AND is_approved = 1'
    ).bind(s.user_id).first<{ profile_type: string }>();
    if (u) {
      c.set('role', roleFromProfile(u.profile_type));
      c.set('userId', s.user_id);
    }
  }
  await next();
});

// La ruta vieja del panel no existe en la versión nueva
app.all('/adminkon2025/*', (c) => c.notFound());
app.all('/adminkon2025', (c) => c.notFound());
// /config dejó de ser la dirección del panel (ahora es /konconfig)
app.all('/config/*', (c) => c.notFound());
app.all('/config', (c) => c.notFound());

// ---------- Panel /konconfig ----------
const ADMIN_LOCK_MSG = 'Demasiados intentos fallidos. Probá de nuevo en 15 minutos.';

app.get('/konconfig/login', (c) => c.redirect('/konconfig'));

app.post('/konconfig/login', async (c) => {
  if (!sameOrigin(c)) return c.text('Origen no permitido', 403);
  if (await isLockedOut(c, 'admin')) return c.html(<LoginPage error={ADMIN_LOCK_MSG} />, 429);
  const body = await c.req.parseBody();
  const username = String(body.username ?? '').trim();
  const password = String(body.password ?? '');
  // Se verifica la contraseña aunque el usuario no coincida, para no revelar cuál de los dos falló
  const passOk = c.env.ADMIN_PASSWORD_HASH ? await verifyPassword(password, c.env.ADMIN_PASSWORD_HASH) : false;
  const userOk = username.toLowerCase() === c.env.ADMIN_USER.toLowerCase();
  if (!passOk || !userOk) {
    await recordFailure(c, 'admin');
    return c.html(<LoginPage error="Usuario o contraseña incorrectos." username={username} />, 401);
  }
  await clearFailures(c, 'admin');
  await createSession(c, 'admin', null, body.recordar === '1');
  return c.redirect('/konconfig');
});

app.post('/konconfig/logout', async (c) => {
  await destroySession(c, 'admin');
  return c.redirect('/konconfig');
});

// Todo lo que cuelga de /konconfig exige sesión de administrador
const requireAdmin = async (c: any, next: () => Promise<void>) => {
  const s = await readSession(c, 'admin');
  if (!s) {
    if (c.req.method === 'GET') return c.html(<LoginPage />, 401);
    return c.text('No autorizado', 401);
  }
  if (c.req.method !== 'GET' && !sameOrigin(c)) return c.text('Origen no permitido', 403);
  c.header('Cache-Control', 'no-store');
  await next();
};
app.use('/konconfig', requireAdmin);
app.use('/konconfig/*', requireAdmin);
app.use('/api/admin/*', requireAdmin);

const getSettings = async (db: D1Database) => {
  const { results } = await db.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>();
  return Object.fromEntries(results.map((r) => [r.key, r.value]));
};

app.get('/konconfig', async (c) => {
  const db = c.env.DB;
  const settings = await getSettings(db);
  const dias = Number(settings.new_arrivals_days ?? 30);
  const [counts, nuevos, usuarios, lastSync, runs] = await Promise.all([
    db.prepare('SELECT SUM(active = 1) AS activos, SUM(active = 0) AS bajas FROM products').first<{ activos: number; bajas: number }>(),
    db.prepare('SELECT COUNT(*) AS n FROM new_arrivals na JOIN products p ON p.sku = na.sku AND p.active = 1').first<{ n: number }>(),
    db.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>(),
    db.prepare("SELECT * FROM sync_runs WHERE status != 'running' ORDER BY id DESC LIMIT 1").first<any>(),
    db.prepare('SELECT * FROM sync_runs ORDER BY id DESC LIMIT 10').all<any>(),
  ]);
  const msg = c.req.query('ok');
  return c.html(<Dashboard
    msg={msg ? decodeURIComponent(msg) : undefined}
    runs={runs.results}
    stats={{ activos: counts?.activos ?? 0, bajas: counts?.bajas ?? 0, usuarios: usuarios?.n ?? 0, nuevosPeriodo: nuevos?.n ?? 0, dias, lastSync }}
  />);
});

app.post('/konconfig/sync', async (c) => {
  const body = await c.req.parseBody();
  const volver = body.volver === 'ajustes' ? '/konconfig/ajustes' : '/konconfig';
  const r = await runSync(c.env, 'manual', body.forzar === '1');
  const msg = r.ok
    ? r.firstLoad
      ? `Primera carga completa: ${r.total} productos. Quedan como existentes; los nuevos se detectan desde la próxima sincronización.`
      : `Sincronizado: ${r.total} productos · ${r.nuevos} nuevos · ${r.reposiciones} reposiciones · ${r.actualizaciones} cambios · ${r.bajas} bajas.`
    : `Error al sincronizar: ${r.error}`;
  return c.redirect(`${volver}?ok=${encodeURIComponent(msg)}`);
});

// ---------- Nuevos ingresos (lista semanal) ----------
app.get('/konconfig/nuevos', async (c) => {
  const db = c.env.DB;
  const st = await getSettings(db);
  const [{ results }, excl] = await Promise.all([
    db.prepare(`SELECT na.sku, na.first_seen, na.source, p.description, p.active
      FROM new_arrivals na LEFT JOIN products p ON p.sku = na.sku ORDER BY na.first_seen DESC, na.sku`).all<ArrivalRow>(),
    db.prepare('SELECT sku FROM new_arrivals_excluded ORDER BY removed_at DESC').all<{ sku: string }>(),
  ]);
  const msg = c.req.query('ok'); const error = c.req.query('error');
  return c.html(<NuevosPage rows={results} excluded={excl.results.map((r) => r.sku)} days={Number(st.new_arrivals_days ?? 60)} updatedAt={st.new_arrivals_updated_at ?? ''}
    next={nextMonday6()} msg={msg ? decodeURIComponent(msg) : undefined} error={error ? decodeURIComponent(error) : undefined} />);
});
app.post('/konconfig/nuevos/actualizar', async (c) => {
  const r = await refreshNewArrivals(c.env.DB);
  return c.redirect('/konconfig/nuevos?ok=' + encodeURIComponent(`Actualizado: ${r.added} códigos nuevos agregados, ${r.removed} pasaron los ${r.days} días y salieron. Quedan ${r.total}.`));
});
app.post('/konconfig/nuevos/agregar', async (c) => {
  const b = await c.req.parseBody();
  const codes = String(b.codigos ?? '').split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean).slice(0, 300);
  const d = String(b.desde ?? '');
  const since = /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T12:00:00.000Z` : new Date().toISOString();
  if (!codes.length) return c.redirect('/konconfig/nuevos?error=' + encodeURIComponent('Escribí al menos un código.'));
  const r = await addManualArrivals(c.env.DB, codes, since);
  const msg = `Agregados ${r.added.length}.` + (r.missing.length ? ` No están en el catálogo: ${r.missing.join(', ')}.` : '');
  return c.redirect('/konconfig/nuevos?' + (r.added.length ? 'ok=' : 'error=') + encodeURIComponent(msg));
});
app.post('/konconfig/nuevos/quitar', async (c) => {
  const sku = String((await c.req.parseBody()).sku ?? '');
  await removeArrival(c.env.DB, sku);
  return c.redirect('/konconfig/nuevos?ok=' + encodeURIComponent(`Se quitó ${sku}. No vuelve a aparecer solo; si lo querés de nuevo, agregalo a mano.`));
});

app.get('/konconfig/ingresos', async (c) => {
  const kinds = ['nuevo', 'reposicion', 'actualizacion', 'baja'];
  const kind = kinds.includes(c.req.query('tipo') ?? '') ? c.req.query('tipo')! : 'nuevo';
  const { results } = await c.env.DB.prepare(`
    SELECT e.sku, e.kind, e.detail, e.created_at, p.description
    FROM product_events e LEFT JOIN products p ON p.sku = e.sku
    WHERE e.kind = ? ORDER BY e.id DESC LIMIT 200`).bind(kind).all<any>();
  return c.html(<IngresosPage events={results} kind={kind} />);
});

app.get('/konconfig/ajustes', async (c) => {
  const ok = c.req.query('ok');
  const lastSync = await c.env.DB.prepare("SELECT * FROM sync_runs WHERE status != 'running' ORDER BY id DESC LIMIT 1").first<any>();
  return c.html(<AjustesPage settings={await getSettings(c.env.DB)} lastSync={lastSync}
    msg={ok ? (ok === '1' ? 'Ajustes guardados.' : decodeURIComponent(ok)) : undefined} />);
});

app.post('/konconfig/ajustes', async (c) => {
  const b = await c.req.parseBody();
  const list = (v: unknown) => (['1', '2'].includes(String(v)) ? String(v) : '1');
  const days = Math.min(365, Math.max(1, Number(b.new_arrivals_days) || 30));
  const every = ['1', '2', '3', '6', '12', '24'].includes(String(b.sync_every_hours)) ? String(b.sync_every_hours) : '3';
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE settings SET value = ? WHERE key = 'price_list_client'").bind(list(b.price_list_client)),
    c.env.DB.prepare("UPDATE settings SET value = ? WHERE key = 'price_list_distributor'").bind(list(b.price_list_distributor)),
    c.env.DB.prepare("UPDATE settings SET value = ? WHERE key = 'new_arrivals_days'").bind(String(days)),
    c.env.DB.prepare("INSERT INTO settings (key, value) VALUES ('sync_every_hours', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(every),
  ]);
  return c.redirect('/konconfig/ajustes?ok=1');
});

app.route('/konconfig/usuarios', usersAdmin);
app.route('/registro', registro);

app.route('/konconfig/novedades', novedadesAdmin);
app.route('/konconfig/equipo', equipoAdmin);
app.route('/konconfig/mas-vendidos', masVendidosAdmin);
app.route('/konconfig/relacionados', relacionadosAdmin);
app.route('/konconfig/marcas', marcasAdmin);
app.route('/api/producto', productoApi);
app.route('/konconfig/barra', barraAdmin);
app.route('/konconfig/avisos', avisosAdmin);
app.route('/avisos', avisosPublic);
app.get('/mas-vendidos', async (c) => {
  const role = c.get('role');
  const [content, best] = await Promise.all([homeContent(c.env.DB), bestSellersPage(c.env.DB, role)]);
  return c.html(<SitePage title="Más vendidos · Konecta Repuestos" description="Los repuestos más vendidos del mes en Konecta." role={role} notices={content.avisos}><BestSellersView role={role} items={best.items} period={best.period} /></SitePage>);
});
app.get('/equipo', async (c) => {
  const [content, members] = await Promise.all([homeContent(c.env.DB), activeMembers(c.env.DB)]);
  return c.html(<SitePage title="Nuestro equipo · Konecta Repuestos" description="Conocé al equipo de ventas de Konecta Repuestos y escribile por WhatsApp." role={c.get('role')} notices={content.avisos}><TeamView members={members} /></SitePage>);
});
app.get('/contacto', async (c) => {
  const content = await homeContent(c.env.DB);
  return c.html(<SitePage title="Contacto · Konecta Repuestos" description="Contactá a Konecta Repuestos por WhatsApp: ventas y administración." role={c.get('role')} notices={content.avisos}><ContactView /></SitePage>);
});
app.route('/descargas', descargas);
app.route('/catalogo/pdf', catalogoPdf);
app.get('/media/avisos/:batch/:file', (c) => serveNoticeImage(c, c.req.param('batch'), c.req.param('file')));
app.get('/media/equipo/:file', serveTeamPhoto);
app.route('/media', media);

// ---------- Login de clientes y distribuidores ----------
type LoginResult = { ok: true; role: Role } | { ok: false; status: 401 | 403 | 429; error: string };

async function loginUser(c: Context<Env>, username: string, password: string): Promise<LoginResult> {
  if (await isLockedOut(c, 'user')) return { ok: false, status: 429, error: 'Demasiados intentos. Probá en 15 minutos.' };
  // En el sitio anterior hay nombres repetidos (mayúsculas o espacio final) de cuentas distintas:
  // como allá, se prueba la contraseña contra cada coincidencia por usuario o email.
  const input = username.trim();
  const { results: candidates } = await c.env.DB.prepare(`
    SELECT id, username, password_hash, is_active, is_approved, profile_type FROM users
    WHERE lower(trim(username)) = lower(?1) OR lower(trim(email)) = lower(?1)
    ORDER BY is_active DESC, is_approved DESC, (username = ?1) DESC, id LIMIT 10`
  ).bind(input).all<{ id: number; username: string; password_hash: string; is_active: number; is_approved: number; profile_type: string }>();
  let u: (typeof candidates)[number] | undefined;
  for (const cand of candidates) {
    if (await verifyPassword(password, cand.password_hash)) { u = cand; break; }
  }
  // Hash de relleno para que el tiempo de respuesta no revele si el usuario existe
  if (!candidates.length) await verifyPassword(password, 'pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=');
  if (!u) {
    await recordFailure(c, 'user');
    return { ok: false, status: 401, error: 'Los datos ingresados son incorrectos' };
  }
  await expireTemporary(c.env.DB, u.id);
  const fresh = await c.env.DB.prepare('SELECT is_active, is_approved, status FROM users WHERE id = ?').bind(u.id)
    .first<{ is_active: number; is_approved: number; status: string }>();
  if (fresh?.status === 'vencido') return { ok: false, status: 403, error: VENCIDO_MSG };
  if (!fresh?.is_active) {
    await recordFailure(c, 'user');
    return { ok: false, status: 401, error: 'Los datos ingresados son incorrectos' };
  }
  u.is_approved = fresh.is_approved;
  if (!u.is_approved) return { ok: false, status: 403, error: 'Tu cuenta está pendiente de aprobación' };
  await clearFailures(c, 'user');
  await createSession(c, 'user', u.id);
  return { ok: true, role: roleFromProfile(u.profile_type) };
}

app.post('/api/auth/login', async (c) => {
  if (!sameOrigin(c)) return c.json({ error: 'Origen no permitido' }, 403);
  const body: { username?: string; password?: string } = await c.req.json().catch(() => ({}));
  const r = await loginUser(c, String(body.username ?? ''), String(body.password ?? ''));
  return r.ok ? c.json({ ok: true, role: r.role }) : c.json({ error: r.error }, r.status);
});

app.post('/api/auth/logout', async (c) => {
  await destroySession(c, 'user');
  return c.json({ ok: true });
});

const noticesFor = async (db: D1Database) => (await homeContent(db)).avisos;

app.get('/ingresar', async (c) => {
  if (c.get('role') !== 'guest') return c.redirect('/');
  return c.html(<SitePage title="Ingresar · Konecta" role="guest" notices={await noticesFor(c.env.DB)}><LoginView /></SitePage>);
});

app.post('/ingresar', async (c) => {
  if (!sameOrigin(c)) return c.text('Origen no permitido', 403);
  const b = await c.req.parseBody();
  const username = String(b.username ?? '');
  const r = await loginUser(c, username, String(b.password ?? ''));
  if (r.ok) return c.redirect('/');
  return c.html(<SitePage title="Ingresar · Konecta" role="guest" notices={await noticesFor(c.env.DB)}>
    <LoginView error={r.error} username={username} /></SitePage>, r.status);
});

app.post('/salir', async (c) => {
  await destroySession(c, 'user');
  return c.redirect('/');
});

// ---------- Catálogo ----------
app.get('/api/products', async (c) => {
  const r = await searchProducts(c.env.DB, c.get('role'), {
    q: c.req.query('q'), familia: c.req.query('familia'), onlyNew: c.req.query('nuevos') === '1',
    page: Number(c.req.query('page')) || 1, limit: Number(c.req.query('limit')) || 24,
  });
  c.header('Cache-Control', 'private, no-store');
  return c.json({ role: c.get('role'), ...r });
});

app.get('/', async (c) => {
  const role = c.get('role');
  const [content, cat] = await Promise.all([homeContent(c.env.DB), catalogSections(c.env.DB, role)]);
  c.header('Cache-Control', 'private, no-cache');
  return c.html(
    <SitePage title="Konecta Repuestos · Catálogo de repuestos para motosierras, desmalezadoras y más"
      description="Catálogo de repuestos para motosierras, desmalezadoras, grupos electrógenos, compresores, hidrolavadoras y motobombas."
      role={role} notices={content.avisos} scripts={['/js/home.js', '/js/catalogo.js']}>
      <CatalogHome role={role} sections={cat.sections} total={cat.total} flyers={content.flyers} />
    </SitePage>
  );
});

// Sugerencias del buscador (sin precios)
app.get('/api/sugerencias', async (c) => {
  const q = (c.req.query('q') ?? '').trim().slice(0, 60);
  if (q.length < 2) return c.json({ total: 0, items: [] });
  c.header('Cache-Control', 'public, max-age=60');
  return c.json(await suggestProducts(c.env.DB, q));
});

app.get('/indice', async (c) => {
  const [tree, avisos] = await Promise.all([indexTree(c.env.DB), noticesFor(c.env.DB)]);
  c.header('Cache-Control', 'private, no-cache');
  return c.html(<SitePage title="Índice de repuestos · Konecta" role={c.get('role')} notices={avisos} scripts={['/js/home.js']}><IndexPage tree={tree} /></SitePage>);
});

app.get('/buscar', async (c) => {
  const role = c.get('role');
  const q = (c.req.query('q') ?? '').trim().slice(0, 80);
  const familia = c.req.query('familia') || undefined;
  const grupo = c.req.query('grupo') || undefined;
  const marca = c.req.query('marca') || undefined;
  const nuevos = c.req.query('nuevos') === '1';
  const codigos = parseCodes(c.req.query('codigos'));
  const page = Math.max(1, Number(c.req.query('page')) || 1);
  const [r, avisos, tree] = await Promise.all([
    searchProducts(c.env.DB, role, { q, familia, grupo, marca, onlyNew: nuevos, codigos, page, limit: 24 }),
    noticesFor(c.env.DB),
    indexTree(c.env.DB),
  ]);
  c.header('Cache-Control', 'private, no-cache');
  return c.html(
    <SitePage title={`${q || 'Catálogo'} · Konecta Repuestos`} role={role} notices={avisos} scripts={['/js/home.js']}>
      <SearchView role={role} q={q} familia={familia} grupo={grupo} marca={marca} tree={tree} nuevos={nuevos} codigos={codigos} {...r} brandNotes={r.brandMatches} />
    </SitePage>
  );
});

export default {
  fetch: app.fetch,
  async scheduled(event: ScheduledEvent, env: Bindings, ctx: ExecutionContext) {
    // Se despierta cada hora y sincroniza solo si pasó el tiempo elegido en Ajustes desde la última vez
    ctx.waitUntil((async () => {
      // Más vendidos: si hay un reporte de ventas nuevo en Drive, se rehace el ranking
      ctx.waitUntil(syncBestFromDrive(env.DB, env));
      const weekly = isWeeklySlot(new Date(event.scheduledTime));
      // Lunes 6:00: primero se sincroniza (para tomar lo último de Zeus) y después se arma la lista de nuevos ingresos
      if (weekly) { await runSync(env, 'cron'); await refreshNewArrivals(env.DB); return; }
      const every = Number((await env.DB.prepare("SELECT value FROM settings WHERE key = 'sync_every_hours'").first<{ value: string }>())?.value ?? 3);
      const last = await env.DB.prepare("SELECT started_at FROM sync_runs WHERE status != 'running' ORDER BY id DESC LIMIT 1").first<{ started_at: string }>();
      const elapsedH = last ? (Date.now() - Date.parse(last.started_at)) / 3600_000 : Infinity;
      // Si quedó pedida una corrección (por ejemplo, tras arreglar la lectura de la API), se aplica en la próxima hora
      const force = (await env.DB.prepare("SELECT value FROM settings WHERE key = 'sync_force_next'").first<{ value: string }>())?.value === '1';
      if (force || elapsedH >= every - 0.1) await runSync(env, 'cron');
    })());
  },
};
