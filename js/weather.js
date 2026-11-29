// Tiempo con Open-Meteo (gratis, sin clave). https://open-meteo.com
const CODES = {
  0: ['Despejado', '☀'], 1: ['Casi despejado', '🌤'], 2: ['Parcialmente nublado', '⛅'], 3: ['Nublado', '☁'],
  45: ['Niebla', '🌫'], 48: ['Niebla', '🌫'],
  51: ['Llovizna', '🌦'], 53: ['Llovizna', '🌦'], 55: ['Llovizna intensa', '🌧'], 56: ['Llovizna helada', '🌧'], 57: ['Llovizna helada', '🌧'],
  61: ['Lluvia débil', '🌧'], 63: ['Lluvia', '🌧'], 65: ['Lluvia fuerte', '🌧'], 66: ['Lluvia helada', '🌧'], 67: ['Lluvia helada', '🌧'],
  71: ['Nieve débil', '🌨'], 73: ['Nieve', '🌨'], 75: ['Nieve fuerte', '❄'], 77: ['Granizo fino', '🌨'],
  80: ['Chubascos', '🌦'], 81: ['Chubascos', '🌧'], 82: ['Chubascos fuertes', '⛈'], 85: ['Chubascos de nieve', '🌨'], 86: ['Chubascos de nieve', '🌨'],
  95: ['Tormenta', '⛈'], 96: ['Tormenta con granizo', '⛈'], 99: ['Tormenta con granizo', '⛈'],
};
export const describe = (code) => CODES[code] || ['—', '·'];

export async function searchCity(q) {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=6&language=es&name=${encodeURIComponent(q)}`);
  const j = await r.json();
  return (j.results || []).map((c) => ({ name: c.name, admin: [c.admin1, c.country].filter(Boolean).join(', '), lat: c.latitude, lon: c.longitude }));
}

export function geolocate() {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('Sin geolocalización'));
    navigator.geolocation.getCurrentPosition(
      (p) => res({ name: 'Mi ubicación', admin: '', lat: p.coords.latitude, lon: p.coords.longitude }),
      rej, { timeout: 10000, maximumAge: 3600000 });
  });
}

export async function forecast(loc) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}`
    + '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,relative_humidity_2m'
    + '&daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_probability_max,wind_speed_10m_max,uv_index_max'
    + '&timezone=auto&forecast_days=7';
  const j = await (await fetch(url)).json();
  const d = j.daily;
  const days = d.time.map((t, i) => ({
    date: t, code: d.weather_code[i], tmax: d.temperature_2m_max[i], tmin: d.temperature_2m_min[i],
    fmax: d.apparent_temperature_max[i], fmin: d.apparent_temperature_min[i],
    rain: d.precipitation_probability_max[i] ?? 0, wind: d.wind_speed_10m_max[i], uv: d.uv_index_max[i],
  }));
  const c = j.current;
  return { current: { temp: c.temperature_2m, feels: c.apparent_temperature, code: c.weather_code, wind: c.wind_speed_10m, hum: c.relative_humidity_2m }, days, lat: loc.lat };
}

// Tiempo para un viaje. Si las fechas están a menos de 16 días usa la previsión;
// si no, usa lo que hizo esas mismas fechas el año pasado como referencia.
export async function tripWeather(loc, start, end) {
  const iso = (d) => d.toISOString().slice(0, 10);
  const limit = new Date(); limit.setDate(limit.getDate() + 15);
  const useForecast = new Date(end) <= limit;
  let s = start, e = end;
  if (!useForecast) {
    const shift = (x) => { const d = new Date(x); d.setFullYear(d.getFullYear() - 1); return iso(d); };
    s = shift(start); e = shift(end);
  }
  const base = useForecast ? 'https://api.open-meteo.com/v1/forecast' : 'https://archive-api.open-meteo.com/v1/archive';
  const daily = 'weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,wind_speed_10m_max,'
    + (useForecast ? 'precipitation_probability_max,uv_index_max' : 'precipitation_sum');
  const j = await (await fetch(`${base}?latitude=${loc.lat}&longitude=${loc.lon}&start_date=${s}&end_date=${e}&daily=${daily}&timezone=auto`)).json();
  const d = j.daily;
  if (!d) throw new Error(j.reason || 'Sin datos');
  const days = d.time.map((t, i) => {
    const real = new Date(t); if (!useForecast) real.setFullYear(real.getFullYear() + 1);
    return {
      date: iso(real), code: d.weather_code[i], tmax: d.temperature_2m_max[i], tmin: d.temperature_2m_min[i],
      fmax: d.apparent_temperature_max[i], fmin: d.apparent_temperature_min[i], wind: d.wind_speed_10m_max[i],
      rain: useForecast ? d.precipitation_probability_max[i] ?? 0 : (d.precipitation_sum[i] > 1 ? 70 : 10),
      uv: useForecast ? d.uv_index_max[i] : 0,
    };
  });
  return { days, estimated: !useForecast, lat: loc.lat };
}

// Estación según fecha y hemisferio.
export function seasonFor(dateStr, lat = 40) {
  const m = new Date(dateStr).getMonth(); // 0-11
  let s = m <= 1 || m === 11 ? 'invierno' : m <= 4 ? 'primavera' : m <= 7 ? 'verano' : 'otoño';
  if (lat < 0) s = { invierno: 'verano', verano: 'invierno', primavera: 'otoño', 'otoño': 'primavera' }[s];
  return s;
}
