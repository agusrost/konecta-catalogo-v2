import { Layout } from './layout';

export const LoginPage = (p: { error?: string; username?: string }) => (
  <Layout title="Configuración · Konecta">
    <div class="login">
      <div class="brand"><img src="/img/konecta-blanco.png" alt="Konecta Repuestos" /></div>
      <div class="card">
        <h1>Configuración</h1>
        <p class="muted">Acceso restringido al equipo de Konecta.</p>
        {p.error && <div class="err">{p.error}</div>}
        <form method="post" action="/konconfig/login" autocomplete="on">
          <label for="u">Usuario</label>
          <input id="u" name="username" required autocomplete="username" value={p.username ?? ''} />
          <label for="p">Contraseña</label>
          <input id="p" name="password" type="password" required autocomplete="current-password" />
          <label style="display:flex;gap:8px;align-items:center;font-weight:500;margin-top:10px"><input type="checkbox" name="recordar" value="1" checked style="width:auto;margin:0" /> Mantener la sesión iniciada en este equipo (30 días)</label>
          <p><button class="btn" type="submit" style="width:100%">Ingresar</button></p>
        </form>
      </div>
    </div>
  </Layout>
);

type Stats = {
  activos: number; bajas: number; usuarios: number;
  nuevosPeriodo: number; dias: number;
  lastSync: { started_at: string; status: string; total: number; nuevos: number; reposiciones: number; actualizaciones: number; bajas: number; error: string | null; trigger: string } | null;
};
type Event = { sku: string; kind: string; detail: string; created_at: string; description: string | null };
type Run = { id: number; started_at: string; status: string; total: number | null; nuevos: number; reposiciones: number; actualizaciones: number; bajas: number; trigger: string; error: string | null };

export const fmt = (iso: string) =>
  new Date(iso).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'short', timeStyle: 'short' });

const kindLabel: Record<string, string> = { nuevo: 'Nuevo', reposicion: 'Reposición', actualizacion: 'Actualización', baja: 'Baja' };

export const Shell = (p: { tab: string; children: any; msg?: string }) => (
  <Layout title="Configuración · Konecta">
    <div class="top">
      <img src="/img/konecta-blanco.png" alt="Konecta Repuestos" />
      <form method="post" action="/konconfig/logout"><button class="btn ghost" type="submit">Cerrar sesión</button></form>
    </div>
    <div class="wrap">
      <nav class="tabs">
        <a href="/konconfig" class={p.tab === 'inicio' ? 'on' : ''}>Resumen</a>
        <a href="/konconfig/usuarios" class={p.tab === 'usuarios' ? 'on' : ''}>Usuarios</a>
        <a href="/konconfig/novedades" class={p.tab === 'novedades' ? 'on' : ''}>Novedades</a>
        <a href="/konconfig/avisos" class={p.tab === 'avisos' ? 'on' : ''}>Avisos</a>
        <a href="/konconfig/barra" class={p.tab === 'barra' ? 'on' : ''}>Barra superior</a>
        <a href="/konconfig/equipo" class={p.tab === 'equipo' ? 'on' : ''}>Nuestro equipo</a>
        <a href="/konconfig/nuevos" class={p.tab === 'nuevos' ? 'on' : ''}>Nuevos ingresos</a>
        <a href="/konconfig/mas-vendidos" class={p.tab === 'masvendidos' ? 'on' : ''}>Más vendidos</a>
        <a href="/konconfig/relacionados" class={p.tab === 'relacionados' ? 'on' : ''}>Relacionados</a>
        <a href="/konconfig/marcas" class={p.tab === 'marcas' ? 'on' : ''}>Marcas</a>
        <a href="/konconfig/ingresos" class={p.tab === 'ingresos' ? 'on' : ''}>Ingresos y cambios</a>
        <a href="/konconfig/ajustes" class={p.tab === 'ajustes' ? 'on' : ''}>Ajustes</a>
      </nav>
      {p.msg && <div class="okmsg">{p.msg}</div>}
      {p.children}
    </div>
  </Layout>
);

