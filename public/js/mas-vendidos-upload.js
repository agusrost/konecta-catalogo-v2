// Panel › Más vendidos: lee en el navegador los reportes de ventas (xls/xlsx/csv), suma unidades por código
// y arma el ranking. Detecta solo las columnas de código y cantidad; si no puede, deja elegirlas.
(() => {
  const form = document.querySelector('[data-best-form]');
  if (!form) return;
  const input = form.querySelector('input[type="file"]');
  const colsBox = form.querySelector('[data-best-cols]');
  const selCode = form.querySelector('#colCode');
  const selQty = form.querySelector('#colQty');
  const status = form.querySelector('[data-best-status]');
  const preview = form.querySelector('[data-best-preview]');
  const save = form.querySelector('[data-best-save]');
  const hidden = form.querySelector('input[name="datos"]');
  const periodo = form.querySelector('#periodo');
  let sheets = []; // [{ name, rows, headerRow }]
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const num = (v) => {
    if (typeof v === 'number') return v;
    let s = String(v ?? '').trim().replace(/\s/g, '');
    if (!s) return NaN;
    if (/^-?[\d.]+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); // 1.234,5
    else s = s.replace(/,/g, '');
    return Number(s);
  };
  const isCode = (h) => /^(cod|codigo|cod\.?\s*art|articulo|sku|cod\s*producto|codigo\s*articulo)/.test(h) || h === 'item';
  const isQty = (h) => /(cant|unid|u\.?\s*vend|vendid)/.test(h) && !/(precio|importe|\$|total \$)/.test(h);

  // Busca en las primeras filas la fila de títulos
  function findHeader(rows) {
    for (let r = 0; r < Math.min(rows.length, 25); r++) {
      const hs = (rows[r] || []).map(norm);
      const c = hs.findIndex(isCode), q = hs.findIndex(isQty);
      if (c >= 0 && q >= 0) return { row: r, code: c, qty: q };
    }
    return null;
  }

  function fillSelects(headers, code, qty) {
    const opts = headers.map((h, i) => `<option value="${i}">${esc(h || `Columna ${i + 1}`)}</option>`).join('');
    selCode.innerHTML = opts; selQty.innerHTML = opts;
    if (code >= 0) selCode.value = String(code);
    if (qty >= 0) selQty.value = String(qty);
    colsBox.style.display = '';
  }

  function compute() {
    const c = Number(selCode.value), q = Number(selQty.value);
    const sum = new Map();
    let filas = 0;
    for (const sh of sheets) {
      for (let r = sh.headerRow + 1; r < sh.rows.length; r++) {
        const row = sh.rows[r] || [];
        const code = String(row[c] ?? '').trim();
        const qty = num(row[q]);
        if (!code || !Number.isFinite(qty) || qty <= 0) continue;
        if (/^total/i.test(code)) continue;
        sum.set(code, (sum.get(code) || 0) + qty); filas++;
      }
    }
    const list = [...sum.entries()].map(([code, qty]) => ({ code, qty })).sort((a, b) => b.qty - a.qty);
    hidden.value = JSON.stringify(list.slice(0, 400));
    save.disabled = !list.length;
    status.textContent = list.length
      ? `${sheets.length} archivo(s) leído(s), ${filas} renglones de venta, ${list.length} códigos distintos. Se publican los 20 primeros que estén en el catálogo.`
      : 'No se encontraron unidades vendidas con esas columnas. Probá eligiendo otras.';
    preview.innerHTML = list.length ? `<table><thead><tr><th>#</th><th>Código</th><th>Unidades</th></tr></thead><tbody>${
      list.slice(0, 25).map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.code)}</td><td>${x.qty.toLocaleString('es-AR')}</td></tr>`).join('')}</tbody></table>` : '';
  }

  input.addEventListener('change', async () => {
    const files = [...input.files];
    if (!files.length) return;
    if (!window.XLSX) { status.textContent = 'Todavía se está cargando el lector de Excel. Esperá un segundo y volvé a elegir los archivos.'; return; }
    status.textContent = 'Leyendo archivos…'; save.disabled = true; sheets = [];
    let detected = null, headers = [];
    for (const f of files) {
      try {
        const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
        const h = findHeader(rows);
        if (h && !detected) { detected = h; headers = rows[h.row].map(String); }
        sheets.push({ name: f.name, rows, headerRow: h ? h.row : 0 });
        if (!headers.length) headers = (rows[0] || []).map(String);
      } catch (e) {
        status.textContent = `No se pudo leer ${f.name}.`; return;
      }
    }
    fillSelects(headers, detected ? detected.code : -1, detected ? detected.qty : -1);
    // Mes sugerido a partir de las fechas en los nombres ("reporte de ventas semanal 2026-11-30.xls")
    const fechas = files.map((f) => (f.name.match(/(\d{4})-(\d{2})-\d{2}/) || [])).filter((m) => m.length);
    if (fechas.length && !periodo.value) {
      const cnt = {};
      fechas.forEach((m) => { const k = m[1] + '-' + m[2]; cnt[k] = (cnt[k] || 0) + 1; });
      const k = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
      periodo.value = `${MESES[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}`;
    }
    compute();
  });
  selCode.addEventListener('change', compute);
  selQty.addEventListener('change', compute);
})();
