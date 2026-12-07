import { Hono } from 'hono';
import type { Context } from 'hono';
import { hashPassword } from '../lib/crypto';
import { clientIp, sameOrigin } from '../lib/session';
import { nowIso, type Env } from '../lib/types';
import { DeleteUserPage, ImportUsersPage, RegisterPage, UserForm, UsersPage, type UserRow } from '../views/users';

export const VENCIDO_MSG = 'Acceso denegado: cliente vencido. Comunicate con la empresa.';

const MAX_TEMP_GRANTS = 3;

async function setting(db: D1Database, key: string, fallback: string) {
  const r = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>();
  return r?.value ?? fallback;
}
const vendedores = async (db: D1Database) => JSON.parse(await setting(db, 'vendedores', '[]')) as string[];

async function logAction(c: Context<Env>, action: string, userId: number | null, detail = '') {
  await c.env.DB.prepare('INSERT INTO admin_actions (action, user_id, detail, created_at, ip) VALUES (?, ?, ?, ?, ?)')
    .bind(action, userId, detail, nowIso(), clientIp(c)).run();
}

const str = (v: unknown) => String(v ?? '').trim();
const opt = (v: unknown) => str(v) || null;

// Vencimiento del acceso temporal (se puede otorgar hasta 3 veces):
// en los dos primeros vencimientos vuelve a "pendiente"; al tercero queda dado de baja ("vencido").
// Un usuario vencido no puede entrar ni volver a registrarse: solo se habilita si el panel lo elimina.
const EXPIRE_SQL = `UPDATE users SET is_approved = 0, temporary_access = 0,
    status = CASE WHEN COALESCE(temporary_grants_used, 0) >= ${MAX_TEMP_GRANTS} THEN 'vencido' ELSE 'pendiente' END,
    is_active = CASE WHEN COALESCE(temporary_grants_used, 0) >= ${MAX_TEMP_GRANTS} THEN 0 ELSE is_active END
  WHERE temporary_access = 1 AND temporary_expires_at < ?1`;

export async function expireTemporary(db: D1Database, userId?: number) {
  await db.prepare(userId === undefined ? EXPIRE_SQL : `${EXPIRE_SQL} AND id = ?2`)
    .bind(...(userId === undefined ? [nowIso()] : [nowIso(), userId])).run();
}

// ---------- Panel: /konconfig/usuarios (protegido por requireAdmin en index) ----------
export const usersAdmin = new Hono<Env>();

usersAdmin.get('/', async (c) => {
  const db = c.env.DB;
  const vista = c.req.query('vista') === 'todos' ? 'todos' : 'pendientes';
  const q = str(c.req.query('q'));
  // Vence los accesos temporales antes de listar
  await expireTemporary(db);

  const where = vista === 'pendientes'
    ? ["is_active = 1", "is_approved = 0", "status = 'pendiente'"]
    : ['1 = 1'];
  const binds: unknown[] = [];
  if (q) {
    where.push('(username LIKE ?1 OR full_name LIKE ?1 OR email LIKE ?1 OR client_code LIKE ?1 OR numero_cliente LIKE ?1 OR company LIKE ?1)');
    binds.push(`%${q}%`);
  }
  const [rows, pend, all] = await Promise.all([
    db.prepare(`SELECT * FROM users WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT 300`).bind(...binds).all<UserRow>(),
    db.prepare("SELECT COUNT(*) AS n FROM users WHERE is_active = 1 AND is_approved = 0 AND status = 'pendiente'").first<{ n: number }>(),
    db.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>(),
  ]);
  return c.html(<UsersPage users={rows.results} vista={vista} q={q} pendientes={pend?.n ?? 0} todos={all?.n ?? 0}
    msg={c.req.query('ok') ? decodeURIComponent(c.req.query('ok')!) : undefined}
    maxTemp={MAX_TEMP_GRANTS} diasTemp={Number(await setting(db, 'temporary_access_days', '30'))} />);
});

const back = (c: Context<Env>, msg: string, vista = 'pendientes') =>
  c.redirect(`/konconfig/usuarios?vista=${vista}&ok=${encodeURIComponent(msg)}`);

