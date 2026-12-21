/** Catálogo para imprimir o guardar como PDF.
 * Las páginas se arman con medidas fijas (A4, 4 x 5 tarjetas), así se sabe de antemano qué va en cada hoja:
 *  - ninguna tarjeta queda cortada por un salto de página;
 *  - cada máquina (sección del índice) empieza en una hoja nueva;
 *  - el índice del principio lleva los números de página reales y es clickeable en el PDF;
 *  - cada hoja tiene la marca de agua de Konecta de fondo. */
import { Hono } from 'hono';
import { listFor, listName as listNameOf, pickPrice } from '../lib/prices';
import { groupKey, groupRaw, indexTree, prettyFamilia, prettyGroup, prettyMarca } from '../lib/catalog';
import type { Env, Role } from '../lib/types';
import { LEGAL_NOTICE, brandInfo, loadBrands } from '../lib/marcas';

export const catalogoPdf = new Hono<Env>();

const PER_PAGE = 20; // 4 columnas x 5 filas
const INDEX_LINES = 36;
const money = (n: number) => '$ ' + n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const today = () => new Date().toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', year: 'numeric' });
const cleanDesc = (s: string) => s.split('|').map((x) => x.trim()).filter(Boolean);

type Row = { sku: string; description: string; grupo: string; familia: string; marca: string; price_list_1: number; price_list_2: number; price_list_4: number | null; images: string };
type Section = { id: string; grupo: string; familia: string; items: Row[]; firstPage: number };

const CSS = `
@page{size:A4;margin:0}
*{box-sizing:border-box}
html,body{margin:0;background:#E5E5EA;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Arial,sans-serif;color:#1D1D1F;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.bar{position:sticky;top:0;z-index:10;display:flex;gap:16px;align-items:center;justify-content:center;flex-wrap:wrap;background:#1D1D1F;color:#fff;padding:12px 16px;font-size:14px}
.bar button{background:#D7262E;color:#fff;border:0;border-radius:999px;padding:10px 20px;font:inherit;font-weight:600;cursor:pointer}
.bar button:disabled{opacity:.5;cursor:wait}
.bar a{color:#fff}
.page{position:relative;width:210mm;height:296.8mm;margin:10mm auto;background:#fff;overflow:hidden;padding:9mm 10mm 0;break-after:page;page-break-after:always;box-shadow:0 4px 20px rgba(0,0,0,.12)}
.page:last-child{break-after:auto;page-break-after:auto}
.wm{position:absolute;inset:0;width:100%;height:100%;z-index:0;pointer-events:none}
.page>*:not(.wm):not(.pf){position:relative;z-index:1}
.pf{z-index:1}
.ph{display:flex;justify-content:space-between;align-items:center;height:12mm;border-bottom:.3mm solid #E5E5EA;margin-bottom:4mm}
.ph img{height:6.5mm}
.ph .path{font-size:8.5pt;color:#6E6E73;text-align:right}
.ph .path b{color:#1D1D1F;font-size:12pt}
.pf{position:absolute;left:10mm;right:10mm;bottom:6mm;display:flex;justify-content:space-between;font-size:7pt;color:#6E6E73;border-top:.3mm solid #E5E5EA;padding-top:2mm}
.grid{display:grid;grid-template-columns:repeat(4,1fr);grid-template-rows:repeat(5,49mm);gap:3mm}
.card{border:.3mm solid #E5E5EA;border-radius:2.5mm;background:rgba(255,255,255,.92);display:flex;flex-direction:column;overflow:hidden;break-inside:avoid}
.card .img{height:24mm;flex-shrink:0;background:#F5F5F7;display:flex;align-items:center;justify-content:center}
.card .img img{max-width:88%;max-height:21mm;object-fit:contain;mix-blend-mode:multiply}
.card .img span{font-size:7pt;color:#8E8E93}
.card .tx{padding:1.6mm 2.2mm 2.4mm;display:flex;flex-direction:column;gap:.6mm;flex:1;min-height:0}
.card .tx>*{flex-shrink:0}
.card .sku{font-size:6.8pt;color:#6E6E73;font-weight:600;letter-spacing:.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.card .nm{font-size:7.6pt;font-weight:700;line-height:1.2;height:2.4em;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.card .cp{font-size:6.4pt;color:#6E6E73;line-height:1.2;height:2.4em;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.card .pr{margin-top:auto;font-size:9pt;font-weight:800}
.card .tx.has-ap .cp{height:1.2em;-webkit-line-clamp:1}
.card .ap{font-size:6pt;line-height:1.2;color:#1D1D1F;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.card .ap b{font-weight:700;border:.25mm solid #C7C7CC;border-radius:2mm;padding:0 1mm;margin-right:.8mm}
.legal{font-size:8pt;color:#6E6E73;line-height:1.45;max-width:150mm;margin:10mm auto 0}
.idx .legal{margin:6mm 0 0;max-width:none}
.cover{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 20mm}
.cover img.logo{height:20mm;margin-bottom:12mm}
.cover h1{font-size:30pt;margin:0 0 4mm;letter-spacing:-.02em}
.cover p{margin:1.5mm 0;color:#6E6E73;font-size:12pt}
.cover .line{width:16mm;height:1.2mm;background:#D7262E;border-radius:1mm;margin:8mm 0}
.cover .meta{font-size:10pt;color:#1D1D1F}
.idx h2{font-size:18pt;margin:2mm 0 5mm}
.idx .g{font-size:11pt;font-weight:800;margin:4mm 0 1.5mm}
.idx a{display:flex;align-items:baseline;gap:2mm;color:#1D1D1F;text-decoration:none;font-size:9.5pt;padding:.9mm 0 .9mm 4mm}
.idx a .dots{flex:1;border-bottom:.3mm dotted #C7C7CC;transform:translateY(-1mm)}
.idx a .n{font-variant-numeric:tabular-nums;font-weight:600}
.idx a .c{color:#8E8E93;font-size:8pt}
.sec{font-size:15pt;font-weight:800;margin:0 0 3mm;letter-spacing:-.01em}
.sec small{font-size:9pt;color:#6E6E73;font-weight:500;margin-left:2mm}
@media print{html,body{background:#fff}.bar{display:none}.page{margin:0;box-shadow:none}}
`;

