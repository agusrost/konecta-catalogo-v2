// Importador de archivos para el panel (flyers y avisos).
// - PDF: cada página se convierte en imagen dentro del navegador.
// - Imágenes (PNG, JPG, WebP): se toman tal cual, si el formulario lo permite.
// - data-normalize="1080x1920": todas las piezas quedan exactamente de ese tamaño. Si una no tiene
//   la misma proporción, se completa el fondo con la misma imagen desenfocada (no se recorta nada).
// Configuración en el <form id="pdf-form">: data-max-pages, data-width, data-normalize.
import * as pdfjs from '/vendor/pdf.min.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs';

const form = document.getElementById('pdf-form');
const MAX_PAGES = Number(form.dataset.maxPages || 10);
const TARGET_WIDTH = Number(form.dataset.width || 1400);
const NORMALIZE = form.dataset.normalize ? form.dataset.normalize.split('x').map(Number) : null;
const input = document.getElementById('pdf');
const status = document.getElementById('pdf-status');
const preview = document.getElementById('pdf-preview');
const submit = document.getElementById('pdf-submit');
let rendered = null; // { blobs: Blob[], sizes: string[], origins: number[] }

const say = (t) => { status.textContent = t; };
const isPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

function toBlob(canvas) {
  return new Promise((resolve) => canvas.toBlob((b) => {
    // WebP si el navegador lo soporta; si no (Safari viejo), PNG
    if (b && b.type === 'image/webp') resolve(b);
    else canvas.toBlob(resolve, 'image/png');
  }, 'image/webp', 0.88));
}

// Lleva cualquier imagen al tamaño fijo: fondo desenfocado + pieza completa centrada
function normalize(source, sw, sh) {
  const [W, H] = NORMALIZE;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  const sameRatio = Math.abs(sw / sh - W / H) < 0.01;
  if (!sameRatio) {
    const cover = Math.max(W / sw, H / sh);
    ctx.filter = 'blur(40px) brightness(0.7)';
    ctx.drawImage(source, (W - sw * cover) / 2, (H - sh * cover) / 2, sw * cover, sh * cover);
    ctx.filter = 'none';
  }
  const fit = sameRatio ? Math.max(W / sw, H / sh) : Math.min(W / sw, H / sh);
  ctx.drawImage(source, (W - sw * fit) / 2, (H - sh * fit) / 2, sw * fit, sh * fit);
  return c;
}

async function pdfPages(file, onPage) {
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  for (let i = 1; i <= doc.numPages; i++) {
    say(`Convirtiendo ${file.name}: página ${i} de ${doc.numPages}…`);
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const width = NORMALIZE ? NORMALIZE[0] : TARGET_WIDTH;
    const vp = page.getViewport({ scale: Math.min(4, width / base.width) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    await onPage(canvas, canvas.width, canvas.height);
  }
}

async function renderAll(files) {
  const blobs = [], sizes = [], origins = [];
  preview.replaceChildren();
  const add = async (canvasOrImg, w, h, origin) => {
    if (blobs.length >= MAX_PAGES) throw new Error(`Se pueden importar hasta ${MAX_PAGES} piezas por vez.`);
    const out = NORMALIZE ? normalize(canvasOrImg, w, h) : canvasOrImg;
    const blob = await toBlob(out);
    blobs.push(blob); sizes.push(`${out.width}x${out.height}`); origins.push(origin);
    const img = document.createElement('img');
    img.src = URL.createObjectURL(blob);
    img.alt = `Pieza ${blobs.length}`;
    img.style.cssText = 'height:150px;border:1px solid var(--line);border-radius:10px;background:#fff';
    preview.append(img);
  };
  for (let k = 0; k < files.length; k++) {
    const f = files[k];
    if (isPdf(f)) {
      await pdfPages(f, (cv, w, h) => add(cv, w, h, k));
    } else if (form.dataset.allowImages && /^image\/(png|jpeg|webp)$/.test(f.type)) {
      say(`Procesando ${f.name}…`);
      const bmp = await createImageBitmap(f);
      if (NORMALIZE) await add(bmp, bmp.width, bmp.height, k);
      else { const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0); await add(c, c.width, c.height, k); }
    } else {
      throw new Error(`${f.name}: formato no admitido.`);
    }
  }
  const sizeTxt = NORMALIZE ? ` en ${NORMALIZE[0]}×${NORMALIZE[1]}` : '';
  say(blobs.length === 1 ? `Listo: 1 pieza${sizeTxt}.` : `Listo: ${blobs.length} piezas${sizeTxt}.`);
  return { blobs, sizes, origins };
}

input.addEventListener('change', async () => {
  rendered = null;
  const files = [...(input.files ?? [])];
  if (!files.length) return;
  submit.disabled = true;
  try {
    rendered = await renderAll(files);
    const title = document.getElementById('title');
    if (!title.value && files.length === 1) title.value = files[0].name.replace(/\.(pdf|png|jpe?g|webp)$/i, '');
  } catch (e) {
    preview.replaceChildren();
    say(`No se pudo leer: ${e.message ?? e}`);
  } finally {
    submit.disabled = false;
  }
});

form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const files = [...(input.files ?? [])];
  if (!files.length) return say('Elegí un archivo.');
  submit.disabled = true;
  try {
    if (!rendered) rendered = await renderAll(files);
    say('Subiendo…');
    const fd = new FormData(form); // todos los campos del formulario
    fd.delete('pdf');
    files.forEach((f) => fd.append('originals', f, f.name));
    // compatibilidad con el formulario de avisos, que espera un único PDF en "pdf"
    if (files.length === 1 && isPdf(files[0])) fd.append('pdf', files[0], files[0].name);
    rendered.blobs.forEach((b, i) => fd.append('images', b, `pagina-${i + 1}.${b.type === 'image/png' ? 'png' : 'webp'}`));
    fd.append('sizes', rendered.sizes.join(','));
    fd.append('origins', rendered.origins.join(','));
    const res = await fetch(form.action, { method: 'POST', body: fd, credentials: 'same-origin' });
    if (res.redirected) { location.href = res.url; return; }
    document.open(); document.write(await res.text()); document.close();
  } catch (e) {
    say(`Error al subir: ${e.message ?? e}`);
    submit.disabled = false;
  }
});
