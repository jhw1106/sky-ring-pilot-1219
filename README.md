# Sky Ring Pilot — Valley Tour

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/jhw1106/sky-ring-pilot-1219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/jhw1106/sky-ring-pilot-1219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

A complete flight game in vanilla JavaScript and Canvas 2D — no libraries, no
build step, no network requests. Take off from runway 36 at golden hour,
thread eight glowing rings over a procedural valley (lavender and rapeseed
fields with mowing stripes, roads and a river bridge, a lake, a lit-window
town, snow-capped mountain walls, thermal columns, hot-air balloons, bird
flocks), grab the seven golden bonus stars strung between the rings, keep
the centre-pass combo alive, then grease the landing back home for the bonus.

![Chase view banking toward ring 2 over the river](screenshots/01-cover.jpg)
![Cockpit view on the takeoff roll, instruments lit](screenshots/02-cockpit.jpg)
![Ring 3 over the town, centre bonus](screenshots/03-ring-town.jpg)
![Final approach to runway 36, gear down](screenshots/04-landing.jpg)

## Play

Open `game/index.html` in desktop Chrome (or serve `game/` with any static
server). Pick a course on the title screen — **Valley Tour** (calm, big
hoops), **River Breeze** (crosswind, tighter) or **Sunset Run** (golden hour,
tightest) — then take off.

| Control | Action |
|---|---|
| `Shift` / `Ctrl` (or `W` / `S`) | Throttle up / down |
| `↓` / `↑` | Pull up / push nose down |
| `←` / `→` | Roll left / right |
| `A` / `D` | Rudder |
| `Space` | Wheel brakes |
| `G` | Landing gear |
| `C` | Cockpit ⇄ chase camera |
| Mouse drag | Look around |
| `P` / `Esc` | Pause · `R` restart · `M` mute |

Rotate at about 60 knots, climb to ring 1, and follow the gold beacon, the
guidance arrow and the valley chart. Rings score 1,000 plus up to 500 for a
centred pass; finishing adds a time bonus and up to 1,500 for a smooth
landing. Mind the stall warner, the gear warning and the terrain.

## What's inside

- **Two views**: a detailed chase model (moving ailerons/elevator/rudder,
  blurred prop, nav lights, strobe, gear) and a cockpit with a lit six-pack —
  airspeed with colour arcs, artificial horizon, altimeter, heading gyro,
  VSI, RPM — plus annunciators, throttle quadrant and a moving yoke.
- **Full HUD**: compass tape, speed/altitude tapes, pitch ladder,
  flight-path marker, next-ring guidance, minimap with course line, score,
  rings, timer, throttle bar and warnings (stall, pull-up, overspeed, gear).
- **Golden-hour valley**: height-field terrain with raking sun shading,
  warm haze and a film vignette; volumetric sun-lit clouds, distant snow
  ridges, lens flare and birds; river, lake, roads, town with 240 buildings,
  church spire and water tower, 2,600 pines (some autumn), balloons,
  hangars, control tower, windsock, PAPI lights and a marked runway.
- **Bonus play**: seven golden stars (+750 each) on detour lines between
  rings, centre-pass combo multiplier, and thermal columns that give free
  lift — chase them or fly the clean racing line.
- **Flight model**: throttle/drag/gravity energy, control authority with
  speed, coordinated turns, stall mush, ground roll, touchdown judgement
  (smooth / firm / field / crash).
- **Procedural sound**: piston engine and slipstream wind via WebAudio,
  ring chimes, stall warner — mutable with `M`, starts on first input.

## Source layout

```
game/index.html        page shell (1280×800 canvas)
game/css/style.css     page styling
game/js/world.js       terrain height field, river/lake/town, ring course, props
game/js/physics.js     flight model, stall, ring detection, landing judgement
game/js/render.js      software-3D projection, terrain mesh, runway, rings, clouds
game/js/aircraft.js    chase-view aeroplane + cockpit instrument panel
game/js/hud.js         tapes, compass, minimap, score, title/end screens
game/js/audio.js       procedural engine/wind/chime audio
game/js/main.js        state, input, camera rig, particles, scoring, loop
main.ts                hand-in program: copies game/ + screenshots/, writes dossier.json
vendor/makefun-game.ts make.fun dossier library (kit copy, unchanged)
```

Screenshot poses are reproducible with `?demo=cover|cockpit|ring|landing|title`.

## Hand-in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # Node 22+
```

MIT licensed. Entered in make.fun's **best-flight-game-20261219-1200**.

---

<sub>Entered on [make.fun](https://make.fun/?ref=51x3fk71&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
