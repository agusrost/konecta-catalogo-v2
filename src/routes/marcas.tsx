import { Hono } from 'hono';
import { prettyFamilia, prettyGroup } from '../lib/catalog';
import { componentOf, isNumericMarca, isRepuestos, loadBrands } from '../lib/marcas';
import type { Env } from '../lib/types';
import { buildXlsx, xlsxResponse } from '../lib/xlsx';
import { Shell } from '../views/config';

// ---------- Configuración › Marcas: equivalencias "Marca XX" → marca de máquina (solo visual) ----------
export const marcasAdmin = new Hono<Env>();

type CodeRow = { code: string; n: number; rep: number; grupos: string; ejemplos: string; name: string | null; active: number | null };

async function codes(db: D1Database) {
  const { results } = await db.prepare(`
    SELECT TRIM(p.marca) AS code, COUNT(*) AS n,
           SUM(CASE WHEN p.grupo = '01- REPUESTOS' THEN 1 ELSE 0 END) AS rep,
           GROUP_CONCAT(DISTINCT p.familia) AS grupos,
           (SELECT GROUP_CONCAT(x, ' / ') FROM (SELECT sku || ' ' || TRIM(REPLACE(REPLACE(description, '|', ' '), '  ', ' ')) AS x FROM products q
              WHERE TRIM(q.marca) = TRIM(p.marca) AND q.active = 1 ORDER BY q.sku LIMIT 3)) AS ejemplos,
           e.name, e.active
    FROM products p LEFT JOIN brand_equiv e ON e.code = TRIM(p.marca)
    WHERE p.active = 1 AND TRIM(p.marca) GLOB '[0-9]*' AND TRIM(p.marca) NOT GLOB '*[^0-9]*'
    GROUP BY TRIM(p.marca) ORDER BY CAST(TRIM(p.marca) AS INTEGER)`).all<CodeRow>();
  return results;
}

marcasAdmin.get('/', async (c) => {
  const db = c.env.DB;
  const [rows, comp] = await Promise.all([
    codes(db),
    db.prepare("SELECT value FROM settings WHERE key = 'component_brands'").first<{ value: string }>(),
  ]);
  const ok = c.req.query('ok');
  return c.html(
    <Shell tab="marcas" msg={ok ?? undefined}>
      <style dangerouslySetInnerHTML={{ __html: `
        .eq td{vertical-align:top}.eq input[type=text]{min-width:160px}.eq .ex{font-size:12px;color:var(--gray);max-width:420px}
        .sw{display:inline-flex;align-items:center;gap:8px;font-weight:600;font-size:14px;margin:0;cursor:pointer;white-space:nowrap}
        .sw input{width:18px;height:18px}
        textarea{width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:8px;font:inherit}
      ` }} />
      <h1>Marcas de máquinas (equivalencias)</h1>
      <p class="muted">Zeus guarda algunas marcas solo con número y el catálogo muestra "Marca 03", "Marca 04"... Acá podés cargar el nombre de la marca
        de máquina que corresponde a cada número. Con la equivalencia <b>activa</b>, el catálogo muestra "Para máquinas [marca]", el aviso
        "Repuestos alternativos aptos para máquinas [marca]. No son originales [marca]." y, en los repuestos, la etiqueta "Alternativo" con
        "Apto para: máquinas [marca]". Si está vacía o desactivada, se sigue viendo "Marca XX". Es solo visual: no cambia nada en Zeus ni en maspedidos.</p>
      <form method="post" action="/konconfig/marcas/guardar" class="card">
        <table class="eq">
          <thead><tr><th>Zeus</th><th>Nombre visible de la marca</th><th>Activa</th><th>Productos</th><th>Ejemplos (para identificarla)</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr>
              <td><b>Marca {r.code}</b><input type="hidden" name="code" value={r.code} /></td>
              <td><input type="text" name={`name_${r.code}`} value={r.name ?? ''} placeholder="sin cargar" maxlength={40} aria-label={`Nombre para Marca ${r.code}`} /></td>
              <td><label class="sw"><input type="checkbox" name={`active_${r.code}`} value="1" checked={!!r.active && !!r.name} /> {r.active && r.name ? 'Sí' : 'No'}</label></td>
              <td>{r.n}<br /><span class="muted">{r.rep} repuestos</span></td>
              <td class="ex">{(r.grupos ?? '').split(',').filter(Boolean).map(prettyFamilia).join(', ')}<br />{r.ejemplos}</td>
            </tr>
          ))}</tbody>
        </table>
        <p class="muted">Una marca sin nombre no se puede activar. No uses logos, tipografías ni colores de esas marcas: solo el nombre.</p>
        <p><button class="btn" type="submit">Guardar equivalencias</button></p>
      </form>
      <form method="post" action="/konconfig/marcas/componentes" class="card">
        <h2>Marcas de componentes</h2>
        <p class="muted">Los repuestos cuya descripción menciona alguna de estas marcas no llevan la etiqueta "Alternativo" automática (separadas por coma).</p>
        <textarea name="componentes" rows={2}>{comp?.value ?? ''}</textarea>
        <p><button class="btn" type="submit">Guardar</button></p>
      </form>
      <div class="card">
        <h2>Listas para revisar</h2>
        <p class="muted">Excel con: repuestos que mencionan marcas de componentes, textos con "OEM", "original", "tipo original" o "réplica", y repuestos sin dato seguro de marca del repuesto (Konecta o RI).</p>
        <a class="btn" href="/konconfig/marcas/revisar.xlsx">Descargar Excel</a>
      </div>
    </Shell>
  );
});

