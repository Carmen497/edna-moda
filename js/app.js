import { db, uid, persist, exportAll, importAll } from './db.js';
import { resize, removeBackground, dominantColor, trim, COLORS } from './images.js';
import { forecast, searchCity, geolocate, describe, seasonFor, tripWeather } from './weather.js';
import { suggest, weatherAdvice, feltTemp } from './suggest.js';
import { TryOn } from './tryon.js';

// ---------- Datos y utilidades ----------
const CATS = { top: 'Parte de arriba', bottom: 'Parte de abajo', dress: 'Vestido / mono', outer: 'Abrigo / chaqueta', shoes: 'Calzado', accessory: 'Accesorio' };
const SEASONS = ['primavera', 'verano', 'otoño', 'invierno'];
const OCCASIONS = ['casual', 'trabajo', 'elegante', 'fiesta', 'deporte', 'casa', 'viaje'];
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const urls = new Map();
const url = (blob) => { if (!blob) return ''; if (!urls.has(blob)) urls.set(blob, URL.createObjectURL(blob)); return urls.get(blob); };
const fmtDate = (d) => new Date(d).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });

const state = {
  tab: 'hoy', items: [], outfits: [], history: [],
  settings: { sensitivity: 0, location: null, autoBg: true, comfortFirst: false },
  weather: null, dayIdx: 0, occasion: '', suggestions: [],
  filter: 'all', search: '', tryon: null,
  hoyMode: 'dia', plan: {},
};
const savePlan = () => db.setKV('plan', state.plan);

function toast(msg, ms = 2400) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), ms);
}

function pickFile(capture) {
  return new Promise((res) => {
    const inp = $('#filePick');
    if (capture) inp.setAttribute('capture', 'environment'); else inp.removeAttribute('capture');
    inp.value = ''; inp.onchange = () => res(inp.files[0] || null); inp.click();
  });
}

function openSheet(html, onMount) {
  const s = $('#sheet'); const b = $('.sheet-body', s);
  b.innerHTML = html; s.hidden = false; b.scrollTop = 0;
  s.onclick = (e) => { if (e.target === s) closeSheet(); };
  onMount?.(b);
}
const closeSheet = () => { $('#sheet').hidden = true; };

async function saveSettings() { await db.setKV('settings', state.settings); }
async function reload() {
  [state.items, state.outfits, state.history] = await Promise.all([db.all('items'), db.all('outfits'), db.all('history')]);
  state.items.sort((a, b) => b.created - a.created);
  state.outfits.sort((a, b) => b.created - a.created);
  state.history.sort((a, b) => b.date - a.date);
  state.ready = null;
}

