// world.js — the vale itself: terrain regions, landmarks, the road graph,
// and every tree, rock, house and glowshard placed in it. Pure data and
// generation; drawing lives in render.js, movement in main.js.

export const WORLD_W = 5200;
export const WORLD_H = 3800;

// Deterministic little random generator so every visit finds the same vale.
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
export const lerp = (a, b, t) => a + (b - a) * t;

// Named places. `kind` picks the artwork render.js draws for the landmark.
export const LANDMARKS = [
  { id: "bramblewick", name: "Bramblewick Town", x: 950, y: 2950, kind: "town", blurb: "Home of the great bell" },
  { id: "millbrook", name: "Millbrook Farm", x: 2150, y: 3050, kind: "farm", blurb: "Wheat, wind and warm bread" },
  { id: "pinewatch", name: "Pinewatch Forest", x: 1450, y: 1350, kind: "forest", blurb: "Where glowshards fall" },
  { id: "cinder", name: "Cinder Hollow", x: 720, y: 720, kind: "mine", blurb: "The old ember mine" },
  { id: "frostbell", name: "Frostbell Peak", x: 2650, y: 560, kind: "peak", blurb: "A bell frozen in snow" },
  { id: "windmill", name: "Windmill Hill", x: 3650, y: 1150, kind: "windmill", blurb: "Sails that never rest" },
  { id: "glassmere", name: "Glassmere Lake", x: 3350, y: 2150, kind: "lake", blurb: "Water clear as a window" },
  { id: "stonebridge", name: "Stonebridge", x: 2900, y: 1650, kind: "bridge", blurb: "Over the River Liss" },
  { id: "dunehaven", name: "Dunehaven Oasis", x: 4450, y: 3050, kind: "oasis", blurb: "Palms at the sand's edge" },
  { id: "emberlight", name: "Ember Lighthouse", x: 4650, y: 780, kind: "lighthouse", blurb: "It guides no ships, only travellers" },
];

export const landmarkById = (id) => LANDMARKS.find((l) => l.id === id);

// Road graph: junctions plus landmark stops. The golden route the player
// follows is a shortest path over these edges, so navigation really does
// reward picking a road instead of walking in a straight line.
export const ROAD_NODES = [
  ...LANDMARKS.map((l) => ({ id: l.id, x: l.x, y: l.y })),
  { id: "j-west", x: 1050, y: 2150 },
  { id: "j-mid", x: 2300, y: 2250 },
  { id: "j-north", x: 2050, y: 950 },
  { id: "j-east", x: 4050, y: 2050 },
  { id: "j-south", x: 3300, y: 3150 },
];

// Each edge is a gentle polyline (a midpoint or two) so roads curve.
export const ROAD_EDGES = [
  ["bramblewick", "j-west", [[900, 2550]]],
  ["j-west", "pinewatch", [[1250, 1750]]],
  ["pinewatch", "cinder", [[1050, 1000]]],
  ["pinewatch", "j-north", [[1750, 1120]]],
  ["j-north", "frostbell", [[2400, 720]]],
  ["frostbell", "windmill", [[3200, 780]]],
  ["windmill", "emberlight", [[4200, 920]]],
  ["windmill", "stonebridge", [[3300, 1420]]],
  ["stonebridge", "glassmere", [[3180, 1920]]],
  ["glassmere", "j-east", [[3720, 2080]]],
  ["j-east", "emberlight", [[4450, 1400]]],
  ["j-east", "dunehaven", [[4300, 2580]]],
  ["glassmere", "j-south", [[3350, 2680]]],
  ["j-south", "dunehaven", [[3920, 3180]]],
  ["j-south", "millbrook", [[2720, 3120]]],
  ["millbrook", "bramblewick", [[1550, 3120]]],
  ["millbrook", "j-mid", [[2250, 2620]]],
  ["j-mid", "j-west", [[1650, 2180]]],
  ["j-mid", "stonebridge", [[2620, 1920]]],
  ["j-mid", "glassmere", [[2850, 2220]]],
  ["j-west", "cinder", [[820, 1420]]],
];

const nodeById = new Map(ROAD_NODES.map((n) => [n.id, n]));

