# American Pie

A relaxing first-person pizza-delivery shift in Monroe, Connecticut, in the fall of 1994. You clock in at American Pie on Main Street at 4:00 PM, drive an old car on the real streets within a mile of the shop with a paper map and a mixtape, and deliver pizzas for $7.00 an hour and tips that are mostly under $2. What you save is still there next time.

To rename the game, change GAME_NAME in src/config.js.

Status: private MVP. Not published. Desktop Firefox and Chrome with a keyboard (a gamepad works too). Phones and touch are not supported in this version.

## Privacy promise

Nothing leaves your browser. No account, no analytics, no error reporting, no cookies. A strict Content Security Policy (`connect-src 'self'`) blocks every outside request, and `tools/smoke.mjs` checks that every request stays on the page's own origin. The only thing stored is your save, in this browser's localStorage under keys that start with `americanpie.`.

## Run it

```
node serve.mjs                 # http://localhost:4791/ for local testing, zero dependencies
node serve.mjs --port 4790     # what the Backroom Run button starts
```

**The one address to play at is the canonical URL in `src/config.js`** (currently http://10.11.137.18:4790/, the Backroom Run link, over ZeroTier). Savings live in localStorage, which is kept per address: `localhost:4791`, `127.0.0.1:4791` and `10.11.137.18:4790` are three separate jars. The title screen says so in one line when you are not on the usual address.

The Run button stops the server after 1 hour. Port 4790 is open on the ZeroTier interface only, and Form School uses the same port, so only one of the two runs at a time.

## How to play

Clock in. Pull up by the shop, press F to get out, and walk in the door. Kyle is behind the counter: walk up to it and press F to take tickets (up to 3). Walk back out and press F by the car to get in. There is no GPS: press M for the paper map, read the green street signs and the numbers on the mailboxes. After dark the house that ordered leaves its porch light on, and so do a few others. Stop near the house, press F to get out, walk up to the porch and press F to knock. Walk back to the counter and clock out to get paid. Gas is $1.19 a gallon at the station next door (press F at the pump from the car); if you run dry, call the shop. Lost? Easy map (How to play or Settings) pencils a dot where you are on the paper map; it is off by default.

The same keys walk when you are out of the car: Gas and Brake walk forward and back, Steer turns, Look left and right sidestep, and Interact gets in, talks to Kyle and knocks. The clock keeps running, Pause works, and Reduced motion turns off the head bob.

| Action | Keys | Gamepad |
|---|---|---|
| Gas (walk forward on foot) | W, Up | Right trigger, left stick up |
| Brake, then reverse (walk back on foot) | S, Down | Left trigger, left stick down |
| Steer (turn on foot) | A, D, Left, Right | Left stick |
| Look left, look right (sidestep on foot) | Q, E | Right stick (turns on foot) |
| Interact (get out, get in, counter, knock) | F, Enter | A |
| Map | M | Y |
| Tape play or stop | T | X |
| Next song | Y | Right bumper |
| Headlights | L | Left bumper |
| Horn | H | Left stick press |
| Cruise control | C | Right stick press |
| Back on the road | R | Back |
| Pause | Escape, P | Start |

Every key can be changed in Controls. Settings has music and effects volume, tape hiss, captions and caption size, field of view (horizontal, 60 to 90 degrees), menu text size, reduced motion, a movie letterbox, easy map and lighter effects. A short first shift (5 real minutes) is on the title screen.

## Where your savings live

localStorage key `americanpie.save.v1` on the address you play at. Saved on every delivery, every refuel, at clock-out and when you change a setting. A save that cannot be read is copied to `americanpie.save.v1.bad` and a new one starts. If the browser blocks storage, a banner says savings will not be kept in this window, and the game still plays.

## Tests

```
node --test test/*.test.js     # rules, map, car, economy, saves, menus' view models: no dependencies, Node 22
./tools/smoke.sh               # real page in Chromium (two sizes) and Firefox, axe, screenshots (Docker)
node tools/feel.mjs            # driving feel readout: pan speed in low-res pixels, head sway, g
```

`tools/smoke.sh` copies the working tree to `$SMOKE_DIR` (default: `american-pie-90s-smoke` next to the repo; Docker Desktop only shares some folders), runs the Playwright 1.49.1 image, and installs `playwright` and `axe-core` inside the container only. It asserts behavior, never frame rate: software rendering in the container runs at about 11 fps.

## Rebuilding the map

```
node tools/fetch-osm.mjs       # refetch the OpenStreetMap extract (only on purpose; the committed one is the source)
node tools/build-map.mjs       # data/raw/osm-2000m.json -> data/map.json, prints counts and drops
node tools/cut-fixtures.mjs    # recut the test fixtures from the extract
```

## Manual checks for the degraded paths

- No WebGL: turn off hardware acceleration and WebGL; the page says the game needs WebGL.
- Map fails: rename `data/map.json` and reload; the title says it could not load the town map, with Retry.
- Storage blocked: open a private window with storage blocked; the banner shows and a shift still starts.
- Corrupt save: in the console, `localStorage.setItem('americanpie.save.v1', '{bad')`, reload; a caption says the old save was set aside.
- No sound: block autoplay; the deck and the top-left tape state say NO SOUND and captions still run.
- Slow machine: under 40 fps for 5 s, one caption offers Lighter effects.

## Files

`src/` game code (pure rules in `core`, `map`, `sim`, `game`, `input`, `ui`; three.js only in `render`), `data/` the OpenStreetMap extract and the built map (`data/SOURCES.md` has the query, mirror, counts and hashes), `vendor/` three.js 0.187.0 and the VT323 font, `tools/` server-side scripts, `test/` unit tests and fixtures cut from the real extract, `docs/screenshots/` the latest smoke screenshots.

## Credits and license

Map data © OpenStreetMap contributors, available under the Open Database License (openstreetmap.org/copyright). three.js (MIT), VT323 by Peter Hull (SIL Open Font License 1.1). Songs, sounds, textures, people and code are original. Private, all rights reserved: see `LICENSE` and `NOTICES.md`.
