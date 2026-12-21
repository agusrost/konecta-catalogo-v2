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

// "03-STIHL" → { code: "03", zeus: "STIHL" } · "41" → { code: "41", zeus: "" } · "02- MAQUINAS CHINAS/ KONECTA" → code "02"
export const codeOf = (marca: string | null | undefined) => {
  const m = /^(\d+)\s*(?:-\s*(.*))?$/.exec((marca ?? '').trim());
  return m ? { code: m[1], zeus: (m[2] ?? '').trim() } : null;
};
const SMALL = new Set(['and', 'y', 'de', 'del']);
const nice = (t: string) => t.toLowerCase().split(/\s+/).filter(Boolean)
  .map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
// Nombre de la máquina a partir del texto de Zeus: "RI STIHL" → "Stihl" (el "RI" es la marca del repuesto)
export const machineFromZeus = (zeus: string) => nice(zeus.replace(/^RI\s+/i, ''));
export const partFromZeus = (zeus: string) => (/^RI\s+/i.test(zeus) ? 'RI' : '');

type Equiv = { code: string; name: string; active: number; part_brand: string };
export type Brands = {
  machine: Map<string, string>;        // código → nombre de máquina (solo equivalencias activas con nombre)
  part: Map<string, string>;           // código → marca del repuesto segura (Konecta / RI)
  components: string[]; componentRe: RegExp | null;
};

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function loadBrands(db: D1Database): Promise<Brands> {
  const [eq, marcas, comp] = await Promise.all([
    db.prepare('SELECT code, name, active, part_brand FROM brand_equiv').all<Equiv>().catch(() => ({ results: [] as Equiv[] })),
    db.prepare("SELECT DISTINCT marca FROM products WHERE active = 1 AND marca != ''").all<{ marca: string }>(),
    db.prepare("SELECT value FROM settings WHERE key = 'component_brands'").first<{ value: string }>().catch(() => null),
  ]);
  const zeusName = new Map<string, string>();
  for (const r of marcas.results) { const c = codeOf(r.marca); if (c && c.zeus) zeusName.set(c.code, c.zeus); }
  const machine = new Map<string, string>(), part = new Map<string, string>();
  for (const e of eq.results) {
    const zeus = zeusName.get(e.code) ?? '';
    const name = e.name.trim() || (zeus ? machineFromZeus(zeus) : '');
    if (e.active && name) machine.set(e.code, name);
    const pb = e.part_brand || (e.active ? partFromZeus(zeus) : '');
    if (pb) part.set(e.code, pb);
  }
  const components = (comp?.value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return { machine, part, components,
    componentRe: components.length ? new RegExp(`\\b(${components.map(escRe).join('|')})\\b`, 'i') : null };
}

export const machineOf = (b: Brands, marca: string | null | undefined) => { const c = codeOf(marca); return c ? b.machine.get(c.code) ?? null : null; };
export const partOfMarca = (b: Brands, marca: string | null | undefined) => { const c = codeOf(marca); return c ? b.part.get(c.code) ?? null : null; };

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
    partBrand: repuesto && !component ? partOfMarca(b, p.marca) : null,  // "Marca: Konecta / RI" solo con dato seguro
  };
}

// Búsqueda: códigos de marca cuyo nombre visible coincide con lo buscado ("stihl" → "03")
export function codesForQuery(b: Brands, q: string) {
  const t = q.trim().toLowerCase();
  if (t.length < 3) return [] as { code: string; name: string }[];
  return [...b.machine].filter(([, n]) => { const nl = n.toLowerCase(); return nl.includes(t) || t.split(/\s+/).includes(nl); })
    .map(([code, name]) => ({ code, name }));
}
