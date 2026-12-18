import { nowIso, type Bindings } from './types';

// Formato de la API (un producto por "<br>", campos separados por " - "):
// SKU - Descripción - Grupo - Familia - Marca - L1 ... L10 - campos numéricos (2 o 3, cambia) - fotos(coma)
// La descripción puede contener " - ". No se cuenta desde la derecha (maspedidos ya agregó un campo
// una vez y corrió todo): se busca el bloque de las 10 listas de precios, que siempre vienen con 2 decimales.
export type ApiProduct = {
  sku: string; description: string; pieza: string; compatibilidad: string; medida: string;
  grupo: string; familia: string; marca: string;
  price_list_1: number; price_list_2: number; price_list_4: number;
  stock: number; field_b: number; images: string[];
};

export const normSku = (s: string) => s.toLowerCase().replace(/[\s\-_.\/]/g, '');

const encodeImg = (u: string) => {
  const i = u.lastIndexOf('/');
  return i < 0 ? u : u.slice(0, i + 1) + encodeURIComponent(decodeURIComponent(u.slice(i + 1)));
};

const PRICE = /^-?\d+\.\d{2}$/;
const INT = /^-?\d+$/;

export function parseApi(raw: string): { products: ApiProduct[]; rejected: string[] } {
  const products: ApiProduct[] = [];
  const rejected: string[] = [];
  for (const rec of raw.split('<br>')) {
    if (!rec.trim()) continue;
    const p = rec.split(' - ').map((x) => x.trim());
    const url = p[p.length - 1];
    // Bloque de precios: 10 campos seguidos con 2 decimales, seguido solo de números enteros hasta la foto
    let k = -1;
    for (let i = p.length - 11; i >= 4; i--) {
      if (p.slice(i, i + 10).every((x) => PRICE.test(x)) && p.slice(i + 10, p.length - 1).every((x) => INT.test(x))) { k = i; break; }
    }
    const tail = k >= 0 ? p.slice(k + 10, p.length - 1) : [];
    if (k < 0 || tail.length < 1 || !(url.startsWith('http') || url === '')) { rejected.push(rec.slice(0, 120)); continue; }
    const prices = p.slice(k, k + 10).map(Number);
    const stock = Number(tail[0]);
    const fieldB = Number(tail[1] ?? 0);
    const grupo = p[k - 3], familia = p[k - 2], marca = p[k - 1];
    const sku = p[0];
    // "Mercado Libre Lomas" es un dato interno que Zeus agrega al final de algunas descripciones: no se muestra
    const description = p.slice(1, k - 3).join(' - ').replace(/\s*-\s*Mercado Libre Lomas\s*$/i, '').trim();
    const [pieza = '', compatibilidad = '', medida = ''] = description.split('|').map((s) => s.trim());
    let images: string[] = [];
    if (url.startsWith('http')) {
      const base = url.slice(0, url.lastIndexOf('/') + 1);
      images = url.split(',').map((f, i) => (i === 0 ? f : base + f.trim())).map(encodeImg);
    }
    products.push({
      sku, description, pieza, compatibilidad, medida, grupo, familia, marca,
      price_list_1: prices[0], price_list_2: prices[1], price_list_4: prices[3], stock, field_b: fieldB, images,
    });
  }
  return { products, rejected };
}

type Existing = {
  sku: string; description: string; grupo: string; familia: string; marca: string;
  price_list_1: number; price_list_2: number; price_list_4: number | null; stock: number; images: string; active: number;
};

const chunk = <T,>(arr: T[], n: number) =>
  Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