// ---------- Nuevos ingresos (lista semanal) ----------
export type ArrivalRow = { sku: string; first_seen: string; source: string; description: string | null; active: number | null };
const fdate = (iso: string) => iso ? new Date(iso).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', year: 'numeric' }) : '–';
const fdatetime = (iso: string) => iso ? new Date(iso).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';

export const NuevosPage = (p: { rows: ArrivalRow[]; excluded: string[]; days: number; updatedAt: string; next: string; msg?: string; error?: string }) => (
  <Shell tab="nuevos" msg={p.msg}>
    <h1>Nuevos ingresos</h1>
    <p class="muted">Es el apartado "Nuevos ingresos" del catálogo: los códigos nuevos de los últimos {p.days} días, del más reciente al más viejo.
      Se actualiza solo <b>todos los lunes a las 6:00</b> con los códigos que aparecieron por primera vez en Zeus (por ejemplo, al ingresar una importación).
      Los que pasan los {p.days} días salen solos. Solo toma los códigos que llegan en la sincronización con maspedidos (no los internos de Zeus).</p>
    {p.error && <div class="err">{p.error}</div>}
    <div class="grid2">
      <div class="card">
        <h2>Actualización semanal</h2>
        <p>Última: <b>{p.updatedAt ? fdatetime(p.updatedAt) : 'todavía no se hizo'}</b><br />Próxima: <b>{fdatetime(p.next)}</b></p>
        <form method="post" action="/konconfig/nuevos/actualizar"><button class="btn" type="submit">Actualizar ahora</button></form>
        <p class="muted" style="margin-top:8px">El período de {p.days} días se cambia en Ajustes.</p>
      </div>
      <div class="card">
        <h2>Agregar códigos a mano</h2>
        <form method="post" action="/konconfig/nuevos/agregar">
          <label for="codes">Códigos (separados por coma, espacio o renglón)</label>
          <textarea id="codes" name="codigos" rows={3} placeholder="17261, 14050, 18001-E"></textarea>
          <label for="since">Ingresaron el</label>
          <input id="since" name="desde" type="date" />
          <p><button class="btn" type="submit">Agregar</button></p>
        </form>
        <p class="muted">Sirve para códigos que ingresaron antes de que funcionara el catálogo nuevo, o para destacar alguno. Si no ponés fecha, cuenta desde hoy.</p>
      </div>
    </div>
    <div class="card">
      <h2>En el apartado ahora ({p.rows.length})</h2>
      {p.rows.length ? (
        <table>
          <thead><tr><th>Código</th><th>Producto</th><th>Nuevo desde</th><th>Origen</th><th></th></tr></thead>
          <tbody>{p.rows.map((r) => (
            <tr>
              <td><b>{r.sku}</b></td>
              <td>{r.description ?? '–'}{r.active === 0 && <span class="tag baja" style="margin-left:6px">Sin stock / baja</span>}</td>
              <td>{fdate(r.first_seen)}</td>
              <td>{r.source === 'manual' ? 'Agregado a mano' : 'Automático'}</td>
              <td><form method="post" action={`/konconfig/nuevos/quitar`}><input type="hidden" name="sku" value={r.sku} /><button class="btn ghost" type="submit">Quitar</button></form></td>
            </tr>
          ))}</tbody>
        </table>
      ) : <p class="muted">Todavía no hay códigos. Los nuevos se detectan comparando cada sincronización con la anterior; la primera carga del catálogo quedó como base, así que los que ingresaron antes se pueden agregar a mano.</p>}
      {p.excluded.length > 0 && <p class="muted" style="margin-top:12px">Quitados a mano (no vuelven solos): {p.excluded.join(', ')}. Para que vuelvan, agregalos a mano.</p>}
      {p.rows.length === 0 && <p class="muted" style="display:none"> Los nuevos se detectan comparando cada sincronización con la anterior; la primera carga del catálogo quedó como base, así que los que ingresaron antes se pueden agregar a mano.</p>}
    </div>
  </Shell>
);

