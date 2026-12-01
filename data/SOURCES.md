# Data sources

## OpenStreetMap extract (`data/raw/osm-2000m.json`)

- Retrieved 2026-11-28 17:41 MST with `curl` (the same logic now lives in `tools/fetch-osm.mjs`), POST `data=<query>`, User-Agent `american-pie-90s-map-build/1.0`.
- Mirror that answered: `https://overpass-api.de/api/interpreter` (first try, HTTP 200).
- `osm3s.timestamp_osm_base`: 2026-11-29T00:40:20Z. Copyright line: "The data included in this document is from www.openstreetmap.org. The data is made available under ODbL."
- Size 2,930,419 bytes, sha256 `9c6a555417c30adbd4cb0d4f99fde8004e93e8bafb70c0f97c440ffd1eff46a0`.
- 26,362 elements: 23,721 nodes, 2,635 ways.
- Within 1609 m of the origin: 1,180 buildings, 704 address points, 57 named drivable streets.
- Query (exact):

```
[out:json][timeout:90];(way(around:2000,41.3045,-73.2540)["highway"];way(around:2000,41.3045,-73.2540)["building"];nwr(around:2000,41.3045,-73.2540)["addr:housenumber"];way(around:2000,41.3045,-73.2540)["natural"="water"];way(around:2000,41.3045,-73.2540)["waterway"];nwr(around:2000,41.3045,-73.2540)["amenity"];);out body;>;out skel qt;
```

## three.js 0.187.0

npm `three@0.187.0`, MIT, published 2026-10-30T08:09:24.504Z, tarball integrity `sha512-Qiu7R+Cmh8CstZsY1uJOSWnVlfo7ZtNLV7mF8Jltk3LB3AtDu9cRZlcnRKkAk8Y4z6KKw35z7Y7Urd7jWY8etA==`.

| File | sha256 |
|---|---|
| `vendor/three/three.module.js` | `104f56145899722094556490d787aae0617cc2fc3382f31df02d724ea1aee341` |
| `vendor/three/three.core.js` | `613e370f76638fdef83926642bf256dc9615684922de1ce1f63a8583e5d78578` |
| `vendor/three/LICENSE` | `8b378ebe60e2fe500158cb0ac71cb5e8b7d92953c2abcc63a0eb90499653b5bc` |

## VT323

From `github.com/google/fonts`, folder `ofl/vt323`, raw files, 2026-11-28.

| File | sha256 |
|---|---|
| `vendor/fonts/VT323-Regular.ttf` | `cf4de751ada78ceac033dbe16a687742939995b77bc2a052ae17a4957958594d` |
| `vendor/fonts/OFL.txt` | `27d9af34210253e7ca1251fbace86c6f65b40031d6ce1a75493a1b2093631298` |
