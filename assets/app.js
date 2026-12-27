/* Desert Signal — static observatory. SPDX-License-Identifier: GPL-3.0-only */
import {
    feedURL, validateFeed, number, coordinate, weatherDescription, windDirection, localTime,
    localDate, localStamp, utcStamp, hourlyWindow, dailyForCurrent, localDayFraction, duration,
    extent, periodLabel, axisScale
} from './data.js';

const $ = id => document.getElementById(id);
const set = (id, value) => { $(id).textContent = value; };
const kinds = ['weather', 'air'];
let regions = [];
let imageRecords = new Map();
let selected = null;
const cache = new Map();
let activeRequest = null;
let generation = 0;
const charts = {
    temperature: { rows: [], key: 'temperature_2m', zone: 'UTC', color: '#f0be80', zero: false, digits: 1 },
    solar: { rows: [], key: 'shortwave_radiation', zone: 'UTC', color: '#e5c76d', zero: true, digits: 0 },
    dust: { rows: [], key: 'dust', zone: 'UTC', color: '#d49b74', zero: true, digits: 1 }
};

// The browser always fetches over HTTP(S). Abort stale region requests and
// bound each upstream request independently to 12 seconds.
async function getJSON(url, parentSignal) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    const cancel = () => controller.abort();
    parentSignal?.addEventListener('abort', cancel, { once: true });
    if (parentSignal?.aborted) controller.abort();
    try {
        const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return await response.json();
    } finally {
        clearTimeout(timeout);
        parentSignal?.removeEventListener('abort', cancel);
    }
}

function status(kind, mode, message) {
    const node = $(kind + '-status');
    node.className = 'feed-status ' + mode;
    node.textContent = message;
}
function slot(kind) { return cache.get(selected?.id)?.[kind] ?? null; }

function showFeedStatus(kind, record, refreshing = false, failed = false) {
    if (!record) {
        status(kind, failed ? 'unavailable' : 'loading', failed ? 'Model feed unavailable' : 'Retrieving modeled conditions…');
        set(kind + '-model', 'No model data available.');
        return;
    }
    const d = record.data;
    const timestamp = localStamp(d.current.time, d.timezone);
    const mode = record.mode === 'archive' ? 'archived' : (failed || refreshing ? 'stale' : 'current');
    const prefix = record.mode === 'archive' ? 'ARCHIVE' : failed || refreshing ? 'LAST RETRIEVED' : 'RETRIEVED';
    const suffix = refreshing ? ' · refreshing…' : failed ? ' · refresh unavailable' : '';
    status(kind, mode, prefix + ' · valid ' + timestamp + suffix);
    const attribution = kind === 'air' ? 'CAMS global model' : 'Weather model';
    const elevation = Number.isFinite(d.elevation) ? ' · grid elevation ' + number(d.elevation, 0) + ' m' : '';
    set(kind + '-model', attribution + ' grid ' + coordinate(d.latitude, d.longitude) + elevation +
        ' · ' + (d.timezone || 'UTC') + ' · retrieved ' + utcStamp(record.retrieved_at));
}

function showImage(region) {
    const image = imageRecords.get(region.id);
    if (!image?.image) {
        $('landscape').hidden = true;
        set('image-date', 'Regional imagery unavailable');
        set('image-source', 'NASA Earth Observatory');
        $('image-source').href = 'https://science.nasa.gov/earth/earth-observatory/';
        return;
    }
    $('landscape').hidden = false;
    $('landscape').src = image.image;
    $('landscape').alt = image.alt;
    $('image-source').href = image.source;
    set('image-source', image.title + ' ↗︎');
    set('image-date', 'Captured ' + image.date + ' · ' + image.instrument);
    set('image-credit', image.credit);
}
function displayRegion(region) {
    const heading = $('region-name');
    const dot = document.createElement('span');
    dot.textContent = '.';
    heading.replaceChildren(document.createTextNode(region.name), dot);
    set('region-site', region.site + ' · ' + region.region);
    set('region-coordinate', coordinate(region.lat, region.lon));
    document.querySelectorAll('.region-button').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.region === region.id));
    });
    showImage(region);
}