// Full polyline for one edge, from node a to node b.
export function edgePoints(aId, bId) {
  for (const [a, b, mids] of ROAD_EDGES) {
    if (a === aId && b === bId) {
      return [{ x: nodeById.get(a).x, y: nodeById.get(a).y },
        ...mids.map(([x, y]) => ({ x, y })),
        { x: nodeById.get(b).x, y: nodeById.get(b).y }];
    }
    if (a === bId && b === aId) {
      return [{ x: nodeById.get(b).x, y: nodeById.get(b).y },
        ...[...mids].reverse().map(([x, y]) => ({ x, y })),
        { x: nodeById.get(a).x, y: nodeById.get(a).y }];
    }
  }
  return [];
}

const polylineLength = (pts) => {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y);
  return total;
};

// Shortest road route from a world point to a world point: walk to the
// nearest junction, ride the graph, then step off to the target.
export function planRoute(fromX, fromY, toX, toY) {
  const nearest = (x, y) => {
    let best = ROAD_NODES[0], bestD = Infinity;
    for (const n of ROAD_NODES) {
      const d = dist(x, y, n.x, n.y);
      if (d < bestD) { bestD = d; best = n; }
    }
    return best;
  };
  const start = nearest(fromX, fromY);
  const goal = nearest(toX, toY);
  // Dijkstra over the small graph.
  const prev = new Map([[start.id, null]]);
  const cost = new Map([[start.id, 0]]);
  const open = [start.id];
  while (open.length) {
    open.sort((a, b) => cost.get(a) - cost.get(b));
    const cur = open.shift();
    if (cur === goal.id) break;
    for (const [a, b] of ROAD_EDGES) {
      const other = a === cur ? b : b === cur ? a : null;
      if (!other) continue;
      const w = polylineLength(edgePoints(cur, other));
      const next = cost.get(cur) + w;
      if (next < (cost.get(other) ?? Infinity)) {
        cost.set(other, next);
        prev.set(other, cur);
        open.push(other);
      }
    }
  }
  const chain = [];
  for (let cur = goal.id; cur; cur = prev.get(cur)) chain.unshift(cur);
  const points = [{ x: fromX, y: fromY }];
  for (let i = 0; i < chain.length - 1; i++) {
    for (const p of edgePoints(chain[i], chain[i + 1])) points.push(p);
  }
  if (chain.length === 1) points.push({ x: start.x, y: start.y });
  points.push({ x: toX, y: toY });
  // Drop near-duplicate joints so the dashed line draws cleanly.
  const clean = points.filter((p, i) => i === 0 || dist(p.x, p.y, points[i - 1].x, points[i - 1].y) > 24);
  return { points: clean, length: polylineLength(clean) };
}

// The River Liss runs from Frostbell down through Stonebridge to Glassmere.
export const RIVER = [
  { x: 2520, y: 380 }, { x: 2720, y: 900 }, { x: 2900, y: 1400 },
  { x: 2900, y: 1650 }, { x: 3050, y: 1950 }, { x: 3220, y: 2120 },
];

export const LAKE = { x: 3350, y: 2220, rx: 430, ry: 270 };

// Which country is underfoot? Drives ground colour, speed and weather feel.
export function biomeAt(x, y) {
  const lakeD = ((x - LAKE.x) / LAKE.rx) ** 2 + ((y - LAKE.y) / LAKE.ry) ** 2;
  if (lakeD < 1) return "lake";
  if (y < 820 - Math.sin(x / 700) * 120) return "snow";
  if (x > 3850 && y > 2150) return "desert";
  if (x < 2150 && y < 1950) return "forest";
  if (x > 4150 && y < 1500) return "coast";
  return "meadow";
}

export function nearRiver(x, y, slack = 0) {
  for (let i = 1; i < RIVER.length; i++) {
    const a = RIVER[i - 1], b = RIVER[i];
    const t = clamp(((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) /
      ((b.x - a.x) ** 2 + (b.y - a.y) ** 2), 0, 1);
    if (dist(x, y, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t) < 62 + slack) return true;
  }
  return false;
}

// On a road the runabout flies; off it, the vale pushes back a little.
export function onRoad(x, y, slack = 0) {
  for (const [a, b] of ROAD_EDGES) {
    const pts = edgePoints(a, b);
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i];
      const t = clamp(((x - p.x) * (q.x - p.x) + (y - p.y) * (q.y - p.y)) /
        ((q.x - p.x) ** 2 + (q.y - p.y) ** 2), 0, 1);
      if (dist(x, y, p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t) < 52 + slack) return true;
    }
  }
  return false;
}

