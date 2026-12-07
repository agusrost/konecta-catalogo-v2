// Portada: ventana emergente de flyers + índice navegable del catálogo
(() => {
  // ---------- Ventana emergente con el carrusel de flyers (una vez por visita) ----------
  // El carrusel y el visor ampliado los maneja home.js; acá solo se abre, se cierra
  // y se actualiza el botón "Ver en el catálogo" según el flyer del centro.
  const promo = document.getElementById('promo');
  if (promo) {
    const cta = promo.querySelector('.promo__cta');
    const viewerOpen = () => document.getElementById('viewer')?.classList.contains('open');
    const syncCta = () => {
      const center = promo.querySelector('.fly[data-pos="0"]');
      const codes = (center?.dataset.codes || '').split(',').map((x) => x.trim()).filter(Boolean);
      cta.hidden = !codes.length;
      if (codes.length) {
        cta.href = '/buscar?codigos=' + encodeURIComponent(codes.join(','));
        cta.textContent = codes.length === 1 ? `Ver ${codes[0]} en el catálogo` : `Ver los ${codes.length} productos`;
      }
    };
    new MutationObserver(syncCta).observe(promo, { subtree: true, attributes: true, attributeFilter: ['data-pos'] });
    const close = () => {
      promo.hidden = true;
      document.documentElement.style.overflow = '';
      try { sessionStorage.setItem('k_promo', '1'); } catch {}
    };
    let seen = false;
    try { seen = sessionStorage.getItem('k_promo') === '1'; } catch {}
    // No se abre si se entra a una sección puntual (#ancla) o ya se vio en esta visita
    if (!seen && !location.hash) {
      promo.hidden = false; document.documentElement.style.overflow = 'hidden';
      syncCta();
    }
    promo.querySelector('.promo__close').addEventListener('click', close);
    promo.querySelector('.promo__skip').addEventListener('click', close);
    promo.addEventListener('click', (e) => { if (e.target === promo || e.target.classList.contains('showcase') || e.target.classList.contains('wrap')) close(); });
    cta.addEventListener('click', () => { try { sessionStorage.setItem('k_promo', '1'); } catch {} });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !promo.hidden && !viewerOpen()) close(); });
  }

  // ---------- Índice ----------
  const drawer = document.querySelector('.cat__drawer');
  const mobile = window.matchMedia('(max-width: 900px)');
  const syncDrawer = () => { if (drawer) drawer.open = !mobile.matches; };
  syncDrawer(); mobile.addEventListener('change', syncDrawer);

  // Al tocar una sección: en el celular se cierra el índice para ver los productos
  // (primero se cierra y después se baja, porque al cerrarse cambia el alto de la página)
  document.querySelectorAll('.tree a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
    if (!(mobile.matches && drawer)) return;
    const id = a.getAttribute('href').slice(1);
    const target = document.getElementById(id);
    if (!target) return;
    e.preventDefault();
    drawer.open = false;
    history.pushState(null, '', '#' + id);
    requestAnimationFrame(() => requestAnimationFrame(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' })));
  }));

  // Resalta en el índice la sección que se está mirando y la deja visible
  const links = new Map([...document.querySelectorAll('.tree [data-anchor]')].map((el) => [el.dataset.anchor, el]));
  let current = null;
  const mark = (id) => {
    if (id === current) return; current = id;
    document.querySelectorAll('.tree .on').forEach((el) => el.classList.remove('on'));
    const el = links.get(id); if (!el) return;
    const target = el.tagName === 'DETAILS' ? el.querySelector('summary') : el;
    target.classList.add('on');
  };
  const io = new IntersectionObserver((entries) => {
    const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
    if (vis[0]) mark(vis[0].target.dataset.sec);
  }, { rootMargin: '-150px 0px -60% 0px' });
  document.querySelectorAll('.sec__f[data-sec], .sec__m[data-sec]').forEach((el) => io.observe(el));

  // Al llegar con #ancla (por ejemplo desde otra página), abre esa rama del índice
  const openFor = (hash) => {
    const el = links.get(hash.slice(1)); if (!el) return;
    let p = el.parentElement;
    while (p) { if (p.tagName === 'DETAILS') p.open = true; p = p.parentElement; }
  };
  if (location.hash) openFor(location.hash);
  window.addEventListener('hashchange', () => openFor(location.hash));
})();
