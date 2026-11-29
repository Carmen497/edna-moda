// Procesado de imágenes: redimensionar, quitar fondo, recortar y detectar color.
const BG_LIB = 'https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.5.5/+esm';
let bgLib;

export function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = src instanceof Blob ? URL.createObjectURL(src) : src;
  });
}

const toBlob = (canvas, type = 'image/png', q = 0.9) => new Promise((r) => canvas.toBlob(r, type, q));

export async function resize(file, max = 1280, type = 'image/jpeg') {
  const img = await loadImage(file);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return toBlob(c, type, 0.88);
}

// Quita el fondo con IA en el propio móvil (la primera vez descarga el modelo, ~40 MB).
export async function removeBackground(blob, onProgress) {
  if (!bgLib) bgLib = await import(BG_LIB);
  const out = await bgLib.removeBackground(blob, {
    model: 'isnet_quint8',
    output: { format: 'image/png' },
    progress: (key, cur, total) => { onProgress?.(key.startsWith('fetch') ? `Descargando IA ${Math.round((cur / total) * 100)}%` : 'Recortando…'); },
  });
  return trim(out);
}

// Recorta los bordes transparentes.
export async function trim(blob, pad = 8) {
  const img = await loadImage(blob);
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    if (data[(y * c.width + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 <= x0 || y1 <= y0) return blob;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(c.width - 1, x1 + pad); y1 = Math.min(c.height - 1, y1 + pad);
  const o = document.createElement('canvas');
  o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
  o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
  return toBlob(o);
}

// Paleta de colores con nombre para clasificar prendas.
export const COLORS = [
  ['negro', '#111111'], ['blanco', '#f5f5f5'], ['gris', '#8a8a8a'], ['beige', '#d8c3a5'], ['marrón', '#7b5134'],
  ['azul marino', '#1f2a44'], ['azul', '#3b6fd6'], ['celeste', '#9cc7ea'], ['verde', '#3f8f4f'], ['caqui', '#8c8a5a'],
  ['rojo', '#c62828'], ['burdeos', '#6d1a2a'], ['rosa', '#f2a5c0'], ['morado', '#7b4ca0'], ['amarillo', '#f2d14b'],
  ['naranja', '#ef8a2c'], ['dorado', '#c9a64a'], ['plateado', '#c0c0c8'], ['estampado', 'linear-gradient(45deg,#111 25%,#fff 25%,#fff 50%,#111 50%,#111 75%,#fff 75%)'],
];
export const NEUTRALS = ['negro', 'blanco', 'gris', 'beige', 'azul marino', 'marrón', 'caqui', 'plateado', 'dorado'];

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

export async function dominantColor(blob) {
  const img = await loadImage(blob);
  const c = document.createElement('canvas');
  c.width = 48; c.height = 48;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, 48, 48);
  const { data } = ctx.getImageData(0, 0, 48, 48);
  const counts = {};
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    let best, bd = Infinity;
    for (const [name, h] of COLORS) {
      if (!h.startsWith('#')) continue;
      const [r, g, b] = hex(h);
      const d = (r - data[i]) ** 2 * 0.3 + (g - data[i + 1]) ** 2 * 0.59 + (b - data[i + 2]) ** 2 * 0.11;
      if (d < bd) { bd = d; best = name; }
    }
    counts[best] = (counts[best] || 0) + 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'negro';
}