function showDaylight(data) {
    const day = dailyForCurrent(data);
    const zone = data?.timezone || 'UTC';
    set('daylight-date', day ? localDate(day.time, zone) : 'Daylight duration');
    set('daylight', duration(day?.daylight_duration));
    set('sunrise', localTime(day?.sunrise, zone));
    set('sunset', localTime(day?.sunset, zone));
    set('daily-range', day && Number.isFinite(day.temperature_2m_min) && Number.isFinite(day.temperature_2m_max)
        ? number(day.temperature_2m_min) + ' / ' + number(day.temperature_2m_max) + ' °C' : '—');
    set('daily-precip', Number.isFinite(day?.precipitation_sum) ? number(day.precipitation_sum) + ' mm' : '—');

    const rise = localDayFraction(day?.sunrise, zone);
    const end = localDayFraction(day?.sunset, zone);
    const valid = rise !== null && end !== null && rise <= end;
    $('day-lit').style.left = valid ? rise * 100 + '%' : '0';
    $('day-lit').style.width = valid ? (end - rise) * 100 + '%' : '0';
    const now = localDayFraction(data?.current?.time, zone);
    $('day-now').style.display = day && now !== null ? 'block' : 'none';
    $('day-now').style.left = now !== null ? now * 100 + '%' : '0';
    $('day-track').setAttribute('aria-label', day ?
        'Sunrise ' + localTime(day.sunrise, zone) + ', sunset ' + localTime(day.sunset, zone) +
        ', daylight ' + duration(day.daylight_duration) + ', model time ' + localTime(data.current.time, zone) : 'Daylight data unavailable');
}

function showWeather(record) {
    const data = record?.data;
    const c = data?.current;
    set('temperature', number(c?.temperature_2m));
    set('condition', c ? weatherDescription(c.weather_code) : 'Conditions unavailable');
    set('humidity', number(c?.relative_humidity_2m, 0));
    $('humidity-fill').style.width = Number.isFinite(c?.relative_humidity_2m)
        ? Math.max(0, Math.min(100, c.relative_humidity_2m)) + '%' : '0';
    set('wind', number(c?.wind_speed_10m));
    set('wind-direction', windDirection(c?.wind_direction_10m));
    $('wind-arrow').hidden = !Number.isFinite(c?.wind_direction_10m);
    $('wind-arrow').style.transform = Number.isFinite(c?.wind_direction_10m)
        ? 'rotate(' + c.wind_direction_10m + 'deg)' : 'none';
    set('gusts', number(c?.wind_gusts_10m));
    set('cloud', number(c?.cloud_cover, 0));
    set('precipitation', Number.isFinite(c?.precipitation) ? 'Interval rain/snow ' + number(c.precipitation) + ' mm' : 'Precipitation —');
    showDaylight(data);
    const rows = hourlyWindow(data, ['temperature_2m', 'wind_speed_10m', 'shortwave_radiation', 'precipitation']);
    const zone = data?.timezone || 'UTC';
    charts.temperature.rows = rows;
    charts.solar.rows = rows;
    charts.temperature.zone = zone;
    charts.solar.zone = zone;
    const temperatures = extent(rows, 'temperature_2m');
    const radiation = extent(rows, 'shortwave_radiation');
    set('temp-summary', temperatures ? 'Range ' + number(temperatures.min) + ' to ' + number(temperatures.max) + ' °C' : 'No forecast values available');
    set('solar-summary', radiation ? 'Peak hourly mean ' + number(radiation.max, 0) + ' W/m²' : 'No forecast values available');
    set('outlook-period', periodLabel(rows, zone));
    renderWeatherTable(rows, zone);
    drawAllCharts();
}

function showAir(record) {
    const data = record?.data;
    const c = data?.current;
    set('dust', number(c?.dust));
    set('pm10', number(c?.pm10));
    set('pm25', number(c?.pm2_5));
    set('aod', number(c?.aerosol_optical_depth, 2));
    const rows = hourlyWindow(data, ['dust', 'pm10', 'pm2_5']);
    const zone = data?.timezone || 'UTC';
    charts.dust.rows = rows;
    charts.dust.zone = zone;
    const range = extent(rows, 'dust');
    set('dust-summary', range ? 'Range ' + number(range.min) + ' to ' + number(range.max) + ' µg/m³' : 'No forecast values available');
    set('dust-period', periodLabel(rows, zone));
    drawAllCharts();
}