usersAdmin.post('/:id{[0-9]+}/aprobar', async (c) => {
  const id = Number(c.req.param('id'));
  const tipo = (await c.req.parseBody()).tipo === 'distributor' ? 'distributor' : 'client';
  const u = await c.env.DB.prepare('SELECT full_name, username FROM users WHERE id = ?').bind(id).first<{ full_name: string; username: string }>();
  if (!u) return back(c, 'Usuario no encontrado.');
  await c.env.DB.prepare(`UPDATE users SET is_approved = 1, is_active = 1, status = 'aprobado', profile_type = ?,
    temporary_access = 0, temporary_expires_at = NULL, reviewed_at = ? WHERE id = ?`).bind(tipo, nowIso(), id).run();
  await logAction(c, 'aprobar', id, tipo);
  return back(c, `${u.full_name ?? u.username} aprobado como ${tipo === 'distributor' ? 'Distribuidor' : 'Cliente'}.`);
});

usersAdmin.post('/:id{[0-9]+}/temporal', async (c) => {
  const id = Number(c.req.param('id'));
  const u = await c.env.DB.prepare('SELECT full_name, username, temporary_grants_used FROM users WHERE id = ?')
    .bind(id).first<{ full_name: string; username: string; temporary_grants_used: number }>();
  if (!u) return back(c, 'Usuario no encontrado.');
  if ((u.temporary_grants_used ?? 0) >= MAX_TEMP_GRANTS) return back(c, `Ya usó los ${MAX_TEMP_GRANTS} accesos temporales.`);
  const dias = Number(await setting(c.env.DB, 'temporary_access_days', '30'));
  const vence = new Date(Date.now() + dias * 86400_000).toISOString();
  await c.env.DB.prepare(`UPDATE users SET is_approved = 1, temporary_access = 1, temporary_expires_at = ?,
    temporary_grants_used = COALESCE(temporary_grants_used, 0) + 1, reviewed_at = ? WHERE id = ?`).bind(vence, nowIso(), id).run();
  await logAction(c, 'temporal', id, `${dias} días`);
  return back(c, `Acceso temporal de ${dias} días otorgado a ${u.full_name ?? u.username}.`);
});

// Eliminar de la base: confirmación en una página aparte (sin diálogos del navegador)
usersAdmin.get('/:id{[0-9]+}/eliminar', async (c) => {
  const u = await c.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(Number(c.req.param('id'))).first<UserRow>();
  if (!u) return c.notFound();
  return c.html(<DeleteUserPage user={u} />);
});

usersAdmin.post('/:id{[0-9]+}/eliminar', async (c) => {
  const id = Number(c.req.param('id'));
  const u = await c.env.DB.prepare('SELECT username, full_name, email FROM users WHERE id = ?').bind(id)
    .first<{ username: string; full_name: string | null; email: string | null }>();
  if (!u) return back(c, 'Usuario no encontrado.', 'todos');
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM sessions WHERE kind = 'user' AND user_id = ?").bind(id),
    c.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(id),
  ]);
  // Queda registro de quién era, por si hace falta consultarlo después
  await logAction(c, 'eliminar', id, `${u.username} · ${u.full_name ?? ''} · ${u.email ?? ''}`);
  return back(c, `Usuario ${u.full_name ?? u.username} eliminado. Puede volver a registrarse.`, 'todos');
});

usersAdmin.post('/:id{[0-9]+}/rechazar', async (c) => {
  const id = Number(c.req.param('id'));
  // No se borra: queda registrado como rechazado y puede volver a registrarse
  await c.env.DB.prepare(`UPDATE users SET is_approved = 0, is_active = 0, status = 'rechazado', reviewed_at = ? WHERE id = ?`)
    .bind(nowIso(), id).run();
  await logAction(c, 'rechazar', id);
  return back(c, 'Solicitud rechazada.');
});

usersAdmin.get('/nuevo', async (c) => c.html(<UserForm vendedores={await vendedores(c.env.DB)} />));

// ---------- Importación de usuarios del sitio anterior ----------
// Recibe el archivo JSON generado a partir del respaldo de Replit (contraseñas ya cifradas).
// No ejecuta SQL del archivo: cada campo se valida y se inserta con parámetros.
type ImportUser = {
  id: number; username: string; email: string | null; password_hash: string; profile_type: string;
  is_active: number; is_approved: number; full_name: string | null; phone: string | null; company: string | null;
  direccion: string | null; localidad: string | null; provincia: string | null; codigo_postal: string | null;
  client_code: string | null; numero_cliente: string | null; vendedor: string | null; temporary_access: number;
  temporary_expires_at: string | null; temporary_grants_used: number; created_at: string;
};

