import { Layout } from './layout';
import { Shell, fmt } from './config';

export type UserRow = {
  id: number; username: string; email: string | null; full_name: string | null; phone: string | null;
  company: string | null; direccion: string | null; localidad: string | null; provincia: string | null;
  codigo_postal: string | null; client_code: string | null; numero_cliente: string | null; vendedor: string | null;
  profile_type: string; is_active: number; is_approved: number; status: string;
  temporary_access: number; temporary_expires_at: string | null; temporary_grants_used: number; created_at: string;
};

const tipo = (t: string) => (t === 'distributor' ? 'Distribuidor' : t === 'special' ? 'Especial' : 'Cliente');

const estado = (u: UserRow) => {
  if (u.status === 'vencido') return <span class="tag baja" title="Venció su tercer acceso temporal">Vencido (baja)</span>;
  if (u.status === 'rechazado') return <span class="tag baja">Rechazado</span>;
  if (!u.is_active) return <span class="tag baja">Inactivo</span>;
  if (u.temporary_access && u.temporary_expires_at)
    return <span class="tag reposicion" title={`Vence ${fmt(u.temporary_expires_at)}`}>Temporal</span>;
  if (u.is_approved) return <span class="tag reposicion">Aprobado</span>;
  return <span class="tag nuevo">Pendiente</span>;
};

const inline = 'display:inline;margin:0';

export const UsersPage = (p: {
  users: UserRow[]; vista: string; q: string; pendientes: number; todos: number; msg?: string; maxTemp: number; diasTemp: number;
}) => (
  <Shell tab="usuarios" msg={p.msg}>
    <div class="row" style="align-items:center;margin-bottom:12px">
      <h1 style="margin:0">Usuarios</h1>
      <div style="flex:0;white-space:nowrap"><a class="btn" href="/konconfig/usuarios/nuevo">+ Crear usuario</a></div>
      {p.todos === 0 && <div style="flex:0;white-space:nowrap"><a href="/konconfig/usuarios/importar">Importar usuarios del sitio anterior</a></div>}
    </div>
    <form method="get" action="/konconfig/usuarios" class="card row" style="align-items:center">
      <input type="hidden" name="vista" value={p.vista} />
      <input name="q" value={p.q} placeholder="Buscar por nombre, email, código de cliente o usuario" />
      <div style="flex:0;white-space:nowrap">
        <button class="btn" type="submit">Buscar</button>
        {p.q && <a href={`/konconfig/usuarios?vista=${p.vista}`}>Limpiar</a>}
      </div>
    </form>
    <nav class="tabs">
      <a href="/konconfig/usuarios?vista=pendientes" class={p.vista === 'pendientes' ? 'on' : ''}>Pendientes de aprobación ({p.pendientes})</a>
      <a href="/konconfig/usuarios?vista=todos" class={p.vista === 'todos' ? 'on' : ''}>Todos los usuarios ({p.todos})</a>
    </nav>
    <div class="card" style="overflow-x:auto">
      <table>
        <thead><tr><th>Nombre / empresa</th><th>Usuario</th><th>Contacto</th><th>Vendedor</th><th>Tipo</th><th>Estado</th><th>Acciones</th></tr></thead>
        <tbody>
          {p.users.map((u) => (
            <tr>
              <td style="min-width:200px"><b>{u.full_name ?? '—'}</b><div class="muted">{u.company ?? ''}{u.localidad ? ` · ${u.localidad}` : ''}</div>
                <div class="muted">Alta {fmt(u.created_at)}</div></td>
              <td>{u.username}{u.client_code && <div class="muted">Cód. {u.client_code}</div>}</td>
              <td>{u.email}<div class="muted">{u.phone ?? ''}</div></td>
              <td class="muted">{u.vendedor}</td>
              <td>{tipo(u.profile_type)}</td>
              <td>{estado(u)}</td>
              <td style="min-width:250px"><div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">
                {!u.is_approved && u.status !== 'rechazado' && u.is_active ? (
                  <>
                    <form method="post" action={`/konconfig/usuarios/${u.id}/aprobar`} style={inline}>
                      <input type="hidden" name="tipo" value="client" /><button class="btn" type="submit" style="padding:6px 10px">Aprobar cliente</button>
                    </form>
                    <form method="post" action={`/konconfig/usuarios/${u.id}/aprobar`} style={inline}>
                      <input type="hidden" name="tipo" value="distributor" /><button class="btn" type="submit" style="padding:6px 10px;background:var(--ink)">Aprobar distribuidor</button>
                    </form>
                    {u.temporary_grants_used < p.maxTemp && (
                      <form method="post" action={`/konconfig/usuarios/${u.id}/temporal`} style={inline}>
                        <button class="btn" type="submit" style="padding:6px 10px;background:#fff;color:var(--ink);border:1px solid var(--line)"
                          title={`Acceso por ${p.diasTemp} días · usados ${u.temporary_grants_used} de ${p.maxTemp}`}>Temporal ({u.temporary_grants_used}/{p.maxTemp})</button>
                      </form>
                    )}
                    <form method="post" action={`/konconfig/usuarios/${u.id}/rechazar`} style={inline}>
                      <button type="submit" style="background:none;border:0;color:var(--red);cursor:pointer;font:inherit">Rechazar</button>
                    </form>
                  </>
                ) : (
                  <a href={`/konconfig/usuarios/${u.id}`}>Editar</a>
                )}
              </div></td>
            </tr>
          ))}
          {!p.users.length && <tr><td colspan={7} class="muted" style="text-align:center;padding:24px">
            {p.vista === 'pendientes' ? 'No hay usuarios pendientes de aprobación.' : 'No se encontraron usuarios.'}</td></tr>}
        </tbody>
      </table>
    </div>
  </Shell>
);