function renderWeatherTable(rows, zone) {
    const tbody = $('weather-table');
    tbody.replaceChildren();
    if (!rows.length) {
        const cell = tbody.insertRow().insertCell();
        cell.colSpan = 5;
        cell.textContent = 'No hourly data available.';
        return;
    }
    for (const row of rows) {
        const tr = tbody.insertRow();
        for (const value of [
            localDate(row.time, zone) + ' ' + localTime(row.time, zone),
            number(row.temperature_2m), number(row.wind_speed_10m),
            number(row.shortwave_radiation, 0), number(row.precipitation)
        ]) tr.insertCell().textContent = value;
    }
}

// A responsive, accessible, dependency-free chart. Nulls and missing hours
// deliberately break the line, rather than inventing measurements.
function drawChart(name) {
    const chart = charts[name];
    const canvas = $(name + '-chart');
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const c = canvas.getContext('2d');
    if (!c) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, width, height);
    const bounds = extent(chart.rows, chart.key);
    c.font = '10px system-ui, sans-serif';
    c.fillStyle = '#b6a99a';
    if (!bounds || !chart.rows.length || width < 100 || height < 70) {
        c.textAlign = 'center';
        c.fillText('No forecast data available', width / 2, height / 2);
        canvas.setAttribute('aria-label', name + ' chart: no forecast data available');
        return;
    }
    const left = 43, right = 13, top = 14, bottom = 25;
    const w = width - left - right, h = height - top - bottom;
    const { min, max, ticks, digits } = axisScale(bounds, chart.zero);
    const x0 = chart.rows[0].time;
    const x1 = Math.max(x0 + 3600, chart.rows.at(-1).time);
    const x = t => left + (t - x0) / (x1 - x0) * w;
    const y = value => top + (max - value) / (max - min) * h;
    c.textAlign = 'right';
    for (const value of ticks) {
        const yy = y(value);
        c.strokeStyle = '#e9c39423';
        c.lineWidth = 1;
        c.beginPath(); c.moveTo(left, yy); c.lineTo(width - right, yy); c.stroke();
        c.fillStyle = '#b6a99a';
        c.fillText(value.toFixed(digits), left - 6, yy + 3);
    }
    const labels = Math.min(chart.rows.length, width > 380 ? 5 : 4);
    for (let i = 0; i < labels; i++) {
        const index = labels === 1 ? 0 : Math.round(i / (labels - 1) * (chart.rows.length - 1));
        const value = chart.rows[index];
        c.fillStyle = '#b6a99a';
        c.textAlign = i === 0 ? 'left' : i === labels - 1 ? 'right' : 'center';
        c.fillText(localTime(value.time, chart.zone), x(value.time), height - 6);
    }
    c.lineWidth = 2;
    c.strokeStyle = chart.color;
    c.beginPath();
    let previous = null;
    for (const row of chart.rows) {
        if (!Number.isFinite(row[chart.key])) { previous = null; continue; }
        if (!previous || row.time - previous.time > 3600) c.moveTo(x(row.time), y(row[chart.key]));
        else c.lineTo(x(row.time), y(row[chart.key]));
        previous = row;
    }
    c.stroke();
    c.fillStyle = chart.color;
    for (const row of chart.rows) {
        if (!Number.isFinite(row[chart.key])) continue;
        c.beginPath();
        c.arc(x(row.time), y(row[chart.key]), 2.2, 0, Math.PI * 2);
        c.fill();
    }
    canvas.setAttribute('aria-label', name + ' hourly model values, local time: ' +
        chart.rows.map(row => localTime(row.time, chart.zone) + ' ' + number(row[chart.key], chart.digits)).join('; '));
}

function drawAllCharts() {
    Object.keys(charts).forEach(drawChart);
}
let resizePending = false;
function scheduleCharts() {
    if (resizePending) return;
    resizePending = true;
    requestAnimationFrame(() => { resizePending = false; drawAllCharts(); });
}
window.addEventListener('resize', scheduleCharts);
if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(scheduleCharts);
    for (const name of Object.keys(charts)) observer.observe($(name + '-chart'));
}

