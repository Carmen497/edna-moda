// Probador virtual: detecta tu postura en la foto y coloca cada prenda en su sitio.
// Después puedes moverla, escalarla y girarla con los dedos. Se aplican las sombras de tu foto
// sobre la prenda para que parezca que la llevas puesta.
import { loadImage } from './images.js';

const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
let landmarker;

export async function detectPose(img) {
  try {
    if (!landmarker) {
      const { FilesetResolver, PoseLandmarker } = await import(MP);
      const fs = await FilesetResolver.forVisionTasks(`${MP}/wasm`);
      landmarker = await PoseLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: MODEL }, runningMode: 'IMAGE', numPoses: 1 });
    }
    const r = landmarker.detect(img);
    return r.landmarks?.[0] || null;
  } catch (e) { console.warn('Pose', e); return null; }
}

// Posición inicial de la prenda según los puntos del cuerpo (coordenadas 0-1).
function placement(cat, lm, W, H, gw, gh) {
  const P = (i) => ({ x: lm[i].x * W, y: lm[i].y * H });
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const sL = P(11), sR = P(12), hL = P(23), hR = P(24), kL = P(25), kR = P(26), aL = P(27), aR = P(28);
  const sh = mid(sL, sR), hip = mid(hL, hR), ank = mid(aL, aR), knee = mid(kL, kR);
  const shW = dist(sL, sR);
  const angle = Math.atan2(sL.y - sR.y, sL.x - sR.x);
  let w, cx, top;
  switch (cat) {
    case 'top': w = shW * 1.75; cx = sh.x; top = sh.y - shW * 0.18; break;
    case 'outer': w = shW * 1.95; cx = sh.x; top = sh.y - shW * 0.25; break;
    case 'dress': w = shW * 1.8; cx = sh.x; top = sh.y - shW * 0.15; { const h = (knee.y - sh.y) * 1.25; w = Math.max(w, (h * gw) / gh * 0.9); } break;
    case 'bottom': { const h = (ank.y - hip.y) * 1.08; w = (h * gw) / gh; cx = hip.x; top = hip.y - shW * 0.12; break; }
    case 'shoes': w = dist(aL, aR) + shW * 0.9; cx = ank.x; top = ank.y - shW * 0.15; break;
    default: w = shW * 0.6; cx = sh.x; top = sh.y - shW * 0.9;
  }
  const s = w / gw;
  return { x: cx, y: top + (gh * s) / 2, s, r: cat === 'bottom' || cat === 'shoes' ? 0 : angle };
}

function fallback(cat, W, H, gw, gh) {
  const conf = { top: [0.5, 0.36, 0.55], outer: [0.5, 0.38, 0.62], dress: [0.5, 0.48, 0.55], bottom: [0.5, 0.68, 0.45], shoes: [0.5, 0.93, 0.35], accessory: [0.5, 0.12, 0.2] }[cat] || [0.5, 0.5, 0.4];
  return { x: W * conf[0], y: H * conf[1], s: (W * conf[2]) / gw, r: 0 };
}

const ORDER = { shoes: 0, bottom: 1, dress: 2, top: 3, outer: 4, accessory: 5 };

export class TryOn {
  constructor(canvas) {
    this.c = canvas; this.ctx = canvas.getContext('2d');
    this.layers = []; this.sel = null; this.shading = 0.55;
    this.bindGestures();
  }

  async setPerson(blob) {
    this.person = await loadImage(blob);
    const k = Math.min(1, 1400 / Math.max(this.person.width, this.person.height));
    this.c.width = Math.round(this.person.width * k); this.c.height = Math.round(this.person.height * k);
    this.pose = await detectPose(this.person);
    // Mapa de luces y sombras de la foto (para el efecto natural).
    const sc = document.createElement('canvas'); sc.width = this.c.width; sc.height = this.c.height;
    const sx = sc.getContext('2d'); sx.filter = 'grayscale(1) contrast(1.4) blur(1.5px)';
    sx.drawImage(this.person, 0, 0, sc.width, sc.height);
    this.shade = sc;
    this.layers = []; this.draw();
    return !!this.pose;
  }

  async add(item) {
    this.layers = this.layers.filter((l) => l.item.category !== item.category || item.category === 'accessory');
    const img = await loadImage(item.image);
    const W = this.c.width, H = this.c.height;
    const t = this.pose ? placement(item.category, this.pose, W, H, img.width, img.height) : fallback(item.category, W, H, img.width, img.height);
    const layer = { item, img, ...t };
    this.layers.push(layer);
    this.layers.sort((a, b) => (ORDER[a.item.category] ?? 9) - (ORDER[b.item.category] ?? 9));
    this.sel = layer; this.draw();
  }