function validImportUser(u: ImportUser) {
  const s = (v: unknown, max = 255) => v === null || (typeof v === 'string' && v.length <= max);
  return Number.isInteger(u.id) && u.id > 0 && typeof u.username === 'string' && u.username.trim() !== '' && u.username.length <= 100
    && typeof u.password_hash === 'string' && /^pbkdf2\$100000\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/.test(u.password_hash)
    && ['client', 'distributor', 'special'].includes(u.profile_type)
    && [0, 1].includes(u.is_active) && [0, 1].includes(u.is_approved) && [0, 1].includes(u.temporary_access)
    && Number.isInteger(u.temporary_grants_used) && typeof u.created_at === 'string'
    && [u.email, u.full_name, u.phone, u.company, u.direccion, u.localidad, u.provincia, u.codigo_postal,
      u.client_code, u.numero_cliente, u.vendedor, u.temporary_expires_at].every((v) => s(v));
}

usersAdmin.get('/importar', async (c) => {
  const n = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>();
  return c.html(<ImportUsersPage existing={n?.n ?? 0} />);
});

usersAdmin.post('/importar', async (c) => {
  const db = c.env.DB;
  const b = await c.req.parseBody();
  const existing = (await db.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>())?.n ?? 0;
  const fail = (error: string) => c.html(<ImportUsersPage existing={existing} error={error} />, 400);
  const file = b.archivo;
  if (!(file instanceof File) || file.size === 0) return fail('Elegí el archivo usuarios-konecta.json.');
  if (file.size > 5_000_000) return fail('El archivo es demasiado grande.');
  let data: { origen?: string; users?: ImportUser[] };
  try { data = JSON.parse(await file.text()); } catch { return fail('El archivo no es un JSON válido.'); }
  if (data.origen !== 'replit-catalogobrillante' || !Array.isArray(data.users) || !data.users.length)
    return fail('Este archivo no es una exportación de usuarios del sitio anterior.');
  const bad = data.users.filter((u) => !validImportUser(u));
  if (bad.length) return fail(`Hay ${bad.length} usuarios con datos inválidos (primer ID: ${bad[0]?.id ?? '?'}). No se importó nada.`);
  if (existing > 0 && b.reemplazar !== 'si')
    return fail(`Ya hay ${existing} usuarios cargados. Para reemplazarlos marcá la casilla de confirmación.`);

  // Decisión de Konecta (04/12/2026): los accesos temporales ya vencidos no se migran
  const now = nowIso();
  const toImport = data.users.filter((u) => !(u.temporary_access === 1 && u.temporary_expires_at && u.temporary_expires_at < now));
  const skipped = data.users.length - toImport.length;
  const stmts: D1PreparedStatement[] = [];
  if (existing > 0) {
    stmts.push(db.prepare("DELETE FROM sessions WHERE kind = 'user'"), db.prepare('DELETE FROM users'));
  }
  for (let i = 0; i < toImport.length; i += 100) {
    stmts.push(db.prepare(`
      INSERT INTO users (id, username, email, password_hash, profile_type, is_active, is_approved, full_name, phone, company,
        direccion, localidad, provincia, codigo_postal, client_code, numero_cliente, vendedor, temporary_access,
        temporary_expires_at, temporary_grants_used, created_at, status)
      SELECT j->>'id', j->>'username', j->>'email', j->>'password_hash', j->>'profile_type', j->>'is_active', j->>'is_approved',
        j->>'full_name', j->>'phone', j->>'company', j->>'direccion', j->>'localidad', j->>'provincia', j->>'codigo_postal',
        j->>'client_code', j->>'numero_cliente', j->>'vendedor', j->>'temporary_access', j->>'temporary_expires_at',
        j->>'temporary_grants_used', j->>'created_at', CASE WHEN j->>'is_approved' = 1 THEN 'aprobado' ELSE 'pendiente' END
      FROM (SELECT value AS j FROM json_each(?))`).bind(JSON.stringify(toImport.slice(i, i + 100))));
  }
  await db.batch(stmts);
  const total = (await db.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>())?.n ?? 0;
  await logAction(c, 'importar', null, `${toImport.length} importados, ${skipped} temporales vencidos omitidos, reemplazo: ${existing > 0 ? 'sí' : 'no'}`);
  return c.html(<ImportUsersPage existing={total} result={{ imported: toImport.length, skipped, total, replaced: existing }} />);
});

