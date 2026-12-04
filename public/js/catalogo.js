// Portada: ventana emergente de flyers + índice navegable del catálogo
(() => {
  // ---------- Ventana emergente de flyers (una vez por visita) ----------
  const promo = document.getElementById('promo');
  if (promo) {
    const slides = [...promo.querySelectorAll('.promo__slide')];
    const dots = [...promo.querySelectorAll('.promo__dots button')];
    const cta = promo.querySelector('.promo__cta');
    let i = 0, timer = null;
    const show = (n) => {
      i = (n + slides.length) % slides.length;
      slides.forEach((s, k) => { s.hidden = k !== i; });
      dots.forEach((d, k) => d.setAttribute('aria-current', k === i ? 'true' : 'false'));
      const codes = slides[i].dataset.codes;
      cta.hidden = !codes;
      if (codes) cta.href = '/buscar?codigos=' + encodeURIComponent(codes);
    };
    const auto = () => { clearInterval(timer); timer = setInterval(() => show(i + 1), 6000); };
    const close = () => {
      promo.hidden = true; clearInterval(timer);
      document.documentElement.style.overflow = '';
      try { sessionStorage.setItem('k_promo', '1'); } catch {}
    };
    let seen = false;
    try { seen = sessionStorage.getItem('k_promo') === '1'; } catch {}
    // No se abre si se entra a una sección puntual (#ancla) o ya se vio en esta visita
    if (!seen && !location.hash) {
      promo.hidden = false; document.documentElement.style.overflow = 'hidden';
      show(0); if (slides.length > 1) auto();
      promo.querySelector('.promo__close').focus();
    }
    promo.querySelector('.promo__close').addEventListener('click', close);
    promo.querySelector('.promo__skip').addEventListener('click', close);
    promo.addEventListener('click', (e) => { if (e.target === promo) close(); });
    promo.querySelector('.promo__prev')?.addEventListener('click', () => { show(i - 1); auto(); });
    promo.querySelector('.promo__next')?.addEventListener('click', () => { show(i + 1); auto(); });
    dots.forEach((d, k) => d.addEventListener('click', () => { show(k); auto(); }));
    cta.addEventListener('click', () => { try { sessionStorage.setItem('k_promo', '1'); } catch {} });
    document.addEventListener('keydown', (e) => {
      if (promo.hidden) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight') { show(i + 1); auto(); }
      if (e.key === 'ArrowLeft') { show(i - 1); auto(); }
    });
    // Deslizar con el dedo en el celular
    let x0 = null;
    promo.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    promo.addEventListener('touchend', (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 40) { show(i + (dx < 0 ? 1 : -1)); auto(); }
    });
  }

  // ---------- Índice ----------
  const drawer = document.querySelector('.cat__drawer');
  const mobile = window.matchMedia('(max-width: 900px)');
  const syncDrawer = () => { if (drawer) drawer.open = !mobile.matches; };
  syncDrawer(); mobile.addEventListener('change', syncDrawer);

  // Al tocar una sección: en el celular se cierra el índice para ver los productos
  document.querySelectorAll('.tree a[href^="#"]').forEach((a) => a.addEventListener('click', () => {
    if (mobile.matches && drawer) drawer.open = false;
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
