// Panel lateral con el detalle del producto. Se abre al tocar una tarjeta del catálogo.
(() => {
  const money = (n) => n.toLocaleString('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2 });
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const svg = (d) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

  let root, panel, body, backBtn, stack = [], lastFocus = null, req = 0;

  function build() {
    root = el('div', 'pd'); root.hidden = true;
    const shade = el('div', 'pd__shade'); shade.addEventListener('click', close);
    panel = el('aside', 'pd__panel'); panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-label', 'Detalle del producto'); panel.tabIndex = -1;
    const bar = el('div', 'pd__bar');
    backBtn = el('button', 'pd__icon'); backBtn.type = 'button'; backBtn.innerHTML = svg('<path d="M15 18l-6-6 6-6"/>'); backBtn.setAttribute('aria-label', 'Volver al producto anterior');
    backBtn.addEventListener('click', () => { stack.pop(); const prev = stack.pop(); if (prev) open(prev); });
    const x = el('button', 'pd__icon'); x.type = 'button'; x.innerHTML = svg('<path d="M6 6l12 12M18 6L6 18"/>'); x.setAttribute('aria-label', 'Cerrar'); x.addEventListener('click', close);
    bar.append(backBtn, el('span', 'pd__spacer'), x);
    body = el('div', 'pd__body');
    panel.append(bar, body); root.append(shade, panel); document.body.append(root);
    document.addEventListener('keydown', (e) => {
      if (root.hidden) return;
      if (e.key === 'Escape') close();
      if (e.key === 'Tab') { // el foco no sale del panel
        const f = panel.querySelectorAll('button:not([hidden]), a[href], [tabindex="0"]');
        if (!f.length) return; const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
  }

  function close() {
    if (!root || root.hidden) return;
    root.classList.remove('is-open'); document.documentElement.classList.remove('pd-lock');
    setTimeout(() => { root.hidden = true; body.replaceChildren(); }, 220);
    stack = []; if (lastFocus) lastFocus.focus();
  }

  function gallery(images, name) {
    const g = el('div', 'pd__gal');
    if (!images.length) { g.append(el('span', 'pd__nophoto', 'Sin foto')); return g; }
    let i = 0; const img = el('img'); img.alt = name; img.src = images[0]; g.append(img);
    if (images.length > 1) {
      const count = el('span', 'pd__count');
      const show = (k) => { i = (k + images.length) % images.length; img.src = images[i]; count.textContent = `${i + 1} / ${images.length}`; };
      const prev = el('button', 'pd__nav pd__nav--prev'); prev.type = 'button'; prev.innerHTML = svg('<path d="M15 18l-6-6 6-6"/>'); prev.setAttribute('aria-label', 'Foto anterior'); prev.onclick = () => show(i - 1);
      const next = el('button', 'pd__nav pd__nav--next'); next.type = 'button'; next.innerHTML = svg('<path d="M9 18l6-6-6-6"/>'); next.setAttribute('aria-label', 'Foto siguiente'); next.onclick = () => show(i + 1);
      g.append(prev, next, count); show(0);
    }
    return g;
  }

  const avail = (ok) => { const s = el('span', 'pd__avail' + (ok ? ' is-ok' : ''), ok ? 'Disponible' : 'Sin stock'); return s; };

  function render(d) {
    const frag = document.createDocumentFragment();
    frag.append(gallery(d.images, d.pieza));
    const head = el('div', 'pd__head');
    const meta = el('div', 'pd__meta'); meta.append(el('span', 'pd__sku', `Código ${d.sku}`));
    if (d.isNew) meta.append(el('span', 'pd__new', 'Nuevo'));
    meta.append(avail(d.available));
    head.append(meta, el('h2', 'pd__title', d.pieza));
    if (d.apto || d.part) {
      const a = el('div', 'pd__alt');
      if (d.alt) a.append(el('span', 'tag-alt', 'Alternativo'));
      if (d.part) a.append(el('span', null, `Marca: ${d.part}`));
      if (d.apto) a.append(el('span', null, `Apto para: máquinas ${d.apto}`));
      head.append(a);
    }
    if (d.guest) { const a = el('a', 'pd__login', 'Ingresá para ver precios'); a.href = '/ingresar'; head.append(a); }
    else head.append(el('div', 'pd__price', d.price ? money(d.price) : 'Consultar'));
    if (d.note) head.append(el('p', 'pd__note', d.note));
    frag.append(head);

    frag.append(el('h3', 'pd__h', 'Datos del producto'));
    const dl = el('dl', 'pd__data');
    d.datos.forEach(([k, v]) => {
      const row = el('div', k ? null : 'pd__free');
      if (k) row.append(el('dt', null, k));
      row.append(el('dd', null, v)); dl.append(row);
    });
    frag.append(dl);
    if (d.description) { frag.append(el('h3', 'pd__h', 'Descripción completa')); frag.append(el('p', 'pd__desc', d.description)); }

    if (d.related.length) { // sin relacionados no se muestra nada
      frag.append(el('h3', 'pd__h', 'Productos relacionados'));
      const grid = el('div', 'pd__rel');
      d.related.forEach((r) => {
        const c = el('button', 'pd__mini'); c.type = 'button'; c.setAttribute('aria-label', `Ver ${r.pieza}, código ${r.sku}`);
        const im = el('span', 'pd__mini-img'); if (r.img) { const i = el('img'); i.src = r.img; i.alt = ''; i.loading = 'lazy'; im.append(i); }
        const tx = el('span', 'pd__mini-tx');
        tx.append(el('span', 'pd__mini-sku', `Código ${r.sku}`), el('span', 'pd__mini-name', r.pieza));
        if (!d.guest) tx.append(el('span', 'pd__mini-price', r.price ? money(r.price) : 'Consultar'));
        c.append(im, tx); c.addEventListener('click', () => open(r.sku));
        grid.append(c);
      });
      frag.append(grid);
    }
    body.replaceChildren(frag); body.scrollTop = 0;
  }

  async function open(sku) {
    if (!root) build();
    stack.push(sku);
    backBtn.hidden = stack.length < 2;
    if (root.hidden) { root.hidden = false; requestAnimationFrame(() => root.classList.add('is-open')); document.documentElement.classList.add('pd-lock'); }
    body.replaceChildren(el('div', 'pd__loading', 'Cargando…'));
    panel.focus();
    const n = ++req;
    try {
      const r = await fetch(`/api/producto/${encodeURIComponent(sku)}`, { credentials: 'same-origin' });
      if (n !== req) return;
      if (!r.ok) throw new Error();
      render(await r.json());
    } catch { if (n === req) body.replaceChildren(el('div', 'pd__loading', 'No se pudo cargar el producto. Probá de nuevo.')); }
  }

  const fromEvent = (e) => { const c = e.target.closest('.card[data-sku]'); if (!c || e.target.closest('a')) return null; return c; };
  document.addEventListener('click', (e) => { const c = fromEvent(e); if (c) { lastFocus = c; open(c.dataset.sku); } });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const c = fromEvent(e); if (c && e.target === c) { e.preventDefault(); lastFocus = c; open(c.dataset.sku); }
  });
})();
