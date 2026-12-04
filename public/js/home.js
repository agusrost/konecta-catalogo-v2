// Barra de avisos rotativa, carrusel de flyers y visor ampliado.
(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- Avisos ----
  const notices = [...document.querySelectorAll('.notice__item')];
  if (notices.length > 1) {
    let n = 0;
    setInterval(() => {
      notices[n].classList.remove('on'); notices[n].setAttribute('aria-hidden', 'true');
      n = (n + 1) % notices.length;
      notices[n].classList.add('on'); notices[n].removeAttribute('aria-hidden');
    }, 5000);
  }

  // ---- Carrusel ----
  const stage = document.querySelector('.stage');
  if (!stage) return;
  const items = [...stage.querySelectorAll('.fly')];
  const dots = [...document.querySelectorAll('.dots button')];
  const count = items.length;
  let current = 0, timer = null;

  const layout = () => {
    items.forEach((el, i) => {
      let d = i - current;
      if (d > count / 2) d -= count;
      if (d < -count / 2) d += count;
      el.dataset.pos = Math.abs(d) <= 2 ? String(d) : 'hidden';
      el.tabIndex = Math.abs(d) <= 1 ? 0 : -1;
    });
    dots.forEach((b, i) => b.setAttribute('aria-current', i === current ? 'true' : 'false'));
  };
  const go = (i) => { current = (i + count) % count; layout(); };
  const play = () => { if (!reduced && count > 1) { stop(); timer = setInterval(() => go(current + 1), 4500); } };
  const stop = () => { clearInterval(timer); timer = null; };

  stage.querySelector('.stage__nav--prev')?.addEventListener('click', () => { go(current - 1); play(); });
  stage.querySelector('.stage__nav--next')?.addEventListener('click', () => { go(current + 1); play(); });
  dots.forEach((b, i) => b.addEventListener('click', () => { go(i); play(); }));
  stage.addEventListener('mouseenter', stop);
  stage.addEventListener('mouseleave', play);
  stage.addEventListener('focusin', stop);

  // Deslizar con el dedo en celulares
  let startX = null;
  stage.addEventListener('touchstart', (e) => { startX = e.touches[0].clientX; stop(); }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    if (startX === null) return;
    const dx = e.changedTouches[0].clientX - startX;
    if (Math.abs(dx) > 40) go(current + (dx < 0 ? 1 : -1));
    startX = null; play();
  });

  // ---- Visor ampliado ----
  const viewer = document.getElementById('viewer');
  const vImg = viewer.querySelector('img');
  const cta = viewer.querySelector('.viewer__cta');
  const closeBtn = viewer.querySelector('.viewer__close');
  let open = -1, lastFocus = null, pushed = false;

  const show = (i) => {
    open = (i + count) % count;
    const src = items[open].querySelector('img');
    vImg.src = src.src; vImg.alt = src.alt;
    // Botón "Ver en el catálogo" solo si el flyer tiene códigos cargados
    const codes = (items[open].dataset.codes || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (codes.length) {
      cta.href = '/buscar?codigos=' + encodeURIComponent(codes.join(','));
      cta.textContent = codes.length === 1 ? `Ver ${codes[0]} en el catálogo` : `Ver los ${codes.length} productos en el catálogo`;
      cta.hidden = false;
    } else cta.hidden = true;
  };
  const openViewer = (i) => {
    lastFocus = document.activeElement;
    show(i); stop();
    viewer.classList.add('open'); viewer.removeAttribute('aria-hidden');
    document.body.style.overflow = 'hidden';
    // El botón "atrás" del celular cierra el visor en vez de salir de la página
    history.pushState({ visor: true }, ''); pushed = true;
    closeBtn.focus();
  };
  const hide = () => {
    viewer.classList.remove('open'); viewer.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    open = -1; play();
    lastFocus?.focus();
  };
  const closeViewer = () => {
    if (pushed) { pushed = false; history.back(); } // popstate termina de cerrarlo
    else hide();
  };
  addEventListener('popstate', () => { if (open >= 0) { pushed = false; hide(); } });
  // Al ir al catálogo desde el visor, el historial no debe quedar con el visor "abierto"
  cta.addEventListener('click', (e) => {
    e.preventDefault();
    const href = cta.href;
    if (pushed) { pushed = false; history.replaceState(null, ''); }
    hide();
    location.href = href;
  });

  items.forEach((el, i) => el.addEventListener('click', () => { go(i); openViewer(i); }));
  closeBtn.addEventListener('click', closeViewer);
  viewer.querySelector('.viewer__prev')?.addEventListener('click', () => show(open - 1));
  viewer.querySelector('.viewer__next')?.addEventListener('click', () => show(open + 1));
  viewer.addEventListener('click', (e) => { if (e.target === viewer) closeViewer(); });
  document.addEventListener('keydown', (e) => {
    if (open < 0) return;
    if (e.key === 'Escape') closeViewer();
    else if (e.key === 'ArrowRight') show(open + 1);
    else if (e.key === 'ArrowLeft') show(open - 1);
    else if (e.key === 'Tab') { // el foco no sale del visor
      const f = [...viewer.querySelectorAll('button')].filter((b) => b.offsetParent);
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  layout(); play();
})();