const Field = (p: { name: string; label: string; value?: string | null; type?: string; required?: boolean }) => (
  <div><label for={p.name}>{p.label}{p.required ? ' *' : ''}</label>
    <input id={p.name} name={p.name} type={p.type ?? 'text'} value={p.value ?? ''} required={p.required} /></div>
);

export const UserForm = (p: { user?: UserRow; vendedores: string[]; error?: string; msg?: string }) => {
  const u = p.user;
  const isNew = !u;
  return (
    <Shell tab="usuarios" msg={p.msg}>
      <p><a href="/konconfig/usuarios?vista=todos">← Volver a usuarios</a></p>
      <h1>{isNew ? 'Crear usuario' : `Editar: ${u.full_name ?? u.username}`}</h1>
      {p.error && <div class="err">{p.error}</div>}
      <form method="post" action={isNew ? '/konconfig/usuarios/nuevo' : `/konconfig/usuarios/${u.id}`} class="card">
        <h2>Acceso</h2>
        <div class="row">
          <Field name="username" label="Usuario" value={u?.username} required />
          <Field name="password" label={isNew ? 'Contraseña' : 'Nueva contraseña (dejar vacío para no cambiarla)'} type="password" required={isNew} />
          <div><label for="tipo">Tipo</label>
            <select id="tipo" name="tipo">
              <option value="client" selected={u?.profile_type !== 'distributor' && u?.profile_type !== 'special'}>Cliente (lista Clientes)</option>
              <option value="distributor" selected={u?.profile_type === 'distributor'}>Distribuidor (lista Distri)</option>
              <option value="special" selected={u?.profile_type === 'special'}>Especial (lista 4)</option>
            </select></div>
          {!isNew && <div><label for="activo">Estado</label>
            <select id="activo" name="activo">
              <option value="1" selected={!!u.is_active && !!u.is_approved}>Activo y aprobado</option>
              <option value="0" selected={!u.is_active || !u.is_approved}>Sin acceso</option>
            </select></div>}
        </div>
        <h2 style="margin-top:20px">Datos</h2>
        <div class="row">
          <Field name="full_name" label="Nombre completo" value={u?.full_name} required />
          <Field name="email" label="Email" value={u?.email} type="email" required />
          <Field name="phone" label="Teléfono" value={u?.phone} />
        </div>
        <div class="row">
          <Field name="company" label="Empresa" value={u?.company} />
          <Field name="client_code" label="Código de cliente (Zeus)" value={u?.client_code} />
          <div><label for="vendedor">Vendedor</label>
            <select id="vendedor" name="vendedor">
              {p.vendedores.map((v) => <option value={v} selected={u?.vendedor === v}>{v}</option>)}
            </select></div>
        </div>
        <div class="row">
          <Field name="direccion" label="Dirección" value={u?.direccion} />
          <Field name="localidad" label="Localidad" value={u?.localidad} />
          <Field name="provincia" label="Provincia" value={u?.provincia} />
          <Field name="codigo_postal" label="Código postal" value={u?.codigo_postal} />
        </div>
        <p><button class="btn" type="submit">{isNew ? 'Crear usuario aprobado' : 'Guardar cambios'}</button></p>
        {!isNew && u.temporary_expires_at && <p class="muted">Acceso temporal: vence {fmt(u.temporary_expires_at)} · usados {u.temporary_grants_used}.</p>}
      </form>
      {!isNew && (
        <div class="card">
          <h2>Eliminar usuario</h2>
          <p class="muted">Lo borra de la base de datos. Si lo necesita, puede volver a registrarse con el mismo nombre de usuario.</p>
          <p><a class="btn" href={`/konconfig/usuarios/${u.id}/eliminar`} style="background:var(--red)">Eliminar usuario…</a></p>
        </div>
      )}
    </Shell>
  );
};

