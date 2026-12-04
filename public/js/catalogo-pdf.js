// Espera a que carguen todas las fotos y abre la ventana de impresión ("Guardar como PDF").
(() => {
  const st = document.getElementById('st');
  const go = document.getElementById('go');
  const back = document.getElementById('back');
  const pages = document.querySelectorAll('.page').length;
  const imgs = [...document.querySelectorAll('.card img')];
  let done = 0, printed = false;
  const auto = new URLSearchParams(location.search).get('auto') !== '0';

  if (document.referrer && new URL(document.referrer).origin === location.origin) {
    back.addEventListener('click', (e) => { e.preventDefault(); history.back(); });
  }
  const ready = () => {
    st.textContent = `Listo: ${pages} páginas. En la ventana que se abre elegí "Guardar como PDF".`;
    go.disabled = false;
    if (auto && !printed) { printed = true; setTimeout(() => print(), 400); }
  };
  const tick = () => {
    done++;
    if (done < imgs.length) st.textContent = `Preparando ${pages} páginas · cargando fotos ${done} de ${imgs.length}…`;
    else ready();
  };
  go.addEventListener('click', () => print());
  if (!imgs.length) return ready();
  const noPhoto = (img) => { const s = document.createElement('span'); s.textContent = 'Sin foto'; img.replaceWith(s); };
  imgs.forEach((img) => {
    if (img.complete) { if (!img.naturalWidth) noPhoto(img); tick(); }
    else {
      img.addEventListener('load', tick, { once: true });
      img.addEventListener('error', () => { noPhoto(img); tick(); }, { once: true });
    }
  });
})();