export const Dashboard = (p: { stats: Stats; runs: Run[]; msg?: string }) => {
  const s = p.stats;
  return (
    <Shell tab="inicio" msg={p.msg}>
      <h1>Resumen del catálogo</h1>
      <div class="grid">
        <div class="stat"><b>{s.activos.toLocaleString('es-AR')}</b><span>productos publicados</span></div>
        <div class="stat"><b>{s.nuevosPeriodo}</b><span>nuevos ingresos (últimos {s.dias} días)</span></div>
        <div class="stat"><b>{s.bajas}</b><span>dados de baja en la API</span></div>
        <div class="stat"><b>{s.usuarios}</b><span>usuarios registrados</span></div>
      </div>
      <div class="card">
        <div class="row">
          <div>
            <h2>Sincronización con Zeus (API maspedidos)</h2>
            {s.lastSync
              ? <p class="muted">Última: {fmt(s.lastSync.started_at)} · {s.lastSync.trigger === 'cron' ? 'automática' : 'manual'} · {s.lastSync.status === 'ok' ? `${s.lastSync.total} productos leídos` : `error: ${s.lastSync.error}`}</p>
              : <p class="muted">Todavía no se sincronizó. La primera carga deja todos los productos como existentes (no como nuevos).</p>}
            <p class="muted">Se ejecuta sola según la frecuencia elegida en Ajustes.</p>
          </div>
          <form method="post" action="/konconfig/sync" style="flex:0"><button class="btn" type="submit">Sincronizar ahora</button></form>
        </div>
      </div>
      <div class="card">
        <h2>Últimas sincronizaciones</h2>
        <table>
          <thead><tr><th>Fecha</th><th>Tipo</th><th>Estado</th><th>Leídos</th><th>Nuevos</th><th>Repos.</th><th>Cambios</th><th>Bajas</th></tr></thead>
          <tbody>
            {p.runs.map((r) => (
              <tr>
                <td>{fmt(r.started_at)}</td><td>{r.trigger === 'cron' ? 'Automática' : 'Manual'}</td>
                <td>{r.status === 'ok' ? 'OK' : r.status === 'running' ? 'En curso' : <span title={r.error ?? ''}>Error</span>}</td>
                <td>{r.total ?? '–'}</td><td>{r.nuevos}</td><td>{r.reposiciones}</td><td>{r.actualizaciones}</td><td>{r.bajas}</td>
              </tr>
            ))}
            {!p.runs.length && <tr><td colspan={8} class="muted">Sin registros.</td></tr>}
          </tbody>
        </table>
      </div>
    </Shell>
  );
};

export const IngresosPage = (p: { events: Event[]; kind: string }) => (
  <Shell tab="ingresos">
    <h1>Ingresos y cambios</h1>
    <p class="muted">Detectados al comparar cada sincronización por SKU. Un producto que vuelve a tener stock o reaparece es una reposición, no un ingreso nuevo.</p>
    <nav class="tabs">
      {['nuevo', 'reposicion', 'actualizacion', 'baja'].map((k) => (
        <a href={`/konconfig/ingresos?tipo=${k}`} class={p.kind === k ? 'on' : ''}>{kindLabel[k]}</a>
      ))}
    </nav>
    <div class="card">
      <table>
        <thead><tr><th>Fecha</th><th>SKU</th><th>Producto</th><th>Tipo</th><th>Detalle</th></tr></thead>
        <tbody>
          {p.events.map((e) => (
            <tr><td>{fmt(e.created_at)}</td><td><b>{e.sku}</b></td><td>{e.description ?? ''}</td>
              <td><span class={`tag ${e.kind}`}>{kindLabel[e.kind]}</span></td><td class="muted">{e.detail}</td></tr>
          ))}
          {!p.events.length && <tr><td colspan={5} class="muted">No hay registros de este tipo todavía.</td></tr>}
        </tbody>
      </table>
    </div>
  </Shell>
);