// ---- Scenery placement -----------------------------------------------------
// Everything solid registers a circle collider; everything pretty registers
// a draw item. Generation avoids roads, water and landmark doorsteps.

// The courier's doorstep and the runabout's parking spot stay clear, so the
// first minute of the game never starts inside a house or a tree.
const SPAWN_CLEAR = [
  { x: 1010, y: 3035, r: 175 },
  { x: 1300, y: 3045, r: 175 },
];

function clearOfRoadsAndWater(x, y, margin) {
  if (biomeAt(x, y) === "lake" || nearRiver(x, y, margin)) return false;
  for (const l of LANDMARKS) if (dist(x, y, l.x, l.y) < 150) return false;
  for (const s of SPAWN_CLEAR) if (dist(x, y, s.x, s.y) < s.r) return false;
  // Keep trunks and boulders well out of the driving lane.
  return !onRoad(x, y, margin + 58);
}

export function buildScenery(seed = 20261224) {
  const rng = makeRng(seed);
  const items = [];      // {kind, x, y, r, tone, sway}
  const colliders = [];  // {x, y, r}
  const place = (kind, x, y, r, solid) => {
    items.push({ kind, x, y, r, tone: rng(), sway: rng() * Math.PI * 2 });
    if (solid) colliders.push({ x, y, r: r * 0.62 });
  };

  // Forests and scattered trees, denser in Pinewatch country.
  for (let i = 0; i < 1500; i++) {
    const x = 90 + rng() * (WORLD_W - 180);
    const y = 90 + rng() * (WORLD_H - 180);
    const biome = biomeAt(x, y);
    const density = biome === "forest" ? 0.92 : biome === "meadow" ? 0.34 :
      biome === "snow" ? 0.3 : biome === "coast" ? 0.16 : 0.03;
    if (rng() > density || !clearOfRoadsAndWater(x, y, 26)) continue;
    const kind = biome === "snow" ? "snowpine" : biome === "desert" ? "cactus" :
      biome === "coast" ? "palm" : rng() < 0.62 ? "pine" : "oak";
    place(kind, x, y, 30 + rng() * 26, true);
  }
  // Rocks, boulders and standing stones.
  for (let i = 0; i < 260; i++) {
    const x = 80 + rng() * (WORLD_W - 160);
    const y = 80 + rng() * (WORLD_H - 160);
    if (!clearOfRoadsAndWater(x, y, 10)) continue;
    place(rng() < 0.16 ? "standingstone" : "rock", x, y, 16 + rng() * 30, true);
  }
  // Flower meadows, grass tufts, reeds and thorn patches (the hazard).
  const thorns = [];
  for (let i = 0; i < 900; i++) {
    const x = 70 + rng() * (WORLD_W - 140);
    const y = 70 + rng() * (WORLD_H - 140);
    const biome = biomeAt(x, y);
    if (biome === "lake" || nearRiver(x, y, 4)) continue;
    if (biome === "desert") { place("dunegrass", x, y, 14 + rng() * 12, false); continue; }
    if (biome === "snow") continue;
    const roll = rng();
    if (roll < 0.4) place("flowers", x, y, 16 + rng() * 18, false);
    else if (roll < 0.9) place("grass", x, y, 13 + rng() * 13, false);
    else if (clearOfRoadsAndWater(x, y, 30)) {
      place("thorn", x, y, 34 + rng() * 22, false);
      thorns.push({ x, y, r: 40 });
    }
  }
  // Houses: a ring for Bramblewick, a hamlet at the farm and the oasis.
  const houses = [];
  const houseRing = (cx, cy, count, spread, palette) => {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rng() * 0.5;
      const d = spread * (0.72 + rng() * 0.55);
      const x = cx + Math.cos(a) * d;
      const y = cy + Math.sin(a) * d * 0.82;
      if (onRoad(x, y, 72)) continue;
      if (SPAWN_CLEAR.some((s) => dist(x, y, s.x, s.y) < s.r + 40)) continue;
      const w = 74 + rng() * 44, h = 60 + rng() * 34;
      houses.push({ x, y, w, h, tone: rng(), palette });
      colliders.push({ x, y, r: Math.max(w, h) * 0.46 });
    }
  };
  houseRing(950, 2950, 13, 235, "town");
  houseRing(2150, 3050, 6, 190, "farm");
  houseRing(4450, 3050, 7, 205, "oasis");
  houseRing(3650, 1150, 4, 175, "farm");
  // Farm fields beside Millbrook: striped rectangles render.js paints.
  const fields = [
    { x: 1850, y: 2820, w: 330, h: 190, crop: "wheat" },
    { x: 2320, y: 3260, w: 360, h: 200, crop: "green" },
    { x: 1820, y: 3260, w: 280, h: 180, crop: "plough" },
  ];
  // Lamp posts along town streets and at every landmark: night-time glow.
  const lamps = [];
  for (const l of LANDMARKS) {
    lamps.push({ x: l.x - 70, y: l.y + 56 }, { x: l.x + 70, y: l.y + 56 });
  }
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    lamps.push({ x: 950 + Math.cos(a) * 165, y: 2950 + Math.sin(a) * 140 });
  }
  items.sort((a, b) => a.y - b.y);
  return { items, colliders, houses, fields, lamps, thorns };
}

