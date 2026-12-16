// Prueba manual: lee los 4 últimos reportes semanales de Drive con la cuenta automática (no guarda nada).
import { actualizarVentas } from "../src/ventas.js";
const guardado = [];
const env = { GOOGLE_SA_JSON: process.env.GOOGLE_SA_JSON, DB: {
  prepare: () => ({ bind() { return this; }, first: async () => ({ v: 100 }), run: async () => ({}) }),
  batch: async (s) => { guardado.push(s.length); } } };
const r = await actualizarVentas(env, true);
if (r.error) { console.log("::error::" + r.error); process.exit(1); }
console.log(`::notice::Ranking OK: ${r.desde} a ${r.hasta}, ${r.codigos} códigos, ${guardado[0]} documentos`);