marcasAdmin.post('/guardar', async (c) => {
  const b = await c.req.parseBody({ all: true });
  const list = ([] as unknown[]).concat(b.code ?? []).map(String).filter(isNumericMarca);
  const now = new Date().toISOString();
  const stmts = list.map((code) => {
    const name = String(b[`name_${code}`] ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    const active = name && b[`active_${code}`] === '1' ? 1 : 0;
    return c.env.DB.prepare(`INSERT INTO brand_equiv (code, name, active, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(code) DO UPDATE SET name = excluded.name, active = excluded.active, updated_at = excluded.updated_at`).bind(code, name, active, now);
  });
  if (stmts.length) await c.env.DB.batch(stmts);
  return c.redirect(`/konconfig/marcas?ok=${encodeURIComponent('Equivalencias guardadas.')}`);
});

marcasAdmin.post('/componentes', async (c) => {
  const b = await c.req.parseBody();
  const v = String(b.componentes ?? '').split(/[,\n]/).map((s) => s.trim()).filter(Boolean).slice(0, 60).join(', ');
  await c.env.DB.prepare("INSERT INTO settings (key, value) VALUES ('component_brands', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(v).run();
  return c.redirect(`/konconfig/marcas?ok=${encodeURIComponent('Marcas de componentes guardadas.')}`);
});

const OEM_RE = /\b(oem|originales?|tipo original|r[eé]plicas?)\b/i;

marcasAdmin.get('/revisar.xlsx', async (c) => {
  const db = c.env.DB;
  const [{ results }, brands] = await Promise.all([
    db.prepare('SELECT sku, description, grupo, familia, marca FROM products WHERE active = 1 ORDER BY sku')
      .all<{ sku: string; description: string; grupo: string; familia: string; marca: string }>(),
    loadBrands(db),
  ]);
  const zeusMarca = (m: string) => (isNumericMarca(m) ? `Marca ${m.trim()}` : m.replace(/^\d+\s*-\s*/, '').trim());
  const comp = results.filter((p) => isRepuestos(p.grupo) && componentOf(brands, p.description))
    .map((p) => [p.sku, p.description, componentOf(brands, p.description), prettyFamilia(p.familia ?? ''), zeusMarca(p.marca ?? '')]);
  const oem = results.filter((p) => OEM_RE.test(p.description))
    .map((p) => [p.sku, p.description, (OEM_RE.exec(p.description) ?? [''])[0], prettyGroup(p.grupo ?? ''), prettyFamilia(p.familia ?? ''), zeusMarca(p.marca ?? '')]);
  const sinMarca = results.filter((p) => isRepuestos(p.grupo))
    .map((p) => [p.sku, p.description, prettyFamilia(p.familia ?? ''), zeusMarca(p.marca ?? ''), '']);
  const data = buildXlsx([
    { name: 'Marcas de componentes', title: ['Repuestos que mencionan marcas de componentes', 'No llevan la etiqueta "Alternativo" automática. Revisar uno por uno.'],
      columns: [{ header: 'Código', width: 14 }, { header: 'Descripción', width: 64 }, { header: 'Marca mencionada', width: 16 }, { header: 'Familia', width: 22 }, { header: 'Marca en Zeus', width: 26 }], rows: comp },
    { name: 'Textos a revisar', title: ['Descripciones con "OEM", "original", "tipo original" o "réplica"', 'No se cambian sin aprobación.'],
      columns: [{ header: 'Código', width: 14 }, { header: 'Texto actual', width: 64 }, { header: 'Palabra', width: 12 }, { header: 'Grupo', width: 14 }, { header: 'Familia', width: 22 }, { header: 'Marca en Zeus', width: 18 }], rows: oem },
    { name: 'Sin marca del repuesto', title: ['Repuestos sin dato seguro de marca del repuesto (Konecta o RI)', 'La API de maspedidos no trae ese dato. Completar la última columna si se quiere mostrar.'],
      columns: [{ header: 'Código', width: 14 }, { header: 'Descripción', width: 64 }, { header: 'Familia', width: 22 }, { header: 'Marca en Zeus', width: 26 }, { header: 'Marca del repuesto (completar)', width: 22 }], rows: sinMarca },
  ]);
  return xlsxResponse(data, 'Konecta marcas para revisar.xlsx');
});