function renderSlot(kind, record, refreshing = false, failed = false) {
    if (kind === 'weather') showWeather(record);
    else showAir(record);
    showFeedStatus(kind, record, refreshing, failed);
    $('export').disabled = !kinds.some(k => slot(k));
}

async function changeRegion(region) {
    activeRequest?.abort();
    activeRequest = new AbortController();
    const signal = activeRequest.signal;
    const version = ++generation;
    selected = region;
    if (!cache.has(region.id)) cache.set(region.id, {});
    const records = cache.get(region.id);
    const current = () => version === generation && !signal.aborted;
    displayRegion(region);
    $('refresh').disabled = true;
    for (const kind of kinds) renderSlot(kind, records[kind] ?? null, true);
    // Load only this site's bundled data. Never retain another site's readings.
    if (!records.weather || !records.air) {
        try {
            const archive = await getJSON('assets/data/' + region.id + '.json', signal);
            if (!current()) return;
            if (archive.id !== region.id) throw new Error('Archive location mismatch');
            for (const kind of kinds) {
                if (records[kind]) continue;
                try {
                    const source = archive.feeds[kind];
                    validateFeed(kind, source.data);
                    if (!Number.isFinite(Date.parse(source.retrieved_at))) throw new Error('Invalid archive retrieval time');
                    records[kind] = { ...source, mode: 'archive' };
                    renderSlot(kind, records[kind], true);
                } catch { /* Continue without a bundled fallback for this feed. */ }
            }
        } catch { /* Live requests can still succeed. */ }
    }
    if (!current()) return;
    await Promise.all(kinds.map(async kind => {
        try {
            const source = feedURL(kind, region);
            const data = validateFeed(kind, await getJSON(source, signal));
            if (!current()) return;
            records[kind] = { source, retrieved_at: new Date().toISOString(), data, mode: 'retrieved' };
            renderSlot(kind, records[kind]);
        } catch {
            if (!current()) return;
            renderSlot(kind, records[kind] ?? null, false, true);
        }
    }));
    if (current()) $('refresh').disabled = false;
}

$('refresh').addEventListener('click', () => { if (selected) void changeRegion(selected); });
$('export').addEventListener('click', () => {
    if (!selected || !kinds.some(k => slot(k))) return;
    const exported = {
        application: 'Desert Signal', version: '1.0.0', exported_at: new Date().toISOString(),
        region: selected, imagery: imageRecords.get(selected.id) ?? null,
        feeds: Object.fromEntries(kinds.map(kind => [kind, slot(kind)]))
    };
    const blobURL = URL.createObjectURL(new Blob([JSON.stringify(exported, null, 2) + '\n'], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = blobURL;
    anchor.download = 'desert-signal-' + selected.id + '.json';
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(blobURL), 1000);
});

async function start() {
    try {
        [regions, imageRecords] = await Promise.all([
            getJSON('assets/data/regions.json'),
            getJSON('assets/data/imagery.json').then(items => new Map(items.map(item => [item.id, item])))
        ]);
        if (!Array.isArray(regions) || !regions.length) throw new Error('Region data unavailable');
        for (const region of regions) {
            const button = document.createElement('button');
            button.className = 'region-button';
            button.type = 'button';
            button.dataset.region = region.id;
            button.textContent = region.name;
            button.setAttribute('aria-pressed', 'false');
            button.addEventListener('click', () => { if (selected?.id !== region.id) void changeRegion(region); });
            $('region-buttons').append(button);
        }
        void changeRegion(regions[0]);
    } catch {
        $('startup-error').hidden = false;
        set('startup-error', 'Could not load the local observation regions. Serve the project through HTTP(S), then reload.');
        status('weather', 'unavailable', 'Weather data unavailable');
        status('air', 'unavailable', 'Atmospheric data unavailable');
    }
}
void start();
setInterval(() => {
    if (!document.hidden && selected && !$('refresh').disabled) void changeRegion(selected);
}, 600000);
