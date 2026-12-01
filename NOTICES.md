# Third-party notices

## Map data

Map data © OpenStreetMap contributors, available under the Open Database License (ODbL 1.0), see openstreetmap.org/copyright.

`data/raw/osm-2000m.json` is an extract of OpenStreetMap retrieved on 2026-11-28 (17:41 MST) from the Overpass API at overpass-api.de, base timestamp 2026-11-29T00:40:20Z. `data/map.json` is derived from it by `tools/build-map.mjs`. Both are a derivative database under the ODbL. This repository is private; a public release would have to offer both under the ODbL. Details in `data/SOURCES.md`.

## three.js 0.187.0

Vendored unchanged in `vendor/three/` (`three.module.js`, `three.core.js`) from the npm tarball `three@0.187.0`. Licence (also in `vendor/three/LICENSE`):

```
The MIT License

Copyright © 2010-2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

## VT323 font

`vendor/fonts/VT323-Regular.ttf`, Copyright 2011, The VT323 Project Authors (Peter Hull). Licensed under the SIL Open Font License, Version 1.1. The full licence is in `vendor/fonts/OFL.txt`.

## Everything else

Code, songs, sounds, textures and characters are original and generated at runtime. No audio, image or model files ship except the font. See `LICENSE`.
