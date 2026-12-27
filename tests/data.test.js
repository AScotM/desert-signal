import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import {
    feedURL, validateFeed, number, coordinate, weatherDescription, windDirection, localTime,
    localDate, hourlyWindow, dailyForCurrent, localDayFraction, duration, extent, periodLabel, axisScale
} from '../assets/data.js';

function read(name) {
    return JSON.parse(readFileSync(new URL('../assets/data/' + name, import.meta.url), 'utf8'));
}
const regions = read('regions.json');
const images = read('imagery.json');
const timestamp = s => Date.parse(s) / 1000;

test('all six regions have valid unique coordinates and offline snapshots', () => {
    assert.equal(regions.length, 6);
    assert.equal(new Set(regions.map(r => r.id)).size, 6);
    for (const region of regions) {
        assert.ok(Math.abs(region.lat) <= 90 && Math.abs(region.lon) <= 180);
        const snapshot = read(region.id + '.json');
        assert.equal(snapshot.id, region.id);
        for (const kind of ['weather', 'air']) {
            const record = snapshot.feeds[kind];
            assert.ok(Number.isFinite(Date.parse(record.retrieved_at)));
            assert.equal(validateFeed(kind, record.data), record.data);
            assert.ok(hourlyWindow(record.data, ['temperature_2m', 'dust']).length > 0);
        }
    }
});

test('satellite and astronaut imagery metadata resolves to actual local assets', () => {
    assert.equal(images.length, 6);
    for (const image of images) {
        assert.ok(regions.some(region => region.id === image.id));
        assert.match(image.source, /^https:\/\/science\.nasa\.gov\//);
        assert.match(image.date, /^\d{4}-\d{2}-\d{2}/);
        assert.ok(image.credit && image.alt && image.instrument);
        assert.ok(statSync(new URL('../' + image.image, import.meta.url)).size > 10000);
    }
});

test('weather and CAMS URLs preserve requested coordinates and forecast units', () => {
    for (const region of regions) {
        const w = new URL(feedURL('weather', region));
        const a = new URL(feedURL('air', region));
        assert.equal(w.hostname, 'api.open-meteo.com');
        assert.equal(a.hostname, 'air-quality-api.open-meteo.com');
        for (const url of [w, a]) {
            assert.equal(Number(url.searchParams.get('latitude')), region.lat);
            assert.equal(Number(url.searchParams.get('longitude')), region.lon);
            assert.equal(url.searchParams.get('timezone'), 'auto');
            assert.equal(url.searchParams.get('timeformat'), 'unixtime');
        }
        assert.equal(a.searchParams.get('domains'), 'cams_global');
        assert.equal(w.searchParams.get('wind_speed_unit'), 'kmh');
        assert.ok(w.searchParams.get('hourly').includes('shortwave_radiation'));
    }
});

test('zero is not confused with missing data', () => {
    assert.equal(number(0), '0.0');
    assert.equal(number(null), '—');
    assert.equal(number(undefined), '—');
    assert.equal(number(NaN), '—');
    assert.equal(weatherDescription(0), 'Clear sky');
    assert.equal(weatherDescription(null), 'Conditions unavailable');
    assert.equal(windDirection(0), 'From N · 0°');
    assert.equal(windDirection(360), 'From N · 0°');
    assert.equal(windDirection(270), 'From W · 270°');
    assert.equal(windDirection(null), 'Direction unavailable');
    assert.equal(coordinate(-24.73, 15.29), '24.7300° S / 15.2900° E');
});

test('unexpected or empty remote response is rejected', () => {
    assert.throws(() => validateFeed('weather', {error: true}));
    assert.throws(() => validateFeed('air', { latitude: 0, longitude: 0, current: { time: 100 }, hourly: { time: [100] } }));
});

test('forecast window starts at the next model timestamp and preserves missing values', () => {
    const start = timestamp('2026-12-27T00:00:00Z');
    const data = {
        current: {time: start + 1800},
        hourly: {
            time: [start, start + 3600, start + 7200, start + 7200, start + 10800, start + 100000],
            dust: [7, 0, null, 99, 2, 100]
        }
    };
    const rows = hourlyWindow(data, ['dust'], 24);
    assert.deepEqual(rows.map(row => row.dust), [0, null, 2]);
    assert.deepEqual(extent(rows, 'dust'), { min: 0, max: 2 });
    assert.equal(extent([{dust: null}], 'dust'), null);
    assert.match(periodLabel(rows, 'UTC'), /3 hourly values/);
    assert.ok(hourlyWindow(null, ['dust']).length === 0);
});

test('local dates use the site timezone rather than the browser timezone', () => {
    const t = timestamp('2026-12-27T22:30:00Z');
    assert.equal(localTime(t, 'Africa/Algiers'), '23:30');
    assert.equal(localDate(t, 'Africa/Algiers'), '27 Dec 2026');
    assert.equal(localDate(t, 'Asia/Ulaanbaatar'), '28 Dec 2026');
    assert.equal(localDayFraction(t, 'Africa/Algiers'), 23.5 / 24);
    assert.equal(localTime(t, 'Bad/Timezone'), '—');
    assert.equal(duration(3600 * 10 + 60 * 7), '10h 07m');
    assert.equal(duration(null), '—');
});

test('daily data matches current model local calendar day for every region', () => {
    for (const region of regions) {
        const data = read(region.id + '.json').feeds.weather.data;
        const day = dailyForCurrent(data);
        assert.ok(day);
        assert.equal(localDate(day.time, data.timezone), localDate(data.current.time, data.timezone));
        assert.ok(day.sunrise < day.sunset);
        assert.ok(day.daylight_duration > 0 && day.daylight_duration < 86400);
        const rows = hourlyWindow(data, ['temperature_2m', 'shortwave_radiation']);
        assert.ok(rows.length <= 24 && rows.length > 0);
        assert.ok(rows[0].time >= data.current.time);
        assert.ok(extent(rows, 'temperature_2m'));
        assert.ok(extent(rows, 'shortwave_radiation'));
    }
});


test('chart tick scales preserve values and include zero for radiation and dust', () => {
    const solar = axisScale({min: 0, max: 600}, true);
    assert.deepEqual(solar.ticks, [0, 200, 400, 600, 800]);
    for (const bounds of [{min:-20,max:-5},{min:0,max:0},{min:0.01,max:0.05},{min:15,max:15}]) {
        const scale = axisScale(bounds, false);
        assert.ok(scale.min <= bounds.min && scale.max >= bounds.max && scale.max > scale.min);
        assert.ok(scale.ticks.length >= 2 && scale.ticks.length <= 8);
    }
});
