/* Desert Signal — scientific data handling. SPDX-License-Identifier: GPL-3.0-only */

export const WEATHER_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
export const AIR_ENDPOINT = 'https://air-quality-api.open-meteo.com/v1/air-quality';

export function feedURL(kind, region) {
    const params = new URLSearchParams({
        latitude: region.lat,
        longitude: region.lon,
        timezone: 'auto',
        timeformat: 'unixtime',
        forecast_days: '2'
    });
    if (kind === 'weather') {
        params.set('current', 'temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,cloud_cover,precipitation,weather_code');
        params.set('hourly', 'temperature_2m,wind_speed_10m,shortwave_radiation,precipitation');
        params.set('daily', 'sunrise,sunset,daylight_duration,temperature_2m_max,temperature_2m_min,precipitation_sum');
        params.set('wind_speed_unit', 'kmh');
        params.set('temperature_unit', 'celsius');
        return WEATHER_ENDPOINT + '?' + params;
    }
    if (kind === 'air') {
        params.set('domains', 'cams_global');
        params.set('current', 'dust,pm10,pm2_5,aerosol_optical_depth');
        params.set('hourly', 'dust,pm10,pm2_5');
        return AIR_ENDPOINT + '?' + params;
    }
    throw new Error('Unknown feed type');
}

export function validTime(value) {
    return Number.isFinite(value) && value > 0 && value <= 8640000000000;
}

export function validateFeed(kind, data) {
    if (!data || data.error || !validTime(data.current?.time) ||
        !Array.isArray(data.hourly?.time) || !Number.isFinite(data.latitude) ||
        !Number.isFinite(data.longitude) || Math.abs(data.latitude) > 90 ||
        Math.abs(data.longitude) > 180) {
        throw new Error('Invalid model response');
    }
    const currentKeys = kind === 'weather'
        ? ['temperature_2m', 'relative_humidity_2m', 'wind_speed_10m', 'cloud_cover', 'weather_code']
        : ['dust', 'pm10', 'pm2_5', 'aerosol_optical_depth'];
    if (!currentKeys.some(key => Number.isFinite(data.current[key]))) {
        throw new Error('Model response contains no available values');
    }
    return data;
}

export function number(value, digits = 1) {
    return Number.isFinite(value) ? value.toFixed(digits) : '—';
}

export function coordinate(lat, lon) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return 'Coordinates unavailable';
    return Math.abs(lat).toFixed(4) + '° ' + (lat < 0 ? 'S' : 'N') +
        ' / ' + Math.abs(lon).toFixed(4) + '° ' + (lon < 0 ? 'W' : 'E');
}

export function weatherDescription(code) {
    if (code === 0) return 'Clear sky';
    if (code === 1) return 'Mainly clear';
    if (code === 2) return 'Partly cloudy';
    if (code === 3) return 'Overcast';
    if ([45, 48].includes(code)) return 'Fog';
    if ([51, 53, 55, 56, 57].includes(code)) return 'Drizzle';
    if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'Rain';
    if ([71, 73, 75, 77, 85, 86].includes(code)) return 'Snow';
    if ([95, 96, 99].includes(code)) return 'Thunderstorm';
    return 'Conditions unavailable';
}

export function windDirection(degrees) {
    if (!Number.isFinite(degrees)) return 'Direction unavailable';
    const compass = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
    const normalized = ((degrees % 360) + 360) % 360;
    return 'From ' + compass[Math.round(normalized / 22.5) % 16] + ' · ' + Math.round(normalized) + '°';
}

function zonedDate(timestamp, zone, options) {
    if (!validTime(timestamp)) return null;
    try {
        return new Intl.DateTimeFormat('en-GB', { ...options, timeZone: zone || 'UTC' }).format(new Date(timestamp * 1000));
    } catch {
        return null;
    }
}

export function localTime(timestamp, zone) {
    return zonedDate(timestamp, zone, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) ?? '—';
}

