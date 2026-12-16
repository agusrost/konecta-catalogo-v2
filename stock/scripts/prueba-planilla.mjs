// Prueba manual de la copia a la planilla (lo corre el workflow "Probar planilla Stock").
// Uso: node stock/scripts/prueba-planilla.mjs <planillaId> <codigo> <P-L-C-E> <peso>
import { googleToken, leerHoja, gfetch, armarCambios, parseSA } from "../src/planilla.js";
const [id, c, loc, peso] = process.argv.slice(2);
const sa = parseSA(process.env.GOOGLE_SA_JSON);
if (!sa) { console.log("::error::Falta GOOGLE_SA_JSON"); process.exit(1); }
try {
  const token = await googleToken(sa);
  const rows = await leerHoja(token, id);
  console.log("Filas leídas:", rows.length);
  const { reqs, changed, appended } = armarCambios(rows, [{ c, locs: [loc.split("-")], peso, por: "Prueba automática", en: Date.now() }]);
  console.log("Cambios:", changed, "nuevas:", appended, "requests:", reqs.length);
  if (reqs.length) await gfetch(token, `https://sheets.googleapis.com/v4/spreadsheets/${id}:batchUpdate`, { requests: reqs });
  console.log("::notice::Planilla escrita OK");
} catch (e) { console.log("::error::" + String(e.message).replace("{SA}", sa.client_email)); process.exit(1); }