export async function runSync(env: Bindings, trigger: 'cron' | 'manual', force = false) {
  const db = env.DB;
  const started = nowIso();
  const run = await db.prepare(
    "INSERT INTO sync_runs (started_at, status, trigger) VALUES (?, 'running', ?) RETURNING id"
  ).bind(started, trigger).first<{ id: number }>();
  const syncId = run!.id;

  try {
    const res = await fetch(env.PRODUCTS_API_URL, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`La API respondió ${res.status}`);
    const { products, rejected } = parseApi(await res.text());
    // Protección: si la API devuelve vacío o casi vacío, no se dan de baja productos
    if (products.length < 100) throw new Error(`La API devolvió solo ${products.length} productos; sincronización cancelada`);

    const { results: existingRows } = await db.prepare(
      'SELECT sku, description, grupo, familia, marca, price_list_1, price_list_2, price_list_4, stock, images, active FROM products'
    ).all<Existing>();
    const existing = new Map(existingRows.map((r) => [r.sku, r]));
    const isFirstLoad = existing.size === 0;
    const now = nowIso();

    // Freno de seguridad: si la API cambia de formato, cambian de golpe los precios o las categorías de
    // muchísimos productos. En ese caso no se aplica nada (salvo que se fuerce desde el panel o quede
    // pedido por una corrección), para que nunca se muestren precios equivocados.
    const forcedSetting = await db.prepare("SELECT value FROM settings WHERE key = 'sync_force_next'").first<{ value: string }>();
    const forced = force || forcedSetting?.value === '1';
    let massive = false;
    if (!isFirstLoad) {
      let priceMoves = 0, catMoves = 0, compared = 0;
      for (const p of products) {
        const old = existing.get(p.sku); if (!old || old.active === 0) continue;
        compared++;
        if (old.price_list_1 !== p.price_list_1 || old.price_list_2 !== p.price_list_2) priceMoves++;
        if (old.grupo !== p.grupo || old.familia !== p.familia) catMoves++;
      }
      const ratio = compared ? Math.max(priceMoves, catMoves) / compared : 0;
      massive = ratio > 0.25;
      if (massive && !forced) {
        throw new Error(`Cambio masivo sospechoso: cambiarían ${priceMoves} precios y ${catMoves} categorías de ${compared} productos. `
          + 'No se aplicó nada. Si es un aumento general real, usá "Aplicar igual" en Ajustes.');
      }
    }

    const upserts: Record<string, unknown>[] = [];
    const events: { sku: string; kind: string; detail: string; old_p1?: number; new_p1?: number; old_p2?: number; new_p2?: number; old_p4?: number; new_p4?: number }[] = [];
    const seen = new Set<string>();

    for (const p of products) {
      seen.add(p.sku);
      const imgs = JSON.stringify(p.images);
      const old = existing.get(p.sku);
      const row = { ...p, sku_norm: normSku(p.sku), images: imgs };
      if (!old) {
        upserts.push(row);
        if (!isFirstLoad) events.push({ sku: p.sku, kind: 'nuevo', detail: '' });
        continue;
      }
      const changed: string[] = [];
      if (old.description !== p.description) changed.push('descripción');
      if (old.grupo !== p.grupo || old.familia !== p.familia || old.marca !== p.marca) changed.push('categoría');
      // La lista 4 se empezó a guardar después: el primer dato se completa sin registrar un cambio
      const p4Fill = old.price_list_4 == null;
      if (old.price_list_1 !== p.price_list_1 || old.price_list_2 !== p.price_list_2 || (!p4Fill && old.price_list_4 !== p.price_list_4)) changed.push('precio');
      if (old.images !== imgs) changed.push('fotos');
      const restock = (old.stock ?? 0) <= 0 && p.stock > 0;
      const reactivated = old.active === 0;
      if (changed.length || restock || reactivated || p4Fill || old.stock !== p.stock) upserts.push(row);
      if (massive) continue;   // corrección masiva: se actualizan los datos sin cargar miles de "cambios"
      if (reactivated) events.push({ sku: p.sku, kind: 'reposicion', detail: 'volvió a aparecer en la API' });
      else if (restock) events.push({ sku: p.sku, kind: 'reposicion', detail: 'volvió a tener stock' });
      if (changed.length) {
        const priceChanged = changed.includes('precio');
        events.push({ sku: p.sku, kind: 'actualizacion', detail: changed.join(', '),
          ...(priceChanged ? { old_p1: old.price_list_1, new_p1: p.price_list_1, old_p2: old.price_list_2, new_p2: p.price_list_2,
              ...(p4Fill ? {} : { old_p4: old.price_list_4 ?? undefined, new_p4: p.price_list_4 }) } : {}) });
      }
    }

    const bajas = existingRows.filter((r) => r.active === 1 && !seen.has(r.sku)).map((r) => r.sku);
    for (const sku of bajas) events.push({ sku, kind: 'baja', detail: '' });

    // Escritura en bloques con json_each: pocas consultas aunque sean miles de filas
    const stmts: D1PreparedStatement[] = [];
    for (const part of chunk(upserts, 150)) {
      stmts.push(db.prepare(`
        INSERT INTO products (sku, sku_norm, description, pieza, compatibilidad, medida, grupo, familia, marca,
          price_list_1, price_list_2, price_list_4, stock, field_b, images, active, first_seen_at, updated_at, is_baseline)
        SELECT j->>'sku', j->>'sku_norm', j->>'description', j->>'pieza', j->>'compatibilidad', j->>'medida',
          j->>'grupo', j->>'familia', j->>'marca', j->>'price_list_1', j->>'price_list_2', j->>'price_list_4', j->>'stock', j->>'field_b',
          j->>'images', 1, ?1, ?1, ?2
        FROM (SELECT value AS j FROM json_each(?3)) WHERE true
        ON CONFLICT(sku) DO UPDATE SET
          sku_norm = excluded.sku_norm, description = excluded.description, pieza = excluded.pieza,
          compatibilidad = excluded.compatibilidad, medida = excluded.medida, grupo = excluded.grupo,
          familia = excluded.familia, marca = excluded.marca, price_list_1 = excluded.price_list_1,
          price_list_2 = excluded.price_list_2, price_list_4 = excluded.price_list_4, stock = excluded.stock, field_b = excluded.field_b,
          images = excluded.images, active = 1, updated_at = excluded.updated_at`
      ).bind(now, isFirstLoad ? 1 : 0, JSON.stringify(part)));
    }
    for (const part of chunk(bajas, 300)) {
      stmts.push(db.prepare(
        'UPDATE products SET active = 0, updated_at = ?1 WHERE sku IN (SELECT value FROM json_each(?2))'
      ).bind(now, JSON.stringify(part)));
    }
    for (const part of chunk(events, 300)) {
      stmts.push(db.prepare(`
        INSERT INTO product_events (sku, kind, detail, created_at, sync_id, old_p1, new_p1, old_p2, new_p2, old_p4, new_p4)
        SELECT j->>'sku', j->>'kind', j->>'detail', ?1, ?2, j->>'old_p1', j->>'new_p1', j->>'old_p2', j->>'new_p2', j->>'old_p4', j->>'new_p4'
        FROM (SELECT value AS j FROM json_each(?3))`
      ).bind(now, syncId, JSON.stringify(part)));
    }
    const count = (k: string) => events.filter((e) => e.kind === k).length;
    stmts.push(db.prepare(`
      UPDATE sync_runs SET finished_at = ?, status = 'ok', total = ?, nuevos = ?, reposiciones = ?,
        actualizaciones = ?, bajas = ?, error = ? WHERE id = ?`
    ).bind(nowIso(), products.length, count('nuevo'), count('reposicion'), count('actualizacion'),
      count('baja'), [rejected.length ? `${rejected.length} registros ilegibles` : '', massive ? 'Corrección masiva aplicada (sin registrar cambios uno por uno)' : ''].filter(Boolean).join(' · ') || null, syncId));
    if (forcedSetting?.value === '1') stmts.push(db.prepare("UPDATE settings SET value = '0' WHERE key = 'sync_force_next'"));
    await db.batch(stmts);

    return { ok: true, total: products.length, firstLoad: isFirstLoad, nuevos: count('nuevo'),
      reposiciones: count('reposicion'), actualizaciones: count('actualizacion'), bajas: count('baja'),
      rechazados: rejected.length };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await db.prepare("UPDATE sync_runs SET finished_at = ?, status = 'error', error = ? WHERE id = ?")
      .bind(nowIso(), msg, syncId).run();
    return { ok: false, error: msg };
  }
}