catalogoPdf.get('/', async (c) => {
  const role: Role = c.get('role');
  const db = c.env.DB;
  const grupoSel = c.req.query('grupo') || '';
  const familiaSel = c.req.query('familia') || '';

  const brands = await loadBrands(db);
  const settings = Object.fromEntries((await db.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>()).results.map((r) => [r.key, r.value]));
  const list = listFor(role, settings);
  const listName = listNameOf(role);
  // ?precios=no: el mismo catálogo sin ninguna lista de precios aplicada
  const withPrice = role !== 'guest' && c.req.query('precios') !== 'no';

  // Secciones en el orden del índice (Grupo › Máquina); dentro, por marca y código
  const tree = (await indexTree(db)).filter((g) => !grupoSel || g.key === grupoSel);
  const where = ['active = 1']; const binds: unknown[] = [];
  if (grupoSel) { const raws = groupRaw(grupoSel); where.push(`grupo IN (${raws.map(() => '?').join(',')})`); binds.push(...raws); }
  if (familiaSel) { where.push('familia = ?'); binds.push(familiaSel); }
  const { results } = await db.prepare(`SELECT sku, description, grupo, familia, marca, price_list_1, price_list_2, price_list_4, images FROM products WHERE ${where.join(' AND ')} ORDER BY marca, sku`)
    .bind(...binds).all<Row>();
  const bucket = new Map<string, Row[]>();
  for (const r of results) {
    const k = `${groupKey(r.grupo)}||${r.familia || 'Sin clasificar'}`;
    if (!bucket.has(k)) bucket.set(k, []);
    bucket.get(k)!.push(r);
  }
  const sections: Section[] = [];
  for (const g of tree) for (const f of g.familias) {
    if (familiaSel && f.key !== familiaSel) continue;
    const items = bucket.get(`${g.key}||${f.key}`);
    if (items?.length) sections.push({ id: `s${sections.length + 1}`, grupo: g.key, familia: f.key, items, firstPage: 0 });
  }

  // Numeración: tapa (1), índice, y cada sección arranca en hoja nueva
  const indexLines = sections.length + new Set(sections.map((s) => s.grupo)).size * 2;
  const indexPages = Math.max(1, Math.ceil((indexLines + 3) / INDEX_LINES));
  let pageNo = 1 + indexPages + 1;
  for (const s of sections) { s.firstPage = pageNo; pageNo += Math.ceil(s.items.length / PER_PAGE); }
  const totalPages = pageNo - 1;

  const scope = familiaSel ? `${prettyGroup(grupoSel)} › ${prettyFamilia(familiaSel)}` : grupoSel ? prettyGroup(grupoSel) : 'Catálogo completo';
  const footerLeft = `${withPrice ? `Lista ${listName} · Precios al ${today()}` : `Catálogo sin precios · Actualizado al ${today()}`} · www.konecta.com.ar`;
  const wm = '<img class="wm" src="/img/marca-agua.png" alt="">';
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const foot = (n: number) => `<div class="pf"><span>${esc(footerLeft)}</span><span>Página ${n} de ${totalPages}</span></div>`;

  const out: string[] = [];
  // Tapa
  out.push(`<section class="page cover">${wm}<img class="logo" src="/img/konecta-oscuro.png" alt="Konecta Repuestos">
    <h1>${withPrice ? `Lista de precios ${listName}` : 'Catálogo de productos'}</h1><p>${esc(scope)}</p><div class="line"></div>
    <p class="meta">${results.length.toLocaleString('es-AR')} productos · ${totalPages} páginas</p><p class="meta">Precios al ${today()}</p>
    <p style="margin-top:10mm;font-size:9pt">Más que repuestos, soluciones.</p><p class="legal">${esc(LEGAL_NOTICE)}</p>${foot(1)}</section>`);
  // Índice
  const idxEntries: string[] = [];
  let lastG = '';
  for (const s of sections) {
    if (s.grupo !== lastG) { idxEntries.push(`<div class="g">${esc(prettyGroup(s.grupo))}</div>`); lastG = s.grupo; }
    idxEntries.push(`<a href="#${s.id}"><span>${esc(prettyFamilia(s.familia))} <span class="c">(${s.items.length})</span></span><span class="dots"></span><span class="n">${s.firstPage}</span></a>`);
  }
  for (let p = 0; p < indexPages; p++) {
    const chunk: string[] = []; let lines = 0;
    while (idxEntries.length && lines < INDEX_LINES) {
      const isHead = idxEntries[0].startsWith('<div class="g"');
      // un título de grupo nunca queda solo al pie: necesita lugar para él y al menos una máquina
      if (isHead && lines + 3 > INDEX_LINES) break;
      const e = idxEntries.shift()!; lines += isHead ? 2 : 1; chunk.push(e);
    }
    out.push(`<section class="page idx">${wm}<div class="ph"><img src="/img/konecta-oscuro.png" alt="Konecta"><div class="path"><b>Índice</b></div></div>
      ${p === 0 ? '<h2>Índice</h2>' : ''}${chunk.join('')}${p === indexPages - 1 ? `<p class="legal">${esc(LEGAL_NOTICE)}</p>` : ''}${foot(2 + p)}</section>`);
  }
  // Secciones
  for (const s of sections) {
    const pages = Math.ceil(s.items.length / PER_PAGE);
    for (let p = 0; p < pages; p++) {
      const cards = s.items.slice(p * PER_PAGE, (p + 1) * PER_PAGE).map((r) => {
        const img = (JSON.parse(r.images || '[]') as string[])[0];
        const [pieza = r.sku, ...rest] = cleanDesc(r.description);
        const price = withPrice ? pickPrice(list, r) : null;
        const bi = brandInfo(brands, r);
        const ap = bi.apto ? `<span class="ap">${bi.alternativo ? '<b>Alternativo</b>' : ''}Apto p/ máquinas ${esc(bi.apto)}</span>` : '';
        return `<div class="card"><div class="img">${img ? `<img src="${esc(img)}" alt="" loading="eager" decoding="async">` : '<span>Sin foto</span>'}</div>
          <div class="tx${ap ? ' has-ap' : ''}"><span class="sku">${esc(r.sku)}</span><span class="nm">${esc(pieza)}</span>
          <span class="cp">${esc(rest.join(' · '))}</span>${ap}${price ? `<span class="pr">${money(price)}</span>` : ''}</div></div>`;
      }).join('');
      const n = s.firstPage + p;
      out.push(`<section class="page"${p === 0 ? ` id="${s.id}"` : ''}>${wm}
        <div class="ph"><img src="/img/konecta-oscuro.png" alt="Konecta"><div class="path">${esc(prettyGroup(s.grupo))} ›<br><b>${esc(prettyFamilia(s.familia))}</b>${p > 0 ? ' (continuación)' : ` · ${s.items.length} productos`}</div></div>
        <div class="grid">${cards}</div>${foot(n)}</section>`);
    }
  }

  const title = `Konecta ${withPrice ? `lista ${listName}` : 'catálogo'} ${scope} ${today().replace(/\//g, '-')}`;
  c.header('Cache-Control', 'private, no-store');
  return c.html(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)}</title><style>${CSS}</style></head><body>
<div class="bar"><span id="st">Preparando ${totalPages} páginas…</span><button id="go" type="button" disabled>Guardar como PDF</button><a href="/" id="back">Volver al catálogo</a></div>
${out.join('\n')}
<script src="/js/catalogo-pdf.js" defer></script></body></html>`);
});