usersAdmin.post('/nuevo', async (c) => {
  const b = await c.req.parseBody();
  const vs = await vendedores(c.env.DB);
  const username = str(b.username), password = String(b.password ?? '');
  if (!username || !password || !str(b.full_name) || !str(b.email))
    return c.html(<UserForm vendedores={vs} error="Completá usuario, contraseña, nombre y email." />, 400);
  const exists = await c.env.DB.prepare('SELECT id FROM users WHERE lower(trim(username)) = lower(?)').bind(username.trim()).first();
  if (exists) return c.html(<UserForm vendedores={vs} error="Ese nombre de usuario ya existe." />, 409);
  const r = await c.env.DB.prepare(`
    INSERT INTO users (username, email, password_hash, profile_type, is_active, is_approved, status, full_name, phone, company,
      direccion, localidad, provincia, codigo_postal, client_code, vendedor, created_at, reviewed_at)
    VALUES (?, ?, ?, ?, 1, 1, 'aprobado', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`).bind(
    username, str(b.email), await hashPassword(password), (b.tipo === 'distributor' || b.tipo === 'special' ? String(b.tipo) : 'client'),
    str(b.full_name), opt(b.phone), opt(b.company), opt(b.direccion), opt(b.localidad), opt(b.provincia),
    opt(b.codigo_postal), opt(b.client_code), opt(b.vendedor), nowIso(), nowIso()).first<{ id: number }>();
  await logAction(c, 'crear', r?.id ?? null, username);
  return back(c, `Usuario ${username} creado y aprobado.`, 'todos');
});

usersAdmin.get('/:id{[0-9]+}', async (c) => {
  const u = await c.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(Number(c.req.param('id'))).first<UserRow>();
  if (!u) return c.notFound();
  return c.html(<UserForm user={u} vendedores={await vendedores(c.env.DB)} msg={c.req.query('ok') ? 'Cambios guardados.' : undefined} />);
});

usersAdmin.post('/:id{[0-9]+}', async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.parseBody();
  const u = await c.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<UserRow>();
  if (!u) return c.notFound();
  const username = str(b.username);
  // Solo se controla si cambió el nombre: hay cuentas del sitio anterior con nombres repetidos
  const renamed = username.trim().toLowerCase() !== u.username.trim().toLowerCase();
  const dup = renamed && await c.env.DB.prepare('SELECT id FROM users WHERE lower(trim(username)) = lower(?) AND id != ?').bind(username.trim(), id).first();
  if (!username || dup) return c.html(<UserForm user={u} vendedores={await vendedores(c.env.DB)} error="Usuario vacío o ya usado por otra cuenta." />, 400);
  const activo = b.activo === '1';
  const stmts = [c.env.DB.prepare(`
    UPDATE users SET username = ?, email = ?, profile_type = ?, is_active = ?, is_approved = ?, status = ?,
      full_name = ?, phone = ?, company = ?, client_code = ?, vendedor = ?, direccion = ?, localidad = ?,
      provincia = ?, codigo_postal = ?, temporary_access = CASE WHEN ? THEN 0 ELSE temporary_access END
    WHERE id = ?`).bind(
    username, opt(b.email), (b.tipo === 'distributor' || b.tipo === 'special' ? String(b.tipo) : 'client'), activo ? 1 : 0, activo ? 1 : 0,
    activo ? 'aprobado' : u.status === 'aprobado' ? 'rechazado' : u.status,
    opt(b.full_name), opt(b.phone), opt(b.company), opt(b.client_code), opt(b.vendedor), opt(b.direccion),
    opt(b.localidad), opt(b.provincia), opt(b.codigo_postal), activo ? 1 : 0, id)];
  const newPass = String(b.password ?? '');
  if (newPass) {
    stmts.push(c.env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(await hashPassword(newPass), id));
    // Al cambiar la contraseña se cierran sus sesiones abiertas
    stmts.push(c.env.DB.prepare("DELETE FROM sessions WHERE kind = 'user' AND user_id = ?").bind(id));
  }
  if (!activo) stmts.push(c.env.DB.prepare("DELETE FROM sessions WHERE kind = 'user' AND user_id = ?").bind(id));
  await c.env.DB.batch(stmts);
  await logAction(c, 'editar', id, newPass ? 'con cambio de contraseña' : '');
  return c.redirect(`/konconfig/usuarios/${id}?ok=1`);
});