// Glowshards: the vale's small treasure, worth coins and quest progress.
export function buildShards(seed = 777) {
  const rng = makeRng(seed);
  const shards = [];
  while (shards.length < 72) {
    const x = 120 + rng() * (WORLD_W - 240);
    const y = 120 + rng() * (WORLD_H - 240);
    if (biomeAt(x, y) === "lake" || nearRiver(x, y, 8)) continue;
    // A rich seam through Pinewatch for the gathering quest.
    shards.push({ x, y, taken: false, phase: rng() * Math.PI * 2 });
  }
  for (let i = 0; i < 16; i++) {
    const a = rng() * Math.PI * 2, d = 120 + rng() * 520;
    shards.push({
      x: clamp(1450 + Math.cos(a) * d, 90, WORLD_W - 90),
      y: clamp(1350 + Math.sin(a) * d * 0.8, 90, WORLD_H - 90),
      taken: false, phase: rng() * Math.PI * 2,
    });
  }
  return shards;
}

// Folk of the vale. Each keeps to a home landmark and has something to say.
export const NPC_DEFS = [
  { name: "Postmaster Wren", home: "bramblewick", coat: "#7a4a8c", line: "Letters first, questions later. That is the courier way." },
  { name: "Baker Odile", home: "bramblewick", coat: "#c46a3a", line: "Take a bun for the road. The road takes everything else." },
  { name: "Old Fenwick", home: "bramblewick", coat: "#4a6b8c", line: "Nine bells, nine silences. You will fix the loudest one." },
  { name: "Farmer Bram", home: "millbrook", coat: "#5d7d3a", line: "Wheat is high, runabout is fuelled, sky is honest." },
  { name: "Mina the Miller", home: "millbrook", coat: "#b04a5a", line: "Glowshards fell in Pinewatch again. Pretty, and worth coin." },
  { name: "Ranger Sella", home: "pinewatch", coat: "#2f6b4f", line: "Mind the thorn patches. They mind you right back." },
  { name: "Hermit Corv", home: "cinder", coat: "#555049", line: "The mine remembers every ember. So do I." },
  { name: "Sister Lumen", home: "frostbell", coat: "#dfe8f2", line: "Ring nothing up here. The snow is listening." },
  { name: "Miller Joss", home: "windmill", coat: "#8c6a2f", line: "Wind from the west means rain by supper." },
  { name: "Fisher Ana", home: "glassmere", coat: "#2f7d8c", line: "Glassmere shows the sky better than the sky does." },
  { name: "Bridge-keeper Tam", home: "stonebridge", coat: "#6b5a8c", line: "Cross dry, arrive kind. Bridge rules." },
  { name: "Dune-guide Yasmin", home: "dunehaven", coat: "#c98a2d", line: "Sand keeps no footprints. That is its mercy." },
  { name: "Keeper Hollis", home: "emberlight", coat: "#a83a32", line: "My light is for travellers, not ships. Ships know better." },
  { name: "Cartwright Pip", home: "bramblewick", coat: "#3a7d6b", line: "Your runabout purrs like a kettle. Press E and off you go." },
];