// ---------- Navegación ----------
function go(tab) {
  state.tab = tab;
  $$('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  window.scrollTo(0, 0);
  render();
}
$$('.tabs button').forEach((b) => (b.onclick = () => go(b.dataset.tab)));

function render() {
  const v = $('#view');
  ({ hoy: viewHoy, armario: viewArmario, probador: viewProbador, looks: viewLooks, ajustes: viewAjustes }[state.tab])(v);
}

const outfitItems = (o) => ['outer', 'top', 'dress', 'bottom', 'shoes', 'accessory'].map((k) => o[k]).filter(Boolean);
const outfitBoard = (items) => `<div class="board">${items.map((i) => `<div><img src="${url(i.image)}" alt="${esc(i.name)}"></div>`).join('')}</div>`;

// ---------- HOY ----------
async function loadWeather() {
  if (!state.settings.location) return;
  try { state.weather = await forecast(state.settings.location); } catch { toast('No se pudo cargar el tiempo'); }
}

function makeSuggestions() {
  if (!state.weather) return;
  const day = state.weather.days[state.dayIdx];
  state.suggestions = suggest(state.items, day, { sensitivity: state.settings.sensitivity, occasion: state.occasion, lat: state.weather.lat, comfortFirst: state.settings.comfortFirst });
}

function viewHoy(v) {
  const loc = state.settings.location;
  if (!loc) {
    v.innerHTML = `<h2>Buenos días.</h2><div class="empty"><b>¿Dónde estás?</b>Necesito tu ciudad para mirar el tiempo y proponerte qué ponerte.<br><br>
      <button class="btn" id="geo">Usar mi ubicación</button> <button class="ghost" id="city">Buscar ciudad</button></div>`;
    $('#geo').onclick = useGeo; $('#city').onclick = cityPicker;
    return;
  }
  if (state.hoyMode === 'viaje') return viewViaje(v);
  const w = state.weather;
  if (!w) { v.innerHTML = '<p class="mute">Cargando el tiempo…</p>'; loadWeather().then(() => { makeSuggestions(); render(); }); return; }
  if (state.hoyMode === 'semana') return viewSemana(v);
  const d = w.days[state.dayIdx];
  const [desc, ico] = state.dayIdx === 0 ? describe(w.current.code) : describe(d.code);
  const planned = planItems(d.date);
  const felt = Math.round(feltTemp(d, state.settings.sensitivity));
  const sug = state.suggestions;
  v.innerHTML = `${modeSwitch()}
    <h2>${state.dayIdx === 0 ? 'Hoy' : fmtDate(d.date)}, ¿qué me pongo?</h2>
    <div class="card">
      <div class="weather">
        <div class="ico">${ico}</div>
        <div><div class="big">${Math.round(state.dayIdx === 0 ? w.current.temp : d.tmax)}°</div></div>
        <div></div>
        <div><b>${esc(desc)}</b> · ${Math.round(d.tmin)}° / ${Math.round(d.tmax)}° · lluvia ${d.rain}%<br>
          <span class="mute">Para ti se siente como ${felt}° · ${esc(loc.name)} · ${seasonFor(d.date, w.lat)}</span>
          <button class="ghost small" id="chgCity" style="margin-left:6px">Cambiar</button></div>
      </div>
      <div class="days">${w.days.map((x, i) => `<button class="day ${i === state.dayIdx ? 'on' : ''}" data-i="${i}">${i === 0 ? 'Hoy' : new Date(x.date).toLocaleDateString('es-ES', { weekday: 'short' })}<span class="e">${describe(x.code)[1]}</span>${Math.round(x.tmax)}°/${Math.round(x.tmin)}°</button>`).join('')}</div>
      <ul class="tips">${weatherAdvice(d, state.settings.sensitivity).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
    </div>
    ${planned.length ? `<h3>Lo que tenías planeado</h3><div class="outfit">${outfitBoard(planned)}
      <div class="meta"><span class="grow">${planned.map((x) => esc(x.name)).join(' · ')}</span><button class="ghost small" id="pTry">Probar</button><button class="btn small" id="pWear">Me lo pongo</button></div></div>` : ''}
    <h3>Ocasión</h3>
    <div class="chips">${['', ...OCCASIONS].map((o) => `<button class="chip ${state.occasion === o ? 'on' : ''}" data-o="${o}">${o || 'Cualquiera'}</button>`).join('')}</div>
    <div class="row between"><h3>${planned.length ? 'Otras propuestas' : 'Propuestas'}</h3><button class="ghost small" id="again">↻ Otras</button></div>
    ${sug.missing || !sug.outfits?.length
      ? `<div class="empty"><b>Faltan prendas</b>Añade al menos una parte de arriba y una de abajo (o un vestido) en el Armario.<br><br><button class="btn" id="toArm">Ir al armario</button></div>`
      : sug.outfits.map((o, i) => `<div class="outfit">${outfitBoard(outfitItems(o))}
          <div class="meta"><span class="grow">${outfitItems(o).map((x) => esc(x.name)).join(' · ')}</span>
          <button class="ghost small" data-try="${i}">Probar</button><button class="ghost small" data-save="${i}">Guardar</button><button class="btn small" data-wear="${i}">Me lo pongo</button></div></div>`).join('')}`;
  $$('.day', v).forEach((b) => (b.onclick = () => { state.dayIdx = +b.dataset.i; makeSuggestions(); render(); }));
  $$('[data-o]', v).forEach((b) => (b.onclick = () => { state.occasion = b.dataset.o; makeSuggestions(); render(); }));
  $('#again', v).onclick = () => { makeSuggestions(); render(); };
  $('#chgCity', v).onclick = cityPicker;
  bindModeSwitch(v);
  if (planned.length) { $('#pTry', v).onclick = () => tryOutfit(planned); $('#pWear', v).onclick = () => wear(planned); }
  $('#toArm', v) && ($('#toArm', v).onclick = () => go('armario'));
  $$('[data-try]', v).forEach((b) => (b.onclick = () => tryOutfit(outfitItems(sug.outfits[+b.dataset.try]))));
  $$('[data-save]', v).forEach((b) => (b.onclick = () => saveOutfit(outfitItems(sug.outfits[+b.dataset.save]))));
  $$('[data-wear]', v).forEach((b) => (b.onclick = () => wear(outfitItems(sug.outfits[+b.dataset.wear]))));
}

async function useGeo() {
  try { const l = await geolocate(); state.settings.location = l; await saveSettings(); state.weather = null; closeSheet(); render(); }
  catch { toast('No se pudo obtener la ubicación. Busca tu ciudad.'); cityPicker(); }
}

function cityPicker() {
  openSheet(`<h2>Tu ciudad</h2><input type="search" id="q" placeholder="Madrid, Sevilla, Buenos Aires…" autofocus>
    <div id="res" style="margin-top:10px"></div><div class="row" style="margin-top:14px"><button class="ghost" id="g">Usar mi ubicación</button><button class="ghost" id="x">Cerrar</button></div>`, (b) => {
    let t;
    $('#q', b).oninput = (e) => { clearTimeout(t); t = setTimeout(async () => {
      const list = e.target.value.length > 1 ? await searchCity(e.target.value) : [];
      $('#res', b).innerHTML = list.map((c, i) => `<div class="switch" data-i="${i}" style="cursor:pointer"><span><b>${esc(c.name)}</b> <span class="mute">${esc(c.admin)}</span></span>›</div>`).join('');
      $$('[data-i]', b).forEach((el) => (el.onclick = async () => { state.settings.location = list[+el.dataset.i]; await saveSettings(); state.weather = null; closeSheet(); render(); }));
    }, 300); };
    $('#g', b).onclick = useGeo; $('#x', b).onclick = closeSheet;
  });
}

async function wear(items) {
  const now = Date.now();
  for (const it of items) { it.wears = (it.wears || 0) + 1; it.lastWorn = now; await db.put('items', it); }
  await db.put('history', { id: uid(), date: now, itemIds: items.map((i) => i.id), weather: state.weather ? { t: Math.round(state.weather.current.temp), code: state.weather.current.code } : null });
  await reload(); toast('¡Apuntado! Que lo luzcas.');
}

async function saveOutfit(items, name) {
  await db.put('outfits', { id: uid(), name: name || `Look ${state.outfits.length + 1}`, itemIds: items.map((i) => i.id), created: Date.now() });
  await reload(); toast('Look guardado');
}

// ---------- PLANIFICADOR SEMANAL ----------
const modeSwitch = () => `<div class="seg">${[['dia', 'Día'], ['semana', 'Semana'], ['viaje', 'Viaje']].map(([k, n]) => `<button class="${state.hoyMode === k ? 'on' : ''}" data-mode="${k}">${n}</button>`).join('')}</div>`;
const bindModeSwitch = (v) => $$('[data-mode]', v).forEach((b) => (b.onclick = () => { state.hoyMode = b.dataset.mode; render(); }));
const byIdMap = () => Object.fromEntries(state.items.map((i) => [i.id, i]));
function planItems(date) { const p = state.plan[date]; if (!p) return []; const m = byIdMap(); return p.itemIds.map((id) => m[id]).filter(Boolean); }

// Propone un outfit para un día evitando repetir lo que ya está planeado en los días cercanos.
function suggestForDay(i, count = 1) {
  const days = state.weather.days, date = days[i].date;
  const recent = {};
  days.forEach((d, j) => { if (j !== i && state.plan[d.date]) for (const id of state.plan[d.date].itemIds) { const gap = Math.abs(i - j); if (!(id in recent) || gap < recent[id]) recent[id] = gap; } });
  const items = state.items.map((it) => (it.id in recent ? { ...it, lastWorn: Date.now() - recent[it.id] * 864e5 } : it));
  const occ = state.plan[date]?.occasion ?? state.occasion;
  return suggest(items, days[i], { sensitivity: state.settings.sensitivity, occasion: occ, lat: state.weather.lat, comfortFirst: state.settings.comfortFirst, count }).outfits;
}
async function planDay(i) {
  const date = state.weather.days[i].date;
  const o = suggestForDay(i)[0];
  if (!o) return toast('Faltan prendas en el armario');
  state.plan[date] = { ...(state.plan[date] || {}), itemIds: outfitItems(o).map((x) => x.id) };
}

function viewSemana(v) {
  const w = state.weather;
  // Limpia planes de días pasados.
  const first = w.days[0].date;
  for (const k of Object.keys(state.plan)) if (k < first) delete state.plan[k];
  v.innerHTML = `${modeSwitch()}<h2>Mi semana</h2>
    <div class="row"><button class="btn grow" id="auto">✦ Planificar la semana</button><button class="ghost" id="wipe">Vaciar</button></div>
    <p class="mute" style="font-size:13px">Te propongo un look para cada día según el tiempo previsto, sin repetir prendas en días seguidos. Cambia los que quieras.</p>
    ${w.days.map((d, i) => { const its = planItems(d.date); const p = state.plan[d.date] || {}; return `
      <div class="card wk">
        <div class="row between"><div><b>${i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : fmtDate(d.date)}</b><br><span class="mute" style="font-size:12px">${describe(d.code)[1]} ${esc(describe(d.code)[0])} · ${Math.round(d.tmin)}°/${Math.round(d.tmax)}° · lluvia ${d.rain}%</span></div>
          <select data-occ="${i}" style="width:auto;padding:6px">${['', ...OCCASIONS].map((o) => `<option value="${o}" ${(p.occasion || '') === o ? 'selected' : ''}>${o || 'ocasión'}</option>`).join('')}</select></div>
        ${its.length ? `<div class="wk-items">${its.map((x) => `<img src="${url(x.image)}" alt="${esc(x.name)}">`).join('')}</div>` : '<p class="mute" style="margin:12px 0">Sin planear</p>'}
        <div class="row"><button class="ghost small" data-re="${i}">↻ ${its.length ? 'Otro' : 'Proponer'}</button><button class="ghost small" data-pick="${i}">Elegir</button>
          ${its.length ? `<button class="ghost small" data-tr="${i}">Probar</button><button class="ghost small" data-rm="${i}">Quitar</button>` : ''}</div>
      </div>`; }).join('')}`;
  bindModeSwitch(v);
  const refresh = async () => { await savePlan(); render(); };
  $('#auto', v).onclick = async () => { for (let i = 0; i < w.days.length; i++) await planDay(i); refresh(); };
  $('#wipe', v).onclick = () => { if (confirm('¿Vaciar la semana?')) { state.plan = {}; refresh(); } };
  $$('[data-re]', v).forEach((b) => (b.onclick = async () => { await planDay(+b.dataset.re); refresh(); }));
  $$('[data-rm]', v).forEach((b) => (b.onclick = () => { delete state.plan[w.days[+b.dataset.rm].date]; refresh(); }));
  $$('[data-tr]', v).forEach((b) => (b.onclick = () => tryOutfit(planItems(w.days[+b.dataset.tr].date))));
  $$('[data-occ]', v).forEach((s) => (s.onchange = async () => { const date = w.days[+s.dataset.occ].date; state.plan[date] = { itemIds: [], ...(state.plan[date] || {}), occasion: s.value }; await planDay(+s.dataset.occ); refresh(); }));
  $$('[data-pick]', v).forEach((b) => (b.onclick = async () => {
    const date = w.days[+b.dataset.pick].date;
    const ids = await pickItems(`Look para ${fmtDate(date)}`, state.plan[date]?.itemIds || []);
    if (ids) { state.plan[date] = { ...(state.plan[date] || {}), itemIds: ids }; refresh(); }
  }));
}

// Selector de prendas reutilizable. Devuelve los ids elegidos (o null si se cancela).
function pickItems(title, preselected = [], withName = false) {
  return new Promise((resolve) => {
    const sel = new Set(preselected);
    openSheet(`<div class="row between"><h2 style="margin:0">${esc(title)}</h2><button class="ghost small" id="x">✕</button></div>
      ${withName ? '<label class="f">Nombre</label><input type="text" id="n" placeholder="Cena de viernes">' : ''}
      <p class="mute" style="font-size:13px">Toca las prendas que forman el look.</p>
      ${Object.entries(CATS).map(([k, n]) => { const its = state.items.filter((i) => i.category === k); return its.length ? `<h3>${n}</h3><div class="strip">${its.map((i) => `<div class="tile ${sel.has(i.id) ? 'sel' : ''}" data-id="${i.id}"><img src="${url(i.image)}"></div>`).join('')}</div>` : ''; }).join('')}
      <button class="btn block" id="ok" style="margin-top:14px">Aceptar</button>`, (b) => {
      $$('.tile', b).forEach((t) => (t.onclick = () => { sel.has(t.dataset.id) ? sel.delete(t.dataset.id) : sel.add(t.dataset.id); t.classList.toggle('sel'); }));
      $('#x', b).onclick = () => { closeSheet(); resolve(null); };
      $('#ok', b).onclick = () => { if (!sel.size) return toast('Elige alguna prenda'); const name = $('#n', b)?.value.trim(); closeSheet(); resolve(withName ? { ids: [...sel], name } : [...sel]); };
    });
  });
}

// ---------- COMBINAR Y LOOKS PREPARADOS ----------
// Día de referencia: hoy si tenemos el tiempo; si no, un día templado.
const refDay = () => state.weather?.days[0] || { date: new Date().toISOString().slice(0, 10), fmax: 21, fmin: 14, tmax: 21, tmin: 14, rain: 0, wind: 10, uv: 3 };
const sugOpts = (extra) => ({ sensitivity: state.settings.sensitivity, lat: state.weather?.lat ?? 40, comfortFirst: state.settings.comfortFirst, ...extra });

function outfitCards(list) {
  return list.map((o, i) => { const its = outfitItems(o); return `<div class="outfit">${outfitBoard(its)}
    <div class="meta"><span class="grow">${its.map((x) => esc(x.name)).join(' · ')}</span>
    <button class="ghost small" data-oa="try" data-oi="${i}">Probar</button><button class="ghost small" data-oa="save" data-oi="${i}">Guardar</button><button class="btn small" data-oa="wear" data-oi="${i}">Me lo pongo</button></div></div>`; }).join('');
}
function bindOutfitCards(root, list, after) {
  $$('[data-oa]', root).forEach((b) => (b.onclick = async () => {
    const its = outfitItems(list[+b.dataset.oi]);
    if (b.dataset.oa === 'try') { closeSheet(); tryOutfit(its); }
    else if (b.dataset.oa === 'save') await saveOutfit(its);
    else await wear(its);
    after?.();
  }));
}

function matchItem(item) {
  const list = suggest(state.items, refDay(), sugOpts({ must: item, count: 4 })).outfits;
  openSheet(`<div class="row between"><h2 style="margin:0">Combina con…</h2><button class="ghost small" id="x">✕</button></div>
    <p class="mute" style="font-size:13px">Ideas con <b>${esc(item.name)}</b> usando lo que tienes en el armario.</p>
    ${list.length ? outfitCards(list) : '<div class="empty"><b>Faltan prendas</b>Añade más ropa para poder combinarla.</div>'}
    <button class="ghost block" id="more">↻ Otras ideas</button>`, (b) => {
    $('#x', b).onclick = closeSheet; $('#more', b).onclick = () => matchItem(item);
    bindOutfitCards(b, list);
  });
}

function renderReady(v) {
  const occ = state.readyOcc || (state.readyOcc = 'casual');
  if (!state.ready) state.ready = suggest(state.items, refDay(), sugOpts({ occasion: occ, count: 3 })).outfits;
  const box = $('#ready', v);
  box.innerHTML = state.ready.length ? outfitCards(state.ready) + '<button class="ghost block" id="rr">↻ Otros looks</button>'
    : '<p class="mute">Añade prendas (y márcales esta ocasión) para ver looks preparados.</p>';
  bindOutfitCards(box, state.ready, () => render());
  $('#rr', box) && ($('#rr', box).onclick = () => { state.ready = null; render(); });
}

// ---------- MALETA DE VIAJE ----------
const saveTrips = () => db.setKV('trips', state.trips);

function viewViaje(v) {
  const trip = state.trips.find((t) => t.id === state.tripId);
  if (trip) return viewTrip(v, trip);
  v.innerHTML = `${modeSwitch()}<h2>Mis viajes</h2>
    <button class="btn block" id="nt">+ Nuevo viaje</button>
    ${state.trips.length ? state.trips.map((t) => `<div class="switch" data-trip="${t.id}" style="cursor:pointer"><span><b>${esc(t.place.name)}</b><br><span class="mute" style="font-size:12px">${fmtDate(t.start)} – ${fmtDate(t.end)} · ${t.days.length} días</span></span>›</div>`).join('')
      : '<p class="mute" style="margin-top:14px">Dime adónde vas y cuándo: miro el tiempo de allí y te preparo los looks de cada día y la lista de la maleta.</p>'}`;
  bindModeSwitch(v);
  $('#nt', v).onclick = newTrip;
  $$('[data-trip]', v).forEach((el) => (el.onclick = () => { state.tripId = el.dataset.trip; render(); }));
}

function newTrip() {
  const today = new Date().toISOString().slice(0, 10);
  let place = null; const occ = new Set(['casual']);
  openSheet(`<div class="row between"><h2 style="margin:0">Nuevo viaje</h2><button class="ghost small" id="x">✕</button></div>
    <label class="f">Destino</label><input type="search" id="q" placeholder="París, Londres, Cádiz…"><div id="res"></div>
    <div class="row"><div class="grow"><label class="f">Ida</label><input type="date" id="s" value="${today}" min="${today}"></div><div class="grow"><label class="f">Vuelta</label><input type="date" id="e" min="${today}"></div></div>
    <label class="f">Planes</label><div class="chips">${OCCASIONS.map((o) => `<button type="button" class="chip ${occ.has(o) ? 'on' : ''}" data-oc="${o}">${o}</button>`).join('')}</div>
    <button class="btn block" id="ok" style="margin-top:18px">Preparar maleta</button>`, (b) => {
    $('#x', b).onclick = closeSheet;
    let t;
    $('#q', b).oninput = (e) => { place = null; clearTimeout(t); t = setTimeout(async () => {
      const list = e.target.value.length > 1 ? await searchCity(e.target.value) : [];
      $('#res', b).innerHTML = list.map((c, i) => `<div class="switch" data-i="${i}" style="cursor:pointer"><span><b>${esc(c.name)}</b> <span class="mute">${esc(c.admin)}</span></span>›</div>`).join('');
      $$('[data-i]', b).forEach((el) => (el.onclick = () => { place = list[+el.dataset.i]; $('#q', b).value = `${place.name}, ${place.admin}`; $('#res', b).innerHTML = ''; }));
    }, 300); };
    $$('[data-oc]', b).forEach((c) => (c.onclick = () => { occ.has(c.dataset.oc) ? occ.delete(c.dataset.oc) : occ.add(c.dataset.oc); c.classList.toggle('on'); }));
    $('#ok', b).onclick = async () => {
      const s = $('#s', b).value, e = $('#e', b).value || s;
      if (!place) return toast('Elige el destino de la lista');
      if (e < s) return toast('La vuelta es antes que la ida');
      if ((new Date(e) - new Date(s)) / 864e5 > 20) return toast('Máximo 21 días');
      $('#ok', b).disabled = true; $('#ok', b).textContent = 'Mirando el tiempo…';
      try {
        const wx = await tripWeather(place, s, e);
        const trip = { id: uid(), place, start: s, end: e, occasions: [...occ], estimated: wx.estimated, lat: wx.lat, days: wx.days, outfits: {}, checks: {} };
        planTrip(trip); state.trips.unshift(trip); state.tripId = trip.id; await saveTrips(); closeSheet(); render();
      } catch (err) { console.error(err); toast('No pude obtener el tiempo del destino'); $('#ok', b).disabled = false; $('#ok', b).textContent = 'Preparar maleta'; }
    };
  });
}

// Un look por día intentando reutilizar prendas para llevar poca ropa, sin repetir lo del día anterior.
function planTrip(trip) {
  const packed = new Set(); let prev = [];
  trip.days.forEach((d, i) => {
    const items = state.items.map((it) => (prev.includes(it.id) ? { ...it, lastWorn: Date.now() } : { ...it, lastWorn: undefined }));
    const occasion = trip.occasions[i % trip.occasions.length] || '';
    const o = suggest(items, d, sugOpts({ occasion, lat: trip.lat, prefer: packed, count: 1 })).outfits[0];
    const ids = o ? outfitItems(o).map((x) => x.id) : [];
    ids.forEach((id) => packed.add(id)); prev = ids;
    trip.outfits[d.date] = { itemIds: ids, occasion };
  });
}

function packingExtras(trip) {
  const n = trip.days.length, ds = trip.days;
  const list = [`Ropa interior (${n + 1})`, `Calcetines (${n + 1})`, 'Pijama', 'Neceser y cepillo de dientes', 'Cargador del móvil', 'Documentación / DNI'];
  if (ds.some((d) => d.rain >= 40)) list.push('Paraguas o chubasquero');
  if (ds.some((d) => d.uv >= 5 || d.tmax >= 25)) list.push('Gafas de sol', 'Protector solar');
  if (ds.some((d) => d.tmax >= 27)) list.push('Bañador', 'Sandalias');
  if (ds.some((d) => d.tmin <= 5)) list.push('Gorro, guantes y bufanda');
  if (n >= 5) list.push('Bolsa para la ropa sucia');
  if (trip.occasions.includes('deporte')) list.push('Ropa y zapatillas de deporte');
  return list;
}

function viewTrip(v, trip) {
  const m = byIdMap();
  const all = [...new Set(Object.values(trip.outfits).flatMap((o) => o.itemIds))].map((id) => m[id]).filter(Boolean);
  const extras = packingExtras(trip);
  const done = all.filter((i) => trip.checks[i.id]).length + extras.filter((x) => trip.checks[x]).length;
  const check = (key, label, img) => `<label class="switch"><span class="row">${img ? `<img src="${url(img)}" style="width:34px;height:44px;object-fit:contain;background:var(--soft)">` : ''}${esc(label)}</span><input type="checkbox" data-ck="${esc(key)}" ${trip.checks[key] ? 'checked' : ''}></label>`;
  v.innerHTML = `${modeSwitch()}
    <button class="ghost small" id="back">‹ Mis viajes</button>
    <h2 style="margin-top:12px">${esc(trip.place.name)}</h2>
    <p class="mute" style="margin-top:-8px">${fmtDate(trip.start)} – ${fmtDate(trip.end)}${trip.estimated ? ' · tiempo estimado (lo que hizo el año pasado esos días)' : ''}</p>
    <h3>La maleta · ${done}/${all.length + extras.length}</h3>
    <div class="card" style="padding:4px 14px">${all.map((i) => check(i.id, i.name, i.image)).join('')}${extras.map((x) => check(x, x)).join('')}</div>
    <h3>Looks de cada día</h3>
    ${trip.days.map((d) => { const its = (trip.outfits[d.date]?.itemIds || []).map((id) => m[id]).filter(Boolean); return `<div class="card wk">
      <b>${fmtDate(d.date)}</b> <span class="mute" style="font-size:12px">${describe(d.code)[1]} ${Math.round(d.tmin)}°/${Math.round(d.tmax)}° · ${esc(trip.outfits[d.date]?.occasion || '')}</span>
      ${its.length ? `<div class="wk-items">${its.map((x) => `<img src="${url(x.image)}" alt="${esc(x.name)}">`).join('')}</div>` : '<p class="mute">Sin look</p>'}
      <div class="row"><button class="ghost small" data-tpick="${d.date}">Elegir</button>${its.length ? `<button class="ghost small" data-ttry="${d.date}">Probar</button>` : ''}</div></div>`; }).join('')}
    <div class="row"><button class="ghost grow" id="regen">↻ Rehacer looks</button><button class="ghost" id="tdel">Borrar viaje</button></div>`;
  bindModeSwitch(v);
  const save = async () => { await saveTrips(); render(); };
  $('#back', v).onclick = () => { state.tripId = null; render(); };
  $$('[data-ck]', v).forEach((c) => (c.onchange = async () => { trip.checks[c.dataset.ck] = c.checked; await saveTrips(); const h = $$('h3', v)[0]; const n = Object.values(trip.checks).filter(Boolean).length; h.textContent = h.textContent.replace(/\d+\//, `${n}/`); }));
  $('#regen', v).onclick = () => { planTrip(trip); save(); };
  $('#tdel', v).onclick = () => { if (!confirm('¿Borrar este viaje?')) return; state.trips = state.trips.filter((t) => t !== trip); state.tripId = null; save(); };
  $$('[data-ttry]', v).forEach((b) => (b.onclick = () => tryOutfit(trip.outfits[b.dataset.ttry].itemIds.map((id) => m[id]).filter(Boolean))));
  $$('[data-tpick]', v).forEach((b) => (b.onclick = async () => {
    const date = b.dataset.tpick;
    const ids = await pickItems(`Look para ${fmtDate(date)}`, trip.outfits[date]?.itemIds || []);
    if (ids) { trip.outfits[date] = { ...(trip.outfits[date] || {}), itemIds: ids }; save(); }
  }));
}

// ---------- ARMARIO ----------
function viewArmario(v) {
  const q = state.search.toLowerCase();
  const list = state.items.filter((i) => (state.filter === 'all' || (state.filter === 'fav' ? i.favorite : state.filter === 'laundry' ? i.inLaundry : i.category === state.filter))
    && (!q || [i.name, i.color, i.brand, i.notes, ...(i.occasions || []), ...(i.seasons || [])].join(' ').toLowerCase().includes(q)));
  v.innerHTML = `<h2>Mi armario <span class="mute" style="font-size:16px">${state.items.length}</span></h2>
    <input type="search" id="s" placeholder="Buscar por nombre, color, ocasión…" value="${esc(state.search)}">
    <div class="chips" style="margin:10px 0 14px">${[['all', 'Todo'], ...Object.entries(CATS), ['fav', '♥ Favoritas'], ['laundry', 'En la lavadora']].map(([k, n]) => `<button class="chip ${state.filter === k ? 'on' : ''}" data-f="${k}">${n}</button>`).join('')}</div>
    ${list.length ? `<div class="grid">${list.map((i) => `<div class="tile ${i.inLaundry ? 'dim' : ''}" data-id="${i.id}"><img src="${url(i.image)}" loading="lazy" alt=""><span class="tag">${esc(i.name)}</span>${i.favorite ? '<span class="fav">♥</span>' : ''}</div>`).join('')}</div>`
      : `<div class="empty"><b>${state.items.length ? 'Nada por aquí' : 'Tu armario está vacío'}</b>Pulsa + para hacer una foto a una prenda. Quitaré el fondo automáticamente.</div>`}
    <button class="fab" id="add" aria-label="Añadir prenda">+</button>`;
  $('#s', v).oninput = (e) => { state.search = e.target.value; const pos = e.target.selectionStart; render(); const s = $('#s'); s.focus(); s.setSelectionRange(pos, pos); };
  $$('[data-f]', v).forEach((b) => (b.onclick = () => { state.filter = b.dataset.f; render(); }));
  $$('.tile', v).forEach((t) => (t.onclick = () => editItem(state.items.find((i) => i.id === t.dataset.id))));
  $('#add', v).onclick = addItem;
}

function addItem() {
  openSheet(`<h2>Nueva prenda</h2><p class="mute">Ponla sobre un fondo liso y con buena luz para un recorte perfecto.</p>
    <div class="row"><button class="btn grow" id="cam">📷 Hacer foto</button><button class="ghost grow" id="gal">Galería</button></div>`, (b) => {
    const go = async (cap) => { const f = await pickFile(cap); if (f) newItemFromFile(f); };
    $('#cam', b).onclick = () => go(true); $('#gal', b).onclick = () => go(false);
  });
}

async function newItemFromFile(file) {
  const original = await resize(file, 1280);
  const item = { id: uid(), name: '', category: 'top', color: '', seasons: [], occasions: ['casual'], comfort: 4, warmth: 2, rain: false, favorite: false, notes: '', brand: '', image: original, original, wears: 0, created: Date.now(), isNew: true };
  editItem(item, state.settings.autoBg);
}

function scaleHTML(name, val, left, right) {
  return `<div class="scale" data-scale="${name}">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="${n === val ? 'on' : ''}" data-v="${n}">${n}</button>`).join('')}</div>
    <div class="scale-legend"><span>${left}</span><span>${right}</span></div>`;
}

function editItem(item, autoRemove = false) {
  const it = { ...item, seasons: [...(item.seasons || [])], occasions: [...(item.occasions || [])] };
  const swatch = ([n, c]) => `<button type="button" class="sw ${it.color === n ? 'on' : ''}" data-c="${n}" title="${n}" style="background:${c}"></button>`;
  openSheet(`
    <div class="row between"><h2 style="margin:0">${it.isNew ? 'Nueva prenda' : 'Editar prenda'}</h2><button class="ghost small" id="x">✕</button></div>
    <div class="preview" style="margin-top:12px"><img id="pimg" src="${url(it.image)}"></div>
    <div class="row" style="margin-top:8px"><button class="ghost small grow" id="rb">✂ Quitar fondo</button><button class="ghost small grow" id="orig">Ver original</button><button class="ghost small grow" id="newpic">Otra foto</button></div>
    <label class="f">Nombre</label><input type="text" id="name" value="${esc(it.name)}" placeholder="Camisa blanca de lino">
    <label class="f">Tipo</label><select id="cat">${Object.entries(CATS).map(([k, n]) => `<option value="${k}" ${it.category === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <label class="f">Color principal</label><div class="swatches">${COLORS.map(swatch).join('')}</div>
    <label class="f">Época del año</label><div class="chips">${SEASONS.map((s) => `<button type="button" class="chip ${it.seasons.includes(s) ? 'on' : ''}" data-season="${s}">${s}</button>`).join('')}</div>
    <label class="f">Ocasión</label><div class="chips">${OCCASIONS.map((s) => `<button type="button" class="chip ${it.occasions.includes(s) ? 'on' : ''}" data-occ="${s}">${s}</button>`).join('')}</div>
    <label class="f">Abrigo (cuánto calor da)</label>${scaleHTML('warmth', it.warmth, 'Fresquito', 'Muy calentito')}
    <label class="f">Comodidad</label>${scaleHTML('comfort', it.comfort, 'Incómoda', 'Como un pijama')}
    <div class="switch"><span>Apta para lluvia</span><input type="checkbox" id="rain" ${it.rain ? 'checked' : ''}></div>
    <div class="switch"><span>♥ Favorita</span><input type="checkbox" id="fav" ${it.favorite ? 'checked' : ''}></div>
    <div class="switch"><span>En la lavadora (no proponer)</span><input type="checkbox" id="laundry" ${it.inLaundry ? 'checked' : ''}></div>
    <label class="f">Marca / talla</label><input type="text" id="brand" value="${esc(it.brand)}" placeholder="Zara · M">
    <label class="f">Notas</label><textarea id="notes" placeholder="Planchar antes, combina con…">${esc(it.notes)}</textarea>
    ${it.isNew ? '' : `<p class="mute" style="font-size:12px">Puesta ${it.wears || 0} veces${it.lastWorn ? ' · última: ' + fmtDate(it.lastWorn) : ''}</p>`}
    <div class="row" style="margin-top:16px">${it.isNew ? '' : '<button class="ghost" id="del">Borrar</button><button class="ghost" id="try">Probar</button><button class="ghost" id="comb">Combinar</button>'}<button class="btn grow" id="ok">Guardar</button></div>`, (b) => {
    const img = $('#pimg', b);
    const setImg = (blob) => { it.image = blob; img.src = url(blob); };
    const busy = (msg) => { let o = $('.busy', b); if (!msg) return o?.remove(); if (!o) { o = document.createElement('div'); o.className = 'busy'; $('.preview', b).append(o); } o.textContent = msg; };
    const runBg = async () => {
      busy('Preparando…');
      try { const cut = await removeBackground(it.original || it.image, busy); setImg(cut); if (!it.color || it.isNew) { it.color = await dominantColor(cut); $$('.sw', b).forEach((s) => s.classList.toggle('on', s.dataset.c === it.color)); } }
      catch (e) { console.error(e); toast('No se pudo quitar el fondo (¿sin conexión la primera vez?)'); }
      busy();
    };
    $('#rb', b).onclick = runBg;
    $('#orig', b).onclick = () => { if (it.original) setImg(img.src === url(it.original) ? it._cut || it.image : (it._cut = it.image, it.original)); };
    $('#newpic', b).onclick = async () => { const f = await pickFile(false); if (!f) return; it.original = await resize(f, 1280); setImg(it.original); runBg(); };
    $('#x', b).onclick = closeSheet;
    $$('[data-c]', b).forEach((s) => (s.onclick = () => { it.color = s.dataset.c; $$('.sw', b).forEach((x) => x.classList.toggle('on', x === s)); }));
    $$('[data-season]', b).forEach((c) => (c.onclick = () => { const s = c.dataset.season; it.seasons = it.seasons.includes(s) ? it.seasons.filter((x) => x !== s) : [...it.seasons, s]; c.classList.toggle('on'); }));
    $$('[data-occ]', b).forEach((c) => (c.onclick = () => { const s = c.dataset.occ; it.occasions = it.occasions.includes(s) ? it.occasions.filter((x) => x !== s) : [...it.occasions, s]; c.classList.toggle('on'); }));
    $$('[data-scale]', b).forEach((sc) => $$('button', sc).forEach((btn) => (btn.onclick = () => { it[sc.dataset.scale] = +btn.dataset.v; $$('button', sc).forEach((x) => x.classList.toggle('on', x === btn)); })));
    $('#ok', b).onclick = async () => {
      it.name = $('#name', b).value.trim() || CATS[$('#cat', b).value];
      it.category = $('#cat', b).value; it.rain = $('#rain', b).checked; it.favorite = $('#fav', b).checked; it.inLaundry = $('#laundry', b).checked;
      it.brand = $('#brand', b).value.trim(); it.notes = $('#notes', b).value.trim();
      if (img.src === url(it.original) && it._cut) it.image = it._cut;
      if (!it.color) it.color = await dominantColor(it.image);
      delete it.isNew; delete it._cut;
      await db.put('items', it); await reload(); closeSheet(); makeSuggestions(); render(); toast('Prenda guardada');
    };
    if ($('#del', b)) $('#del', b).onclick = async () => { if (!confirm('¿Borrar esta prenda?')) return; await db.del('items', it.id); await reload(); closeSheet(); makeSuggestions(); render(); };
    if ($('#try', b)) $('#try', b).onclick = () => { closeSheet(); tryOutfit([it]); };
    if ($('#comb', b)) $('#comb', b).onclick = () => matchItem(it);
    if (autoRemove) runBg();
  });
}

// ---------- PROBADOR ----------
let pendingTry = null;
function tryOutfit(items) { pendingTry = items; go('probador'); }

async function viewProbador(v) {
  const me = await db.getKV('mePhoto');
  if (!me) {
    v.innerHTML = `<h2>Probador</h2><div class="empty"><b>Sube una foto tuya</b>De cuerpo entero, de frente, con ropa ajustada y fondo liso. Colocaré las prendas sobre tu cuerpo automáticamente.<br><br>
      <button class="btn" id="cam">📷 Hacer foto</button> <button class="ghost" id="gal">Galería</button></div>`;
    const set = async (cap) => { const f = await pickFile(cap); if (!f) return; await db.setKV('mePhoto', await resize(f, 1600)); render(); };
    $('#cam', v).onclick = () => set(true); $('#gal', v).onclick = () => set(false);
    return;
  }
  v.innerHTML = `<div class="row between"><h2 style="margin:0">Probador</h2><button class="ghost small" id="chg">Cambiar mi foto</button></div>
    <p class="mute" style="font-size:13px;margin:6px 0 10px" id="hint">Detectando tu postura…</p>
    <div class="stage"><canvas id="cv"></canvas></div>
    <div class="row" style="margin-top:8px">
      <button class="ghost small" data-n="s:0.95">−</button><button class="ghost small" data-n="s:1.05">+</button>
      <button class="ghost small" data-n="r:-0.05">⟲</button><button class="ghost small" data-n="r:0.05">⟳</button>
      <button class="ghost small" data-n="y:-8">↑</button><button class="ghost small" data-n="y:8">↓</button>
      <button class="ghost small" id="rm">Quitar</button><span class="grow"></span><button class="ghost small" id="clr">Vaciar</button></div>
    <label class="f">Naturalidad (sombras y arrugas de tu foto)</label><input type="range" id="shade" min="0" max="100" value="55">
    <div class="chips" style="margin-top:10px">${Object.entries(CATS).map(([k, n]) => `<button class="chip" data-pc="${k}">${n}</button>`).join('')}</div>
    <div class="strip" id="strip"></div>
    <div class="row" style="margin-top:8px"><button class="ghost grow" id="saveLook">Guardar look</button><button class="ghost grow" id="wearIt">Me lo pongo</button><button class="btn grow" id="share">Guardar imagen</button></div>`;
  const t = new TryOn($('#cv', v)); state.tryon = t;
  const ok = await t.setPerson(me);
  $('#hint', v).textContent = ok ? 'Toca una prenda para añadirla. Arrastra para mover, pellizca para escalar y girar.' : 'No detecté bien tu cuerpo: coloca las prendas a mano (arrastra y pellizca).';
  let cat = 'top';
  const strip = () => {
    const items = state.items.filter((i) => i.category === cat);
    const on = new Set(t.layers.map((l) => l.item.id));
    $('#strip', v).innerHTML = items.length ? items.map((i) => `<div class="tile ${on.has(i.id) ? 'sel' : ''}" data-id="${i.id}"><img src="${url(i.image)}"></div>`).join('') : '<p class="mute">No tienes prendas de este tipo.</p>';
    $$('#strip .tile', v).forEach((el) => (el.onclick = async () => { const it = state.items.find((i) => i.id === el.dataset.id); on.has(it.id) ? t.remove(it.id) : await t.add(it); strip(); }));
    $$('[data-pc]', v).forEach((c) => c.classList.toggle('on', c.dataset.pc === cat));
  };
  $$('[data-pc]', v).forEach((c) => (c.onclick = () => { cat = c.dataset.pc; strip(); }));
  t.onSelect = (l) => { if (l) { cat = l.item.category; strip(); } };
  $$('[data-n]', v).forEach((b) => (b.onclick = () => { const [p, a] = b.dataset.n.split(':'); if (!t.sel) return toast('Toca primero una prenda'); if (p === 's') { t.sel.s *= +a; t.draw(); } else t.nudge(p, +a); }));
  $('#rm', v).onclick = () => { if (t.sel) { t.remove(t.sel.item.id); strip(); } };
  $('#clr', v).onclick = () => { t.clear(); strip(); };
  $('#shade', v).oninput = (e) => { t.shading = e.target.value / 100; t.draw(); };
  $('#chg', v).onclick = async () => { const f = await pickFile(false); if (!f) return; await db.setKV('mePhoto', await resize(f, 1600)); render(); };
  const current = () => t.layers.map((l) => l.item);
  $('#saveLook', v).onclick = () => current().length ? saveOutfit(current()) : toast('Añade alguna prenda');
  $('#wearIt', v).onclick = () => current().length ? wear(current()) : toast('Añade alguna prenda');
  $('#share', v).onclick = async () => {
    const blob = await t.exportBlob(); const file = new File([blob], 'mi-look.jpg', { type: 'image/jpeg' });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Mi look' }); } catch {} }
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'mi-look.jpg'; a.click(); }
  };
  if (pendingTry) { for (const it of pendingTry) await t.add(it); pendingTry = null; cat = t.layers[0]?.item.category || 'top'; }
  strip();
}

// ---------- LOOKS (guardados, historial y estadísticas) ----------
function viewLooks(v) {
  const byId = Object.fromEntries(state.items.map((i) => [i.id, i]));
  const resolve = (ids) => ids.map((id) => byId[id]).filter(Boolean);
  const never = state.items.filter((i) => !i.wears);
  const top = [...state.items].sort((a, b) => (b.wears || 0) - (a.wears || 0)).slice(0, 5).filter((i) => i.wears);
  v.innerHTML = `<h2>Mis looks</h2>
    <h3>Looks preparados para cada ocasión</h3>
    <div class="chips">${OCCASIONS.map((o) => `<button class="chip ${state.readyOcc === o ? 'on' : ''}" data-ro="${o}">${o}</button>`).join('')}</div>
    <div id="ready" style="margin-top:10px"></div>
    <h3>Guardados</h3>
    <div class="row"><button class="btn" id="mk">+ Crear look</button></div>
    ${state.outfits.length ? state.outfits.map((o) => `<div class="outfit" style="margin-top:12px">${outfitBoard(resolve(o.itemIds))}
      <div class="meta"><span class="grow"><b style="color:var(--fg)">${esc(o.name)}</b></span><button class="ghost small" data-t="${o.id}">Probar</button><button class="ghost small" data-d="${o.id}">Borrar</button><button class="btn small" data-w="${o.id}">Me lo pongo</button></div></div>`).join('')
      : '<p class="mute">Aún no has guardado ningún look.</p>'}
    <h3>Estadísticas</h3>
    <div class="stats"><div><b>${state.items.length}</b>prendas</div><div><b>${state.history.length}</b>días vestidos</div><div><b>${never.length}</b>sin estrenar</div></div>
    ${top.length ? `<h3>Las que más te pones</h3><div class="strip">${top.map((i) => `<div class="tile"><img src="${url(i.image)}"><span class="tag">${i.wears}×</span></div>`).join('')}</div>` : ''}
    ${never.length ? `<h3>Olvidadas en el armario</h3><div class="strip">${never.slice(0, 12).map((i) => `<div class="tile"><img src="${url(i.image)}"></div>`).join('')}</div>` : ''}
    <h3>Historial</h3>
    ${state.history.length ? state.history.slice(0, 40).map((h) => `<div class="hist"><span style="width:90px;font-size:12px">${fmtDate(h.date)}${h.weather ? `<br><span class="mute">${describe(h.weather.code)[1]} ${h.weather.t}°</span>` : ''}</span><div class="mini">${resolve(h.itemIds).map((i) => `<img src="${url(i.image)}">`).join('')}</div><span class="grow"></span><button class="ghost small" data-hd="${h.id}">✕</button></div>`).join('') : '<p class="mute">Pulsa «Me lo pongo» y aquí verás qué llevaste cada día.</p>'}`;
  const find = (id) => state.outfits.find((o) => o.id === id);
  $('#mk', v).onclick = buildOutfit;
  renderReady(v);
  $$('[data-ro]', v).forEach((b) => (b.onclick = () => { state.readyOcc = b.dataset.ro; state.ready = null; render(); }));
  $$('[data-t]', v).forEach((b) => (b.onclick = () => tryOutfit(resolve(find(b.dataset.t).itemIds))));
  $$('[data-w]', v).forEach((b) => (b.onclick = () => wear(resolve(find(b.dataset.w).itemIds)).then(render)));
  $$('[data-d]', v).forEach((b) => (b.onclick = async () => { if (!confirm('¿Borrar este look?')) return; await db.del('outfits', b.dataset.d); await reload(); render(); }));
  $$('[data-hd]', v).forEach((b) => (b.onclick = async () => { await db.del('history', b.dataset.hd); await reload(); render(); }));
}

async function buildOutfit() {
  const r = await pickItems('Nuevo look', [], true);
  if (!r) return;
  await saveOutfit(state.items.filter((i) => r.ids.includes(i.id)), r.name || undefined);
  render();
}

// ---------- AJUSTES ----------
// Aspecto: claro (por defecto), oscuro o el del móvil. Se guarda en localStorage para aplicarlo antes de pintar.
const theme = () => localStorage.getItem('edna-theme') || 'claro';
function setTheme(t) {
  localStorage.setItem('edna-theme', t);
  document.documentElement.dataset.theme = t;
  const dark = t === 'oscuro' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]').content = dark ? '#000000' : '#ffffff';
}
setTheme(theme());

function viewAjustes(v) {
  const s = state.settings;
  const sens = [[-1, 'Calurosa'], [0, 'Normal'], [1, 'Friolera'], [2, 'Muy friolera']];
  v.innerHTML = `<h2>Ajustes</h2>
    <label class="f">¿Cómo sientes la temperatura?</label>
    <div class="scale">${sens.map(([k, n]) => `<button class="${s.sensitivity === k ? 'on' : ''}" data-s="${k}">${n}</button>`).join('')}</div>
    <label class="f">Aspecto</label>
    <div class="scale">${[['claro', 'Claro'], ['oscuro', 'Oscuro'], ['auto', 'Como el móvil']].map(([k, n]) => `<button class="${theme() === k ? 'on' : ''}" data-th="${k}">${n}</button>`).join('')}</div>
    <div class="switch" style="margin-top:10px"><span>Priorizar comodidad en las propuestas</span><input type="checkbox" id="cf" ${s.comfortFirst ? 'checked' : ''}></div>
    <div class="switch"><span>Quitar el fondo automáticamente</span><input type="checkbox" id="ab" ${s.autoBg ? 'checked' : ''}></div>
    <div class="switch"><span>Ciudad: <b>${esc(s.location?.name || '—')}</b></span><button class="ghost small" id="city">Cambiar</button></div>
    <div class="switch"><span>Mi foto del probador</span><button class="ghost small" id="me">Borrar foto</button></div>
    <h3>Copia de seguridad</h3>
    <p class="mute" style="font-size:13px">Todo se guarda solo en este móvil. Exporta una copia para no perder tu armario o pasarlo a otro dispositivo.</p>
    <div class="row"><button class="ghost grow" id="exp">Exportar</button><button class="ghost grow" id="imp">Importar</button></div>
    <h3>Instalar en el móvil</h3>
    <p class="mute" style="font-size:13px"><b>iPhone:</b> abre en Safari → botón Compartir → «Añadir a pantalla de inicio».<br><b>Android:</b> abre en Chrome → menú ⋮ → «Instalar aplicación».</p>
    <p class="mute" style="font-size:12px;margin-top:30px">Edna Moda · tiempo de Open-Meteo · recorte con IA en el dispositivo</p>`;
  $$('[data-s]', v).forEach((b) => (b.onclick = async () => { s.sensitivity = +b.dataset.s; await saveSettings(); makeSuggestions(); render(); }));
  $$('[data-th]', v).forEach((b) => (b.onclick = () => { setTheme(b.dataset.th); render(); }));
  $('#cf', v).onchange = async (e) => { s.comfortFirst = e.target.checked; await saveSettings(); makeSuggestions(); };
  $('#ab', v).onchange = async (e) => { s.autoBg = e.target.checked; await saveSettings(); };
  $('#city', v).onclick = cityPicker;
  $('#me', v).onclick = async () => { await db.setKV('mePhoto', undefined); toast('Foto borrada'); };
  $('#exp', v).onclick = async () => { toast('Preparando copia…'); const blob = await exportAll(); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `edna-moda-${new Date().toISOString().slice(0, 10)}.json`; a.click(); };
  $('#imp', v).onclick = () => { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json,.json'; inp.onchange = async () => { try { await importAll(inp.files[0]); await reload(); state.settings = { ...state.settings, ...(await db.getKV('settings')) }; toast('Copia importada'); render(); } catch { toast('Archivo no válido'); } }; inp.click(); };
}

// ---------- Instalación y arranque ----------
let deferredPrompt;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; $('#installBtn').hidden = false; });
$('#installBtn').onclick = async () => { deferredPrompt?.prompt(); deferredPrompt = null; $('#installBtn').hidden = true; };
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

(async function start() {
  persist();
  state.settings = { ...state.settings, ...((await db.getKV('settings')) || {}) };
  state.plan = (await db.getKV('plan')) || {};
  state.trips = (await db.getKV('trips')) || [];
  await reload();
  render();
  if (state.settings.location) { await loadWeather(); makeSuggestions(); if (state.tab === 'hoy') render(); }
})();