export const AjustesPage = (p: { settings: Record<string, string>; msg?: string; lastSync?: Stats['lastSync'] }) => {
  const every = Number(p.settings.sync_every_hours ?? 3);
  const next = p.lastSync ? new Date(Date.parse(p.lastSync.started_at) + every * 3600_000) : null;
  return (
  <Shell tab="ajustes" msg={p.msg}>
    <h1>Ajustes</h1>
    <div class="card">
      <div class="row" style="align-items:center">
        <div>
          <h2>Actualización desde Zeus (API maspedidos)</h2>
          <p class="muted" style="margin:0">
            {p.lastSync
              ? <>Última actualización: <b>{fmt(p.lastSync.started_at)}</b> ({p.lastSync.trigger === 'cron' ? 'automática' : 'manual'}{p.lastSync.status === 'ok' ? `, ${p.lastSync.total} productos` : `, con error: ${p.lastSync.error}`}).</>
              : 'Todavía no se actualizó.'}
            {next && <> Próxima automática: {fmt(next.toISOString())}</>}
          </p>
          <p class="muted" style="margin:6px 0 0">Si hiciste cambios en Zeus (precios, productos nuevos, fotos o categorías) y los necesitás ya en el catálogo, usá el botón.</p>
        </div>
        <form method="post" action="/konconfig/sync" style="flex:0;white-space:nowrap">
          <input type="hidden" name="volver" value="ajustes" />
          <button class="btn" type="submit">Actualizar ahora</button>
        </form>
      </div>
      {p.lastSync?.status === 'error' && (p.lastSync.error ?? '').startsWith('Cambio masivo') && (
        <div class="err" style="margin-top:12px">
          <b>Sincronización frenada por seguridad.</b> {p.lastSync.error}
          <form method="post" action="/konconfig/sync" style="margin-top:8px">
            <input type="hidden" name="volver" value="ajustes" /><input type="hidden" name="forzar" value="1" />
            <button class="btn" type="submit">Aplicar igual (revisé los precios en Zeus)</button>
          </form>
        </div>
      )}
    </div>
    <form method="post" action="/konconfig/ajustes" class="card">
      <h2>Listas de precios por tipo de usuario</h2>
      <p class="muted">Los invitados nunca ven precios.</p>
      <div class="row">
        <div><label for="plc">Clientes</label>
          <select id="plc" name="price_list_client">
            {[1, 2].map((n) => <option value={n} selected={p.settings.price_list_client === String(n)}>Lista {n}{n === 1 ? ' (Clientes)' : ' (Distri)'}</option>)}
          </select></div>
        <div><label for="pld">Distribuidores</label>
          <select id="pld" name="price_list_distributor">
            {[1, 2].map((n) => <option value={n} selected={p.settings.price_list_distributor === String(n)}>Lista {n}{n === 1 ? ' (Clientes)' : ' (Distri)'}</option>)}
          </select></div>
        <div><label for="nad">Días destacado en Nuevos ingresos</label>
          <input id="nad" name="new_arrivals_days" type="number" min="1" max="365" value={p.settings.new_arrivals_days} /></div>
      </div>
      <h2 style="margin-top:20px">Actualización automática</h2>
      <div class="row">
        <div style="max-width:320px"><label for="sye">Actualizar desde Zeus cada</label>
          <select id="sye" name="sync_every_hours">
            {[1, 2, 3, 6, 12, 24].map((h) => <option value={h} selected={every === h}>{h === 1 ? '1 hora' : `${h} horas`}</option>)}
          </select></div>
      </div>
      <p><button class="btn" type="submit">Guardar</button></p>
    </form>
  </Shell>
  );
};