export function localDate(timestamp, zone) {
    return zonedDate(timestamp, zone, { day: '2-digit', month: 'short', year: 'numeric' }) ?? '—';
}

export function localStamp(timestamp, zone) {
    if (!validTime(timestamp)) return 'Time unavailable';
    return localDate(timestamp, zone) + ' · ' + localTime(timestamp, zone) + ' local';
}

export function utcStamp(value) {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return 'Time unavailable';
    return new Intl.DateTimeFormat('en-GB', {
        timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).format(date) + ' UTC';
}

// Keep source timestamps and omit any values that are not actual finite numbers.
export function hourlyWindow(data, keys, count = 24) {
    if (!validTime(data?.current?.time) || !Array.isArray(data.hourly?.time)) return [];
    const rows = data.hourly.time.flatMap((time, index) => {
        if (!validTime(time) || time < data.current.time) return [];
        const row = {time};
        for (const key of keys) {
            const value = data.hourly[key]?.[index];
            row[key] = Number.isFinite(value) ? value : null;
        }
        return [row];
    }).sort((a, b) => a.time - b.time);
    if (!rows.length) return [];
    const start = rows[0].time;
    const seen = new Set();
    return rows.filter(row => {
        if (row.time >= start + count * 3600 || seen.has(row.time)) return false;
        seen.add(row.time);
        return true;
    }).slice(0, count);
}

export function dailyForCurrent(data) {
    if (!validTime(data?.current?.time) || !Array.isArray(data.daily?.time)) return null;
    const day = localDate(data.current.time, data.timezone);
    const index = data.daily.time.findIndex(time => validTime(time) && localDate(time, data.timezone) === day);
    if (index < 0 || day === '—') return null;
    const result = { time: data.daily.time[index] };
    for (const key of ['sunrise', 'sunset', 'daylight_duration', 'temperature_2m_max', 'temperature_2m_min', 'precipitation_sum']) {
        const value = data.daily[key]?.[index];
        result[key] = Number.isFinite(value) ? value : null;
    }
    return result;
}

export function localDayFraction(timestamp, zone) {
    if (!validTime(timestamp)) return null;
    const time = localTime(timestamp, zone);
    if (!/^\d{2}:\d{2}$/.test(time)) return null;
    const [hour, minute] = time.split(':').map(Number);
    return (hour * 60 + minute) / 1440;
}

export function duration(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > 86400) return '—';
    const minutes = Math.round(seconds / 60);
    return Math.floor(minutes / 60) + 'h ' + String(minutes % 60).padStart(2, '0') + 'm';
}

export function extent(rows, key) {
    const values = rows.map(row => row[key]).filter(Number.isFinite);
    return values.length ? { min: Math.min(...values), max: Math.max(...values) } : null;
}

export function periodLabel(rows, zone) {
    if (!rows.length) return 'Hourly data unavailable';
    return localStamp(rows[0].time, zone) + ' → ' + localStamp(rows.at(-1).time, zone) +
        ' · ' + rows.length + ' hourly values';
}

// Round chart limits to readable ticks while keeping every value visible.
export function axisScale(bounds, zero = false) {
    const span = bounds.max - bounds.min;
    const padding = Math.max(span * .13, zero ? 0 : 1);
    const low = zero ? Math.min(0, bounds.min) : bounds.min - padding;
    const high = Math.max(low + (zero ? 1 : 0.1), bounds.max + padding);
    const target = (high - low) / 4;
    const power = 10 ** Math.floor(Math.log10(target));
    const step = ([1, 2, 2.5, 5, 10].find(value => value >= target / power) || 10) * power;
    const min = Math.floor(low / step) * step;
    const max = Math.ceil(high / step) * step;
    const ticks = Array.from({length: Math.round((max - min) / step) + 1}, (_, i) => min + step * i);
    return {min, max, ticks, digits: step < 1 ? 2 : step % 1 ? 1 : 0};
}
