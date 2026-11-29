// Motor de propuestas de outfits según el tiempo, la estación, la ocasión y tus gustos.
import { NEUTRALS } from './images.js';
import { seasonFor } from './weather.js';

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Temperatura "sentida" del día (pesa más el día que la noche) ajustada a si eres friolera o calurosa.
export function feltTemp(day, sensitivity = 0) {
  return day.fmax * 0.65 + day.fmin * 0.35 - sensitivity * 2.5;
}

// Abrigo total necesario (suma de la prenda superior + capa exterior, escala 1-10).
export function warmthTarget(t) {
  if (t >= 28) return 1; if (t >= 24) return 2; if (t >= 20) return 3; if (t >= 16) return 5;
  if (t >= 12) return 6; if (t >= 8) return 7; if (t >= 4) return 8; return 10;
}

export function weatherAdvice(day, sensitivity) {
  const t = feltTemp(day, sensitivity);
  const tips = [];
  if (t >= 28) tips.push('Mucho calor: tejidos ligeros y transpirables.');
  else if (t >= 20) tips.push('Temperatura agradable: una capa es suficiente.');
  else if (t >= 14) tips.push('Fresco: lleva una capa ligera.');
  else if (t >= 7) tips.push('Frío: abrigo o chaqueta gruesa.');
  else tips.push('Mucho frío: abrígate por capas.');
  if (day.rain >= 50) tips.push(`Lluvia probable (${day.rain}%): calzado y prenda impermeable.`);
  else if (day.rain >= 25) tips.push(`Posible lluvia (${day.rain}%): lleva paraguas.`);
  if (day.wind >= 35) tips.push('Viento fuerte: evita faldas muy vaporosas.');
  if (day.uv >= 6) tips.push('Índice UV alto: gafas de sol y gorra.');
  if (day.tmax - day.tmin >= 10) tips.push('Mucha diferencia entre mañana y tarde: viste por capas.');
  return tips;
}

function colorScore(items) {
  const cols = items.map((i) => i.color).filter(Boolean);
  const strong = [...new Set(cols.filter((c) => !NEUTRALS.includes(c)))];
  const prints = cols.filter((c) => c === 'estampado').length;
  let s = 0;
  if (strong.length <= 1) s += 2; else if (strong.length === 2) s -= 1; else s -= 4;
  if (prints > 1) s -= 3;
  if (cols.includes('negro') && cols.includes('blanco')) s += 1; // clásico blanco y negro
  return s;
}

function scoreOutfit(o, ctx) {
  const items = Object.values(o).filter(Boolean);
  const main = o.dress ? o.dress.warmth : o.top.warmth;
  const total = main + (o.outer ? o.outer.warmth : 0);
  let s = -Math.abs(total - ctx.target) * 2.2;
  if (!o.dress) s -= Math.abs(o.bottom.warmth - clamp(Math.round(ctx.target / 2), 1, 5)) * 1.2;
  if (ctx.rainy) {
    if (o.outer?.rain) s += 3; if (o.shoes?.rain) s += 3;
    if (o.shoes && !o.shoes.rain && o.shoes.warmth <= 1) s -= 2; // sandalias con lluvia
  }
  if (ctx.windy && o.dress && o.dress.warmth <= 2) s -= 1;
  for (const it of items) {
    if (it.seasons?.length && !it.seasons.includes(ctx.season)) s -= 2.5;
    if (ctx.occasion && it.occasions?.length && !it.occasions.includes(ctx.occasion)) s -= 3;
    s += (it.comfort - 3) * ctx.comfortWeight;
    if (it.favorite) s += 0.8;
    if (ctx.prefer?.has(it.id)) s += 1.6; // ya está en la maleta: reutilizar
    const days = it.lastWorn ? (Date.now() - it.lastWorn) / 864e5 : 30;
    if (days < 2) s -= 3; else if (days < 5) s -= 1.2; else s += Math.min(days, 30) / 30;
  }
  s += colorScore(items) * 1.3;
  return s + Math.random() * 1.5; // un poco de variedad
}

export function suggest(allItems, day, opts = {}) {
  const items = allItems.filter((i) => !i.archived && !i.inLaundry);
  const must = opts.must; // prenda que tiene que salir sí o sí
  const by = (c) => (must?.category === c ? [must] : items.filter((i) => i.category === c));
  let tops = by('top'), bottoms = by('bottom'), dresses = by('dress');
  const outers = by('outer'), shoes = by('shoes'), acc = by('accessory');
  if (must?.category === 'dress') { tops = []; bottoms = []; }
  if (must?.category === 'top' || must?.category === 'bottom') dresses = [];
  const t = feltTemp(day, opts.sensitivity || 0);
  const ctx = {
    target: warmthTarget(t), rainy: day.rain >= 50, windy: day.wind >= 35,
    season: seasonFor(day.date, opts.lat), occasion: opts.occasion || '', comfortWeight: opts.comfortFirst ? 1.2 : 0.5, prefer: opts.prefer,
  };
  const canSeparates = tops.length && bottoms.length;
  if (!canSeparates && !dresses.length) return { outfits: [], ctx, missing: true };

  const tries = [];
  for (let n = 0; n < 600; n++) {
    const useDress = dresses.length && (!canSeparates || Math.random() < dresses.length / (dresses.length + tops.length));
    const o = useDress ? { dress: pick(dresses) } : { top: pick(tops), bottom: pick(bottoms) };
    const base = useDress ? o.dress.warmth : o.top.warmth;
    if (outers.length && (must?.category === 'outer' || ctx.target - base >= 2 || (ctx.rainy && outers.some((x) => x.rain)))) o.outer = pick(outers);
    if (shoes.length) o.shoes = pick(shoes);
    if (acc.length && (must?.category === 'accessory' || Math.random() < 0.6)) o.accessory = pick(acc);
    tries.push({ o, s: scoreOutfit(o, ctx) });
  }
  tries.sort((a, b) => b.s - a.s);
  const res = [], used = new Set();
  for (const tr of tries) {
    const ids = Object.values(tr.o).map((i) => i.id);
    const key = ids.slice().sort().join();
    if (used.has(key)) continue;
    const overlap = res.some((r) => Object.values(r.o).filter((i) => ids.includes(i.id) && i.category !== 'shoes' && i.category !== 'outer' && i.id !== must?.id).length >= 2);
    if (overlap) continue;
    used.add(key); res.push(tr);
    if (res.length === (opts.count || 3)) break;
  }
  // Armario pequeño: si faltan, completa con combinaciones distintas aunque se parezcan.
  for (const tr of tries) {
    if (res.length >= (opts.count || 3)) break;
    const key = Object.values(tr.o).map((i) => i.id).sort().join();
    if (!used.has(key)) { used.add(key); res.push(tr); }
  }
  return { outfits: res.map((r) => r.o), ctx };
}
