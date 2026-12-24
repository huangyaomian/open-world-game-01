# Emberfall Vale — Courier of the Nine Bells

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg?owner=huangyaomian&repo=open-world-game-01&utm_source=github&utm_medium=readme&utm_campaign=open-world-game-01)](https://make.fun/c/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=open-world-game-01)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/huangyaomian/open-world-game-01/rank.svg?owner=huangyaomian&repo=open-world-game-01&utm_source=github&utm_medium=readme&utm_campaign=open-world-game-01)](https://make.fun/c/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=open-world-game-01)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/huangyaomian/open-world-game-01/reward.svg?owner=huangyaomian&repo=open-world-game-01&utm_source=github&utm_medium=readme&utm_campaign=open-world-game-01)](https://make.fun/c/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=open-world-game-01)

An original open-world courier game that runs in a desktop browser from
static files — no build step, no network requests, keyboard and mouse.

The nine bells of Emberfall Vale have fallen silent, and the festival letters
must still get through. Cross pine forest, a glass-clear lake, dune and
snowfield on foot or in your brass runabout, follow the golden road route,
help the folk of ten named landmarks, gather glowshards, and ring the great
bell of Bramblewick before the season turns.

## Play

```sh
node serve.ts        # then open http://localhost:8080
```

Or serve `game/` with any static file server and open `game/index.html`.

## What's in the vale

- **A world far larger than the screen** — 5200×3800 paces of meadow, pine
  forest, snowfield, desert, coast, a river and a lake, with a camera that
  glides after you and zooms with the mouse wheel.
- **Ten named landmarks** — Bramblewick Town and its bell tower, Millbrook
  Farm, Pinewatch Forest, Cinder Hollow mine, Frostbell Peak, Windmill Hill,
  Glassmere Lake, Stonebridge, Dunehaven Oasis and the Ember Lighthouse,
  each with its own structure, sign and resident folk.
- **Real navigation** — roads form a graph; the golden route is a shortest
  path over it, mirrored on the minimap and the full vale map (M). Click
  anywhere to set your own waypoint and re-route.
- **A six-errand quest chain** — accept the commission, deliver seed orders,
  gather glowshards, carry a letter into the snow, ride the long sand road,
  and come home to ring the bell. Rewards, dialogue and a completion screen.
- **A drivable runabout** — enter and leave with E; steering, handbrake,
  headlights at night, fast on roads and honest work off them.
- **Living systems** — a five-minute day/night cycle with lanterns, lit
  windows, fireflies and a sweeping lighthouse beam; clear, rain and fog
  weather; fourteen wandering villagers to talk to; 88 glowshards to gather;
  thorn hazards, health and stamina; discovery toasts for every landmark.
- **Synthesised sound** — footsteps by surface, shard chimes, quest bells,
  the great bell, engine putter and rain hush, all WebAudio, all offline.
  N mutes.

## Controls

| Key | Action |
| --- | --- |
| W A S D / arrows | walk and drive |
| Shift | sprint (stamina) |
| E | talk · enter / leave the runabout |
| Mouse click | set a waypoint |
| Mouse wheel | zoom the camera |
| M | full vale map |
| P / Esc | pause |
| N | mute |

## Layout

- `game/index.html` — page, overlays and styles
- `game/src/world.js` — terrain regions, landmarks, road graph, scenery
- `game/src/quests.js` — the six-errand commission
- `game/src/render.js` — terrain painting, entities, light, HUD and maps
- `game/src/audio.js` — every sound, synthesised
- `game/src/main.js` — input, physics, folk, weather, camera, quest logic
- `main.ts` — hands the game in: copies `game/` + `screenshots/` out and
  writes `dossier.json` with the vendored make.fun library
- `screenshots/` — real renders of the game (see `shots.json`)

## Licence

MIT — see `LICENSE`.
