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
})();
