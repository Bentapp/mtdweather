// ── State ────────────────────────────────────────────────────────────────────

let unitMode = 'imperial'; // 'imperial' | 'metric'
let rawData  = null;
let chart1   = null;
let chart2   = null;

// ── Unit conversions (raw storage: °C, m/s) ──────────────────────────────────

const toF   = c  => c  * 9 / 5 + 32;
const toMph = ms => ms * 2.23694;
const toKph = ms => ms * 3.6;

function cvtTemp(c) {
  if (c == null) return null;
  const v = unitMode === 'imperial' ? toF(c) : c;
  return Math.round(v * 10) / 10;
}

function cvtWind(ms) {
  if (ms == null) return null;
  const v = unitMode === 'imperial' ? toMph(ms) : toKph(ms);
  return Math.round(v * 10) / 10;
}

function degreesToCardinal(deg) {
  if (deg == null) return '—';
  const dirs = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
  return dirs[Math.round(deg / 22.5) % 16];
}

// ── Time formatting ───────────────────────────────────────────────────────────

const TZ = 'America/Los_Angeles';

function fmtTime(date) {
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ,
  });
}

function fmtLastUpdate(date) {
  const opts = {
    month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
    hour12: false, timeZone: TZ,
  };
  const tz = date.toLocaleTimeString('en-US', { timeZoneName: 'short', timeZone: TZ })
    .split(' ').pop();
  return `Last update: ${date.toLocaleString('en-US', opts)} ${tz}`;
}

// ── Data fetching & parsing ───────────────────────────────────────────────────

async function fetchData() {
  const res = await fetch('/api/weather');
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return parseResponse(await res.json());
}

function parseResponse(json) {
  const station = json.STATION?.[0];
  if (!station) throw new Error('No station data in response');

  const obs = station.OBSERVATIONS;
  const times = (obs.date_time || []).map(t => new Date(t));

  // Field names end in _set_1 or _set_1d — find whichever exists
  const find = prefix => obs[Object.keys(obs).find(k => k.startsWith(prefix))] || [];

  const temps    = find('air_temp');
  const humidity = find('relative_humidity');
  const wSpeed   = find('wind_speed');
  const wDir     = find('wind_direction');
  const wGust    = find('wind_gust');

  return times.map((time, i) => ({
    time,
    temp:      temps[i]    ?? null,
    humidity:  humidity[i] ?? null,
    windSpeed: wSpeed[i]   ?? null,
    windDir:   wDir[i]     ?? null,
    windGust:  wGust[i]    ?? null,
  }));
}

// ── Cards ─────────────────────────────────────────────────────────────────────

function updateCards(data) {
  const latest = [...data].reverse().find(d => d.temp != null) || data[data.length - 1];
  if (!latest) return;

  document.getElementById('val-temp').textContent =
    latest.temp != null ? cvtTemp(latest.temp) : '—';
  document.getElementById('val-humidity').textContent =
    latest.humidity != null ? Math.round(latest.humidity) : '—';
  document.getElementById('val-windspeed').textContent =
    latest.windSpeed != null ? cvtWind(latest.windSpeed) : '—';
  document.getElementById('val-windgust').textContent =
    latest.windGust != null ? cvtWind(latest.windGust) : '—';
  document.getElementById('val-winddir').textContent =
    degreesToCardinal(latest.windDir);
  document.getElementById('val-winddir-deg').textContent =
    latest.windDir != null ? `${Math.round(latest.windDir)}°` : '';

  document.getElementById('unit-temp').textContent = unitMode === 'imperial' ? '°F' : '°C';
  document.getElementById('unit-wind').textContent = unitMode === 'imperial' ? 'mph' : 'km/h';
  document.getElementById('unit-gust').textContent = unitMode === 'imperial' ? 'mph' : 'km/h';

  document.getElementById('last-update').textContent = fmtLastUpdate(latest.time);
}

// ── Chart helpers ─────────────────────────────────────────────────────────────

function buildLabels(data) {
  return data.map(d => fmtTime(d.time));
}

// Insert null before any point where direction wraps through 0/360
function dirWithBreaks(data) {
  return data.map((d, i) => {
    if (d.windDir == null) return null;
    if (i > 0 && data[i - 1].windDir != null) {
      if (Math.abs(d.windDir - data[i - 1].windDir) > 180) return null;
    }
    return d.windDir;
  });
}

// Hash mark at every clock-hour boundary; label text only at even hours
function xTickCallback(val, index, ticks) {
  const label     = ticks[index]?.label;
  if (!label) return null;

  const prevLabel = index > 0 ? (ticks[index - 1]?.label ?? '') : '';
  const currHour  = label.split(':')[0];
  const prevHour  = prevLabel.split(':')[0];

  // Not a new hour → hide tick entirely
  if (currHour === prevHour) return null;

  // New hour: show hash mark; only print label text every 2 hours
  const h = parseInt(currHour, 10);
  return h % 2 === 0 ? label : '';
}

const baseScaleX = {
  grid: { color: '#eeede9' },
  ticks: {
    font: { size: 11, family: 'Inter' },
    color: '#7a7a76',
    maxRotation: 0,
    callback: xTickCallback,
  },
};

const legendOpts = {
  position: 'top',
  align: 'center',
  labels: {
    boxWidth: 14,
    boxHeight: 2,
    font: { size: 11, family: 'Inter' },
    padding: 18,
    color: '#1b1b1b',
  },
};

// ── Graph 1: Temperature + Humidity ──────────────────────────────────────────

