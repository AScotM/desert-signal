# Desert Signal

Desert Signal is a static scientific observatory of arid environments. It
combines model-based atmospheric conditions and short-term forecasts with
genuine NASA Earth Observatory archival imagery. Its warm, restrained
desert palette is intended as a companion to Tellura, Lunara and Areon.

## Features

- Six selectable observation sites: Sahara (Grand Erg Oriental), Arabian
  (Rub’ al Khali), Namib (Sossusvlei), Atacama (Salar de Atacama region),
  Gobi (Khongoryn Els region), Mojave (Death Valley region).
- Modeled air temperature, relative humidity, wind direction, wind speed,
  gusts, cloud cover and current-interval precipitation.
- Local sunrise and sunset, daylight duration, daily high and low,
  precipitation and a daylight timeline.
- Next 24 available hourly temperature and solar-radiation model values.
- Copernicus CAMS global modeled dust, PM10, PM2.5, aerosol optical depth
  and an hourly dust outlook.
- Genuine satellite and astronaut images, individually credited and dated.
- Downloadable JSON containing the selected coordinates, source metadata,
  original raw feed responses and retrieval timestamps.
- Per-feed timeouts and explicit dated archive or last-retrieved fallback.
- Local Bootstrap CSS, renderer-independent data routines and canvas charts.
  No server-side application, external JS framework, database or API key.

## Run locally

Serve the directory over HTTP(S). ES modules and JSON requests do not work
reliably when opening the HTML directly via a `file://` URL.

```bash
python3 -m http.server 8080
```

Open <http://localhost:8080/>. A web browser with internet access is
required for live feeds; the bundled snapshots work without internet
access when served through a local HTTP server.

## Apache / Fedora

With Apache already installed and running:

```bash
sudo mkdir -p /var/www/html/desert-signal
sudo cp -a index.html assets LICENSE /var/www/html/desert-signal/
sudo restorecon -RFv /var/www/html/desert-signal
```

Open `http://localhost/desert-signal/` or the corresponding host address.
Use HTTPS for a remotely exposed deployment. This is a read-only static
project and requires no PHP, writable server directories, SELinux
exceptions or server-side API proxy.

## Project layout

```text
index.html             Page structure
assets/style.css       Responsive visual design
assets/data.js         API parameters, validation, time and model calculations
assets/app.js          UI, feed refresh, charts, archive fallback and JSON export
assets/data/           Region list, imagery manifest and dated feed snapshots
assets/images/         NASA Earth Observatory archive images
assets/vendor/         Local Bootstrap CSS and license
tests/data.test.js     Dependency-free unit tests
package.json           Test command (no production dependencies)
LICENSE                GNU GPL version 3
```

## Tests

With Node.js 20 or newer:

```bash
node --test
# or npm test
```

The tests cover coordinate and API configuration, the actual bundled
snapshots, imagery metadata and files, zero versus missing values,
model validation, forecast selection, timezone handling, daylight
and chart axes.

## Scientific sources and limitations

- [Open-Meteo Forecast API](https://open-meteo.com/en/docs) provides modeled
  current and hourly weather, shortwave solar radiation, and daily
  sunrise/sunset and daylight duration.
- [Open-Meteo Air Quality API](https://open-meteo.com/en/docs/air-quality-api)
  uses the [Copernicus Atmosphere Monitoring Service (CAMS)](https://atmosphere.copernicus.eu/)
  global atmospheric composition forecast. The grid is regional-scale
  (approximately 45 km in the documented global forecast). The provider
  dust variable is described as Saharan dust near the surface and its
  modeled estimate is not a direct observation of local dust or a
  dust-storm warning. Dust and particulate estimates are separate
  model fields and should not be added together.
- [NASA Earth Observatory](https://science.nasa.gov/earth/earth-observatory/)
  provides the dated regional imagery listed below. The imagery is
  historical, not a current view of the modeled conditions or necessarily
  centered on the exact selected model location.

### Imagery provenance

| Desert | Source | Capture date |
| --- | --- | --- |
| Sahara | [Grand Erg Oriental, Algeria](https://science.nasa.gov/earth/earth-observatory/grand-erg-oriental-algeria-92232/) · ISS EarthKAM | 2017-10-31 |
| Arabian | [Ar Rub’ al Khali Sand Sea](https://science.nasa.gov/earth/earth-observatory/ar-rub-al-khali-sand-sea-arabian-peninsula-50744/) · ISS astronaut photograph | 2011-05-16 |
| Namib | [Where the Dunes End](https://science.nasa.gov/earth/earth-observatory/where-the-dunes-end-146064/) · Landsat 8 | 2019-11-13 |
| Atacama | [Salar de Atacama, Chile](https://science.nasa.gov/earth/earth-observatory/salar-de-atacama-chile-76518/) · Landsat 7 false color | 2002-03-21 |
| Gobi | [Gobi Dust Storm](https://science.nasa.gov/earth/earth-observatory/gobi-dust-storm-50408/) · Aqua MODIS | 2011-04-29 |
| Mojave | [Death Valley National Park](https://science.nasa.gov/earth/earth-observatory/death-valley-national-park-6470/) · Landsat 7 composite | 2000-06-11 and 2000-07-20 |

The original credited imagery from NASA's image service is bundled locally
at web display resolution. See `assets/data/imagery.json` for direct image
URLs, source pages, attribution and instrument details.

### Freshness

The dashboard retrieves independent weather and CAMS feeds for the selected
region and refreshes every ten minutes while visible. Use Refresh to request
new data manually. Model valid times and source retrieval times are shown
separately. Forecast timestamps and sunrise/sunset are in the selected
location's timezone. Forecast charts begin at the next available hourly
timestamp at or after the model's current time. Solar radiation is the
hourly mean for the preceding hour.

The bundled snapshots for all six regions were retrieved on 27 December
2026 (UTC). When a live feed fails, the page displays the last retrieved
data for that exact location, or the bundled snapshot, with a clear
archive indicator. It never substitutes another region's values. Nulls
remain unavailable, rather than being presented as zero.

Model results are not direct on-site instrument observations and must not
be used for navigation, emergency alerts, dust-storm warnings or
operational meteorology. Weather and air-quality models may use different
grid points, timestamps and resolutions.

The free hosted Open-Meteo API is intended for noncommercial use. Review
[pricing and commercial use](https://open-meteo.com/en/pricing) before
commercial deployment. Provider terms, coverage, quotas and availability
can change.

## License

Desert Signal's original application code is licensed under GNU GPLv3
(GPL-3.0-only). See [LICENSE](LICENSE).

The bundled Bootstrap 5.3.3 CSS is MIT-licensed; see its
[license](assets/vendor/bootstrap-LICENSE.txt). NASA Earth Observatory
images and associated scientific data retain their original attribution
and applicable usage terms. See [NASA media usage guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/).
Open-Meteo and CAMS data retain their respective attribution and source
terms. No provider endorsement is implied.
