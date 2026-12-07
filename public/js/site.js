// Comportamiento común a todas las páginas del catálogo:
// 1) Botón "Volver" que regresa a la página anterior en el mismo punto de la pantalla.
// 2) Al volver atrás (con el botón o con el del navegador/celular) se recupera la posición exacta.
// 3) Títulos con clase .fit: se achican solos hasta entrar en una línea.
(() => {
  // ---------- Posición de la pantalla ----------
  const key = 'k-scroll:' + location.pathname + location.search;
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  let t = null;
  const save = () => { try { sessionStorage.setItem(key, String(Math.round(scrollY))); } catch { /* modo privado */ } };
  addEventListener('scroll', () => { clearTimeout(t); t = setTimeout(save, 120); }, { passive: true });
  addEventListener('pagehide', save);
  document.addEventListener('click', (e) => { if (e.target.closest('a[href]')) save(); }, true);

  const nav = performance.getEntriesByType?.('navigation')?.[0];
  const cameBack = nav?.type === 'back_forward';
  const restore = () => {
    let y = 0;
    try { y = Number(sessionStorage.getItem(key) || 0); } catch { /* nada */ }
    if (y > 0) scrollTo(0, y);
  };
  if (cameBack) {
    restore();
    // las imágenes pueden terminar de cargar después: se vuelve a ubicar
    addEventListener('load', restore, { once: true });
  }
  // Si el navegador devuelve la página desde su memoria, ya conserva la posición
  addEventListener('pageshow', (e) => { if (e.persisted) fitAll(); });

  // ---------- Botón Volver ----------
  const back = document.querySelector('[data-back]');
  if (back && location.pathname !== '/') {
    // Solo vuelve atrás si la página anterior es del catálogo; si llegó desde Google u otro sitio, va al inicio
    const sameSiteReferrer = !!document.referrer && new URL(document.referrer).origin === location.origin;
    if (sameSiteReferrer) {
      back.addEventListener('click', (e) => { e.preventDefault(); history.back(); });
    } else {
      back.textContent = '← Ir al inicio'; // llegó directo desde un link externo
    }
    back.hidden = false;
  }

  // ---------- Fotos que no existen en el servidor de imágenes ----------
  const noPhoto = (img) => { const s = document.createElement('span'); s.className = 'card__sku'; s.textContent = 'Sin foto'; img.replaceWith(s); };
  document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG' && e.target.closest('.card__img')) noPhoto(e.target); }, true);
  // las que ya fallaron antes de que cargara este script
  document.querySelectorAll('.card__img img').forEach((img) => { if (img.complete && !img.naturalWidth) noPhoto(img); });

  // ---------- Títulos que se ajustan al ancho ----------
  function fit(el) {
    el.style.fontSize = '';
    const max = parseFloat(getComputedStyle(el).fontSize);
    const min = Number(el.dataset.min || 16);
    const avail = el.clientWidth;
    if (!avail || el.scrollWidth <= avail) return;
    let size = Math.max(min, Math.floor(max * (avail / el.scrollWidth) * 10) / 10);
    el.style.fontSize = size + 'px';
    while (el.scrollWidth > el.clientWidth && size > min) { size -= 0.5; el.style.fontSize = size + 'px'; }
  }
  function fitAll() { document.querySelectorAll('.fit').forEach(fit); }
  fitAll();
  document.fonts?.ready.then(fitAll);
  let r = null;
  addEventListener('resize', () => { cancelAnimationFrame(r); r = requestAnimationFrame(fitAll); });

  // ---------- Sugerencias del buscador ----------
  // Muestra repuestos cuyo código empieza con lo escrito o cuya descripción contiene las palabras.
  document.querySelectorAll('form[data-suggest]').forEach((form) => {
    const input = form.querySelector('input[name="q"]');
    const list = form.querySelector('.sug');
    if (!input || !list) return;
    let items = [], sel = -1, timer = null, ctrl = null, lastQ = '';
    const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    const hide = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); sel = -1; };
    const go = (sku) => { location.href = '/buscar?q=' + encodeURIComponent(sku); };
    const paint = () => {
      list.querySelectorAll('[role="option"]').forEach((li, k) => li.setAttribute('aria-selected', k === sel ? 'true' : 'false'));
    };
    const render = (data, q) => {
      items = data.items;
      if (!items.length) { list.innerHTML = '<li class="sug__empty">Sin coincidencias. Probá con otra palabra o el código.</li>'; }
      else {
        list.innerHTML = items.map((it, k) => `<li role="option" id="sug-${k}" data-sku="${esc(it.sku)}" aria-selected="false">
          ${it.img ? `<img src="${esc(it.img)}" alt="" loading="lazy">` : '<span class="sug__noimg"></span>'}
          <span class="sug__tx"><b>${esc(it.sku)}</b> ${esc(it.pieza)}<small>${esc(it.comp)}</small></span></li>`).join('')
          + (data.total > items.length ? `<li class="sug__all" role="option" data-all="1">Ver los ${data.total} resultados para "${esc(q)}"</li>` : '');
      }
      list.hidden = false; input.setAttribute('aria-expanded', 'true'); sel = -1;
    };
    input.addEventListener('input', () => {
      const q = input.value.trim();
      clearTimeout(timer);
      if (q.length < 2) { hide(); return; }
      timer = setTimeout(async () => {
        if (q === lastQ && !list.hidden) return;
        lastQ = q; ctrl?.abort(); ctrl = new AbortController();
        try {
          const r = await fetch('/api/sugerencias?q=' + encodeURIComponent(q), { signal: ctrl.signal });
          if (r.ok && input.value.trim() === q) render(await r.json(), q);
        } catch { /* cancelada */ }
      }, 180);
    });
    input.addEventListener('keydown', (e) => {
      const opts = [...list.querySelectorAll('[role="option"]')];
      if (list.hidden || !opts.length) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % opts.length; paint(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + opts.length) % opts.length; paint(); }
      else if (e.key === 'Escape') hide();
      else if (e.key === 'Enter' && sel >= 0) {
        e.preventDefault();
        const o = opts[sel]; if (o.dataset.sku) go(o.dataset.sku); else form.submit();
      }
    });
    list.addEventListener('mousedown', (e) => {
      const o = e.target.closest('[role="option"]'); if (!o) return;
      e.preventDefault();
      if (o.dataset.sku) go(o.dataset.sku); else form.submit();
    });
    input.addEventListener('blur', () => setTimeout(hide, 120));
    input.addEventListener('focus', () => { if (items.length && input.value.trim().length >= 2) { list.hidden = false; input.setAttribute('aria-expanded', 'true'); } });
  });

  // ---------- Menú del celular: se cierra al tocar afuera, al elegir una opción o con Esc ----------
  const mnav = document.querySelector('.mnav');
  if (mnav) {
    document.addEventListener('click', (e) => { if (mnav.open && !mnav.contains(e.target)) mnav.open = false; });
    mnav.querySelectorAll('.mnav__panel a').forEach((a) => a.addEventListener('click', () => { mnav.open = false; }));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') mnav.open = false; });
  }

  // ---------- Barra de avisos: repite el texto hasta cubrir el ancho y ajusta la velocidad ----------
  const track = document.querySelector('.notice__track');
  if (track) {
    const groups = track.querySelectorAll('.notice__group');
    const base = [...groups[0].children].map((el) => el.cloneNode(true));
    const fill = () => {
      // Cada copia tiene que ser al menos tan ancha como la pantalla, así nunca queda un hueco
      groups.forEach((g) => { g.replaceChildren(...base.map((el) => el.cloneNode(true))); });
      let guard = 0;
      while (groups[0].scrollWidth < innerWidth + 50 && guard++ < 20) {
        groups.forEach((g) => base.forEach((el) => { const c = el.cloneNode(true); c.querySelector('a')?.setAttribute('tabindex', '-1'); c.setAttribute('aria-hidden', 'true'); g.appendChild(c); }));
      }
      groups[1].querySelectorAll('a').forEach((a) => a.setAttribute('tabindex', '-1'));
      track.style.setProperty('--dur', Math.max(12, groups[0].scrollWidth / 70) + 's');   // unos 70 px por segundo
    };
    fill();
    let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(fill, 200); });
  }

  // ---------- Alto real de la barra superior, para que lo fijo de abajo quede justo debajo ----------
  const topbar = document.querySelector('.topbar');
  if (topbar) {
    const setTop = () => document.documentElement.style.setProperty('--top', topbar.offsetHeight + 'px');
    setTop();
    new ResizeObserver(setTop).observe(topbar);
  }
  // Alto del buscador fijo del catálogo: los saltos del índice quedan justo debajo
  const bar = document.querySelector('.cat__bar');
  if (bar) {
    const setBar = () => document.documentElement.style.setProperty('--bar', bar.offsetHeight + 'px');
    setBar(); new ResizeObserver(setBar).observe(bar);
  }
})();