  remove(id) { this.layers = this.layers.filter((l) => l.item.id !== id); if (this.sel?.item.id === id) this.sel = null; this.draw(); }
  clear() { this.layers = []; this.sel = null; this.draw(); }

  drawLayer(ctx, l, withShade) {
    const w = l.img.width * l.s, h = l.img.height * l.s;
    // Capa temporal: prenda + sombras de la persona recortadas a la forma de la prenda.
    const tmp = document.createElement('canvas'); tmp.width = this.c.width; tmp.height = this.c.height;
    const t = tmp.getContext('2d');
    t.save(); t.translate(l.x, l.y); t.rotate(l.r); t.drawImage(l.img, -w / 2, -h / 2, w, h); t.restore();
    if (withShade && this.shading > 0) {
      t.globalCompositeOperation = 'multiply'; t.globalAlpha = this.shading;
      t.drawImage(this.shade, 0, 0);
      t.globalCompositeOperation = 'destination-in'; t.globalAlpha = 1;
      t.save(); t.translate(l.x, l.y); t.rotate(l.r); t.drawImage(l.img, -w / 2, -h / 2, w, h); t.restore();
    }
    // Sombra suave de contacto para integrarla en la foto.
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4;
    ctx.drawImage(tmp, 0, 0); ctx.restore();
  }

  draw(showSel = true) {
    const { ctx, c } = this;
    ctx.clearRect(0, 0, c.width, c.height);
    if (!this.person) return;
    ctx.drawImage(this.person, 0, 0, c.width, c.height);
    for (const l of this.layers) this.drawLayer(ctx, l, true);
    if (showSel && this.sel) {
      const l = this.sel, w = l.img.width * l.s, h = l.img.height * l.s;
      ctx.save(); ctx.translate(l.x, l.y); ctx.rotate(l.r);
      ctx.setLineDash([10, 8]); ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.strokeStyle = '#000'; ctx.lineDashOffset = 9; ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.restore();
    }
  }

  async exportBlob() { this.draw(false); const b = await new Promise((r) => this.c.toBlob(r, 'image/jpeg', 0.92)); this.draw(); return b; }

  hit(x, y) {
    for (let i = this.layers.length - 1; i >= 0; i--) {
      const l = this.layers[i];
      const dx = x - l.x, dy = y - l.y, cos = Math.cos(-l.r), sin = Math.sin(-l.r);
      const lx = dx * cos - dy * sin, ly = dx * sin + dy * cos;
      if (Math.abs(lx) <= (l.img.width * l.s) / 2 && Math.abs(ly) <= (l.img.height * l.s) / 2) return l;
    }
    return null;
  }

  bindGestures() {
    const pts = new Map();
    let start = null;
    const pos = (e) => { const r = this.c.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * this.c.width, y: ((e.clientY - r.top) / r.height) * this.c.height }; };
    const snap = () => {
      const p = [...pts.values()];
      const l = this.sel; if (!l) return null;
      const st = { l: { x: l.x, y: l.y, s: l.s, r: l.r }, p0: p[0] };
      if (p.length >= 2) { st.d = Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y); st.a = Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x); st.m = { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 }; }
      return st;
    };
    this.c.addEventListener('pointerdown', (e) => {
      this.c.setPointerCapture(e.pointerId);
      const p = pos(e); pts.set(e.pointerId, p);
      if (pts.size === 1) { this.sel = this.hit(p.x, p.y) || this.sel; this.onSelect?.(this.sel); }
      start = snap(); this.draw();
    });
    this.c.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId) || !start) return;
      pts.set(e.pointerId, pos(e));
      const p = [...pts.values()], l = this.sel;
      if (p.length >= 2 && start.d) {
        const d = Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y), a = Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x);
        const m = { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 };
        l.s = start.l.s * (d / start.d); l.r = start.l.r + (a - start.a);
        l.x = start.l.x + m.x - start.m.x; l.y = start.l.y + m.y - start.m.y;
      } else if (p.length === 1) { l.x = start.l.x + p[0].x - start.p0.x; l.y = start.l.y + p[0].y - start.p0.y; }
      this.draw();
    });
    const up = (e) => { pts.delete(e.pointerId); start = snap(); };
    this.c.addEventListener('pointerup', up); this.c.addEventListener('pointercancel', up);
    this.c.addEventListener('wheel', (e) => { if (!this.sel) return; e.preventDefault(); this.sel.s *= e.deltaY < 0 ? 1.05 : 0.95; this.draw(); }, { passive: false });
  }

  nudge(prop, amount) { if (!this.sel) return; this.sel[prop] += amount; this.draw(); }
}