export const DeleteUserPage = (p: { user: UserRow }) => {
  const u = p.user;
  return (
    <Shell tab="usuarios">
      <p><a href={`/konconfig/usuarios/${u.id}`}>← Volver al usuario</a></p>
      <h1>¿Eliminar a {u.full_name ?? u.username}?</h1>
      <div class="card">
        <p>Usuario <b>{u.username}</b> · {u.email ?? 'sin email'} · {tipo(u.profile_type)} · {u.vendedor ?? ''}</p>
        <p class="muted">Se borra de la base de datos y se cierran sus sesiones. No se puede deshacer: si quiere volver, tiene que registrarse de nuevo y aprobarlo otra vez.</p>
        <form method="post" action={`/konconfig/usuarios/${u.id}/eliminar`} style="display:flex;gap:10px;align-items:center">
          <button class="btn" type="submit" style="background:var(--red)">Sí, eliminar definitivamente</button>
          <a href={`/konconfig/usuarios/${u.id}`}>Cancelar</a>
        </form>
      </div>
    </Shell>
  );
};

export const ImportUsersPage = (p: { existing: number; error?: string; result?: { imported: number; skipped: number; total: number; replaced: number } }) => (
  <Shell tab="usuarios">
    <p><a href="/konconfig/usuarios?vista=todos">← Volver a usuarios</a></p>
    <h1>Importar usuarios del sitio anterior</h1>
    {p.error && <div class="err">{p.error}</div>}
    {p.result ? (
      <div class="card">
        <p><b>Importación terminada.</b></p>
        <p>Importados: <b>{p.result.imported}</b> · Accesos temporales vencidos que no se migraron: <b>{p.result.skipped}</b>
          {p.result.replaced > 0 && <> · Reemplazó {p.result.replaced} usuarios que había antes</>}</p>
        <p>Usuarios en la base ahora: <b>{p.result.total}</b></p>
        <p><a class="btn" href="/konconfig/usuarios?vista=todos">Ver usuarios</a></p>
      </div>
    ) : (
      <form method="post" enctype="multipart/form-data" class="card">
        <p class="muted">Subí el archivo <b>usuarios-konecta.json</b> generado a partir del respaldo de Replit. Las contraseñas vienen cifradas.
          Los accesos temporales que ya vencieron no se importan.</p>
        <p><input type="file" name="archivo" accept=".json,application/json" required /></p>
        {p.existing > 0 && (
          <p style="color:var(--red)"><label><input type="checkbox" name="reemplazar" value="si" /> Ya hay {p.existing} usuarios cargados.
            Entiendo que se van a <b>borrar todos</b> y reemplazar por los del archivo.</label></p>
        )}
        <p><button class="btn" type="submit">Importar</button></p>
      </form>
    )}
  </Shell>
);

// Registro público provisorio (el diseño final llega con la propuesta visual)
export const RegisterPage = (p: { vendedores: string[]; error?: string; ok?: boolean; values?: Record<string, string> }) => {
  const v = p.values ?? {};
  return (
    <Layout title="Registrarse · Konecta">
      <div class="login" style="max-width:640px">
        <div class="brand"><img src="/img/konecta-blanco.png" alt="Konecta Repuestos" /></div>
        <div class="card">
          {p.ok ? (
            <>
              <h1>Solicitud enviada</h1>
              <p>Recibimos tus datos. Un administrador va a revisar tu cuenta y te avisamos cuando esté habilitada.</p>
              <p><a href="/">Volver al catálogo</a></p>
            </>
          ) : (
            <>
              <h1>Crear cuenta</h1>
              <p class="muted">Registrate para ver precios. Tu cuenta queda pendiente hasta que la aprobemos.</p>
              {p.error && <div class="err">{p.error}</div>}
              <form method="post" action="/registro">
                <div class="row"><Field name="full_name" label="Nombre completo" value={v.full_name} required /><Field name="email" label="Email" type="email" value={v.email} required /></div>
                <div class="row"><Field name="phone" label="Teléfono" value={v.phone} /><Field name="company" label="Empresa" value={v.company} /></div>
                <div class="row"><Field name="direccion" label="Dirección" value={v.direccion} required /><Field name="localidad" label="Localidad" value={v.localidad} required /></div>
                <div class="row"><Field name="provincia" label="Provincia" value={v.provincia} required /><Field name="codigo_postal" label="Código postal" value={v.codigo_postal} /></div>
                <div class="row"><Field name="numero_cliente" label="Número de cliente (si ya tenés)" value={v.numero_cliente} />
                  <div><label for="vendedor">Vendedor *</label>
                    <select id="vendedor" name="vendedor">{p.vendedores.map((x) => <option value={x} selected={v.vendedor === x}>{x}</option>)}</select></div></div>
                <div class="row"><Field name="username" label="Usuario" value={v.username} required /><Field name="password" label="Contraseña (mínimo 8 caracteres)" type="password" required />
                  <Field name="password2" label="Repetir contraseña" type="password" required /></div>
                <p><button class="btn" type="submit" style="width:100%">Enviar solicitud</button></p>
              </form>
            </>
          )}
        </div>
      </div>
    </Layout>
  );
};
