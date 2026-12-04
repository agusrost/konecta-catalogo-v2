import { Layout } from './layout';

export const LoginPage = (p: { error?: string; username?: string }) => (
  <Layout title="Configuración · Konecta">
    <div class="login">
      <div class="brand"><img src="/img/konecta-blanco.png" alt="Konecta Repuestos" /></div>
      <div class="card">
        <h1>Configuración</h1>
        <p class="muted">Acceso restringido al equipo de Konecta.</p>
        {p.error && <div class="err">{p.error}</div>}
        <form method="post" action="/config/login" autocomplete="on">
          <label for="u">Usuario</label>
          <input id="u" name="username" required autocomplete="username" value={p.username ?? ''} />
          <label for="p">Contraseña</label>
          <input id="p" name="password" type="password" required autocomplete="current-password" />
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
      <form method="post" action="/config/logout"><button class="btn ghost" type="submit">Cerrar sesión</button></form>
    </div>
    <div class="wrap">
      <nav class="tabs">
        <a href="/config" class={p.tab === 'inicio' ? 'on' : ''}>Resumen</a>
        <a href="/config/usuarios" class={p.tab === 'usuarios' ? 'on' : ''}>Usuarios</a>
        <a href="/config/novedades" class={p.tab === 'novedades' ? 'on' : ''}>Novedades</a>
        <a href="/config/avisos" class={p.tab === 'avisos' ? 'on' : ''}>Avisos</a>
        <a href="/config/barra" class={p.tab === 'barra' ? 'on' : ''}>Barra superior</a>
        <a href="/config/ingresos" class={p.tab === 'ingresos' ? 'on' : ''}>Ingresos y cambios</a>
        <a href="/config/ajustes" class={p.tab === 'ajustes' ? 'on' : ''}>Ajustes</a>
      </nav>
      {p.msg && <div class="okmsg">{p.msg}</div>}
      {p.children}
    </div>
  </Layout>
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
          <form method="post" action="/config/sync" style="flex:0"><button class="btn" type="submit">Sincronizar ahora</button></form>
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
        <a href={`/config/ingresos?tipo=${k}`} class={p.kind === k ? 'on' : ''}>{kindLabel[k]}</a>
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
        <form method="post" action="/config/sync" style="flex:0;white-space:nowrap">
          <input type="hidden" name="volver" value="ajustes" />
          <button class="btn" type="submit">Actualizar ahora</button>
        </form>
      </div>
    </div>
    <form method="post" action="/config/ajustes" class="card">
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
