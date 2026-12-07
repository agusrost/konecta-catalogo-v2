// Panel › Nuestro equipo: recorta la foto cuadrada desde el centro y la achica a 640 px antes de subirla
(() => {
  const input = document.querySelector('[data-team-form] input[type="file"]');
  const preview = document.querySelector('[data-team-preview]');
  if (!input) return;
  input.addEventListener('change', async () => {
    const f = input.files?.[0];
    if (!f || !f.type.startsWith('image/')) return;
    try {
      const bmp = await createImageBitmap(f);
      const side = Math.min(bmp.width, bmp.height);
      const out = Math.min(640, side);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = out;
      canvas.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, out, out);
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/webp', 0.86));
      if (!blob) return;
      const dt = new DataTransfer();
      dt.items.add(new File([blob], 'foto.webp', { type: 'image/webp' }));
      input.files = dt.files;
      if (preview) {
        const img = new Image();
        img.src = URL.createObjectURL(blob);
        img.alt = 'Vista previa';
        img.style.cssText = 'width:120px;height:120px;border-radius:50%;object-fit:cover;display:block';
        preview.replaceChildren(img);
      }
    } catch { /* si el navegador no puede procesarla, se sube como está */ }
  });
})();