function buildChart1(data) {
  const labels   = buildLabels(data);
  const tUnit    = unitMode === 'imperial' ? '°F' : '°C';

  const cfg = {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: `Temperature (${tUnit})`,
          data: data.map(d => cvtTemp(d.temp)),
          borderColor: '#b83228',
          backgroundColor: 'transparent',
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0.3,
          yAxisID: 'yTemp',
          spanGaps: true,
        },
        {
          label: 'Humidity (%)',
          data: data.map(d => d.humidity != null ? Math.round(d.humidity) : null),
          borderColor: '#4a7fc1',
          backgroundColor: 'transparent',
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0.3,
          yAxisID: 'yHum',
          spanGaps: true,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: legendOpts },
      scales: {
        x: baseScaleX,
        yTemp: {
          type: 'linear',
          position: 'left',
          grid: { color: '#eeede9' },
          title: {
            display: true,
            text: `Temperature (${tUnit})`,
            font: { size: 11, family: 'Inter' },
            color: '#b83228',
            padding: { bottom: 6 },
          },
          ticks: { font: { size: 11, family: 'Inter' }, color: '#b83228' },
        },
        yHum: {
          type: 'linear',
          position: 'right',
          min: 0,
          max: 100,
          grid: { drawOnChartArea: false },
          title: {
            display: true,
            text: 'Humidity (%)',
            font: { size: 11, family: 'Inter' },
            color: '#4a7fc1',
            padding: { bottom: 6 },
          },
          ticks: { font: { size: 11, family: 'Inter' }, color: '#4a7fc1' },
        },
      },
    },
  };

  if (chart1) chart1.destroy();
  chart1 = new Chart(document.getElementById('chart-temp-humidity'), cfg);
}

// ── Graph 2: Wind Speed + Gust + Direction ────────────────────────────────────

function buildChart2(data) {
  const labels  = buildLabels(data);
  const wUnit   = unitMode === 'imperial' ? 'mph' : 'km/h';
  const dirData = dirWithBreaks(data);

  const cfg = {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: `Wind Speed (${wUnit})`,
          data: data.map(d => cvtWind(d.windSpeed)),
          borderColor: '#2c5d9e',
          backgroundColor: 'transparent',
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0.3,
          yAxisID: 'yWind',
          spanGaps: true,
        },
        {
          label: `Wind Gust (${wUnit})`,
          data: data.map(d => cvtWind(d.windGust)),
          borderColor: '#2c7a4e',
          backgroundColor: 'transparent',
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0.3,
          yAxisID: 'yWind',
          spanGaps: true,
        },
        {
          label: 'Wind Direction',
          data: dirData,
          borderColor: '#c26910',
          backgroundColor: 'transparent',
          borderWidth: 1.5,
          borderDash: [5, 4],
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0,
          yAxisID: 'yDir',
          spanGaps: false,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: legendOpts },
      scales: {
        x: baseScaleX,
        yWind: {
          type: 'linear',
          position: 'left',
          min: 0,
          grid: { color: '#eeede9' },
          title: {
            display: true,
            text: `Wind Speed (${wUnit})`,
            font: { size: 11, family: 'Inter' },
            color: '#2c5d9e',
            padding: { bottom: 6 },
          },
          ticks: { font: { size: 11, family: 'Inter' }, color: '#2c5d9e' },
        },
        yDir: {
          type: 'linear',
          position: 'right',
          min: 0,
          max: 360,
          grid: { drawOnChartArea: false },
          title: {
            display: true,
            text: 'Wind Direction',
            font: { size: 11, family: 'Inter' },
            color: '#c26910',
            padding: { bottom: 6 },
          },
          afterBuildTicks(axis) {
            axis.ticks = [0, 45, 90, 135, 180, 225, 270, 315, 360].map(v => ({ value: v }));
          },
          ticks: {
            font: { size: 11, family: 'Inter' },
            color: '#c26910',
            callback: v => ({ 0:'N', 45:'NE', 90:'E', 135:'SE', 180:'S', 225:'SW', 270:'W', 315:'NW', 360:'N' }[v] ?? ''),
          },
        },
      },
    },
  };

  if (chart2) chart2.destroy();
  chart2 = new Chart(document.getElementById('chart-wind'), cfg);
}

// ── Render ────────────────────────────────────────────────────────────────────

function render(data) {
  rawData = data;
  updateCards(data);
  buildChart1(data);
  buildChart2(data);
}

// ── Refresh cycle ─────────────────────────────────────────────────────────────

async function refresh() {
  try {
    const data = await fetchData();
    render(data);
  } catch (err) {
    console.error('Weather fetch failed:', err);
    document.getElementById('last-update').textContent = 'Update failed — retrying';
  }
}

// ── Unit toggle ───────────────────────────────────────────────────────────────

document.getElementById('btn-imperial').addEventListener('click', () => {
  if (unitMode === 'imperial') return;
  unitMode = 'imperial';
  document.getElementById('btn-imperial').classList.add('active');
  document.getElementById('btn-metric').classList.remove('active');
  if (rawData) render(rawData);
});

document.getElementById('btn-metric').addEventListener('click', () => {
  if (unitMode === 'metric') return;
  unitMode = 'metric';
  document.getElementById('btn-metric').classList.add('active');
  document.getElementById('btn-imperial').classList.remove('active');
  if (rawData) render(rawData);
});

// ── Boot ──────────────────────────────────────────────────────────────────────

refresh();
setInterval(refresh, 15 * 60 * 1000);
