// Marcas de máquinas ajenas: se muestran SOLO como referencia de compatibilidad.
// La marca ajena identifica la máquina, nunca el repuesto ("Apto para máquinas X", nunca "repuesto X").
// Todo es visual: los datos de Zeus/maspedidos no se modifican.

export const LEGAL_NOTICE = 'Konecta comercializa repuestos alternativos de marcas propias y de otros fabricantes. '
  + 'Las marcas de máquinas mencionadas pertenecen a sus titulares y se citan solo para indicar compatibilidad. '
  + 'Konecta no es distribuidor oficial de esas marcas ni tiene vínculo con ellas.';
export const TOPBAR_LINE = 'Repuestos alternativos marca Konecta y RI';
export const FICHA_NOTE = 'Repuesto alternativo. La marca y el modelo de la máquina se indican solo como referencia de compatibilidad.';
export const sectionNotice = (name: string) => `Repuestos alternativos aptos para máquinas ${name}. No son originales ${name}.`;

const REPUESTOS = '01- REPUESTOS';
export const isRepuestos = (grupo: string | null | undefined) => (grupo ?? '').trim() === REPUESTOS;
// Solo las marcas guardadas con número en Zeus llevan equivalencia ("Máquinas Chinas / Konecta", "Home", "O Mac"... no se tocan)
export const isNumericMarca = (m: string | null | undefined) => /^\d+$/.test((m ?? '').trim());

export type Brands = { names: Map<string, string>; components: string[]; componentRe: RegExp | null };

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function loadBrands(db: D1Database): Promise<Brands> {
  const [eq, comp] = await Promise.all([
    db.prepare("SELECT code, name FROM brand_equiv WHERE active = 1 AND TRIM(name) != ''").all<{ code: string; name: string }>()
      .catch(() => ({ results: [] as { code: string; name: string }[] })),
    db.prepare("SELECT value FROM settings WHERE key = 'component_brands'").first<{ value: string }>().catch(() => null),
  ]);
  const components = (comp?.value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return {
    names: new Map(eq.results.map((r) => [r.code.trim(), r.name.trim()])),
    components,
    componentRe: components.length ? new RegExp(`\\b(${components.map(escRe).join('|')})\\b`, 'i') : null,
  };
}

export const machineOf = (b: Brands, marca: string | null | undefined) => (isNumericMarca(marca) ? b.names.get((marca ?? '').trim()) ?? null : null);

export const componentOf = (b: Brands, description: string | null | undefined) => {
  const m = b.componentRe?.exec(description ?? '');
  return m ? b.components.find((c) => c.toLowerCase() === m[1].toLowerCase()) ?? m[1] : null;
};

// Lo que se muestra de un producto respecto de marcas
export function brandInfo(b: Brands, p: { grupo: string; marca: string; description?: string | null }) {
  const machine = machineOf(b, p.marca);
  const repuesto = isRepuestos(p.grupo);
  const component = repuesto ? componentOf(b, p.description) : null;
  return {
    machine,                                              // nombre de la marca de máquina (si hay equivalencia activa)
    apto: repuesto && machine ? machine : null,           // "Apto para: máquinas X"
    alternativo: !!(repuesto && machine && !component),   // etiqueta "Alternativo" (no en marcas de componentes)
  };
}

// Búsqueda: códigos de marca cuyo nombre visible coincide con lo buscado ("stihl" → "03")
export function codesForQuery(b: Brands, q: string) {
  const t = q.trim().toLowerCase();
  if (t.length < 3) return [] as { code: string; name: string }[];
  return [...b.names].filter(([, n]) => { const nl = n.toLowerCase(); return nl.includes(t) || t.split(/\s+/).includes(nl); })
    .map(([code, name]) => ({ code, name }));
}