// ---------- Registro público ----------
export const registro = new Hono<Env>();

registro.get('/', async (c) => c.html(<RegisterPage vendedores={await vendedores(c.env.DB)} />));

registro.post('/', async (c) => {
  if (!sameOrigin(c)) return c.text('Origen no permitido', 403);
  const db = c.env.DB;
  const b = await c.req.parseBody();
  const vs = await vendedores(db);
  const values = Object.fromEntries(Object.entries(b).filter(([k]) => !k.startsWith('password')).map(([k, v]) => [k, str(v)]));
  const fail = (error: string) => c.html(<RegisterPage vendedores={vs} error={error} values={values} />, 400);

  const username = str(b.username), email = str(b.email), password = String(b.password ?? '');
  for (const f of ['full_name', 'email', 'direccion', 'localidad', 'provincia', 'username'])
    if (!str(b[f])) return fail('Completá todos los campos obligatorios.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('El email no es válido.');
  if (password.length < 8) return fail('La contraseña tiene que tener al menos 8 caracteres.');
  if (password !== String(b.password2 ?? '')) return fail('Las contraseñas no coinciden.');
  if (!vs.includes(str(b.vendedor))) return fail('Elegí un vendedor de la lista.');

  // Frena el envío masivo de solicitudes desde una misma conexión: 5 por hora
  const since = new Date(Date.now() - 3600_000).toISOString();
  const recent = await db.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE scope = 'registro' AND ip = ? AND created_at > ?")
    .bind(clientIp(c), since).first<{ n: number }>();
  if ((recent?.n ?? 0) >= 5) return fail('Demasiadas solicitudes desde esta conexión. Probá más tarde.');
  await db.prepare("INSERT INTO login_attempts (scope, ip, created_at) VALUES ('registro', ?, ?)").bind(clientIp(c), nowIso()).run();

  // Si hay varias cuentas con ese nombre (sitio anterior), alcanza con que una esté activa para rechazarlo
  const existing = await db.prepare(`SELECT id, status, is_active FROM users WHERE lower(trim(username)) = lower(?)
    ORDER BY (status = 'vencido' OR (is_active = 1 AND status != 'rechazado')) DESC, id LIMIT 1`)
    .bind(username.trim()).first<{ id: number; status: string; is_active: number }>();
  const hash = await hashPassword(password);
  const fields = [email, str(b.full_name), opt(b.phone), opt(b.company), str(b.direccion), str(b.localidad),
    str(b.provincia), opt(b.codigo_postal), opt(b.numero_cliente), opt(b.numero_cliente), str(b.vendedor)];

  if (existing) {
    // Como en el sitio actual: una cuenta rechazada o inactiva puede volver a pedir acceso
    if (existing.status === 'vencido') return fail(VENCIDO_MSG);
    if (existing.is_active && existing.status !== 'rechazado') return fail('Ese nombre de usuario ya existe. Elegí otro.');
    await db.prepare(`UPDATE users SET email = ?, full_name = ?, phone = ?, company = ?, direccion = ?, localidad = ?,
      provincia = ?, codigo_postal = ?, numero_cliente = ?, client_code = ?, vendedor = ?, password_hash = ?,
      is_active = 1, is_approved = 0, status = 'pendiente', profile_type = 'client' WHERE id = ?`)
      .bind(...fields, hash, existing.id).run();
  } else {
    await db.prepare(`INSERT INTO users (email, full_name, phone, company, direccion, localidad, provincia, codigo_postal,
      numero_cliente, client_code, vendedor, username, password_hash, profile_type, is_active, is_approved, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'client', 1, 0, 'pendiente', ?)`)
      .bind(...fields, username, hash, nowIso()).run();
  }
  return c.html(<RegisterPage vendedores={vs} ok />);
});
