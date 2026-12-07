// Botón "ojo" para ver u ocultar la contraseña en todos los formularios
(() => {
  const eye = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const eyeOff = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.9 10.9 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a10.6 10.6 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  const st = document.createElement('style');
  st.textContent = '.pwd{position:relative;display:block}.pwd>input{width:100%;box-sizing:border-box;padding-right:48px!important}'
    + '.pwd__eye{position:absolute;right:6px;top:50%;transform:translateY(-50%);width:38px;height:38px;border:0;background:transparent;'
    + 'color:#6E6E73;display:flex;align-items:center;justify-content:center;cursor:pointer;border-radius:10px;padding:0}'
    + '.pwd__eye:hover{background:rgba(0,0,0,.05);color:#1D1D1F}.pwd__eye:focus-visible{outline:2px solid #D7262E;outline-offset:1px}';
  document.head.appendChild(st);
  document.querySelectorAll('input[type="password"]').forEach((input) => {
    const wrap = document.createElement('span');
    wrap.className = 'pwd';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pwd__eye';
    btn.innerHTML = eye;
    btn.setAttribute('aria-label', 'Mostrar contraseña');
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.innerHTML = show ? eyeOff : eye;
      btn.setAttribute('aria-label', show ? 'Ocultar contraseña' : 'Mostrar contraseña');
      btn.setAttribute('aria-pressed', String(show));
      input.focus();
    });
    // Al enviar el formulario vuelve a ocultarse (para que el navegador no la guarde como texto)
    input.form?.addEventListener('submit', () => { input.type = 'password'; });
    wrap.appendChild(btn);
  });
})();
