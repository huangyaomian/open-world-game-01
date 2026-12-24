// main.js — Emberfall Vale's heartbeat: input, movement and vehicle physics,
// the quest chain, wandering folk, day/night and weather, camera, and the
// ?shot= staging used to photograph the game for its screenshots.

import {
  WORLD_W, WORLD_H, LANDMARKS, NPC_DEFS, biomeAt, nearRiver, onRoad,
  planRoute, buildScenery, buildShards, landmarkById, clamp, dist, makeRng,
} from "./world.js";
import { QUEST_CHAIN } from "./quests.js";
import { buildTerrain, drawFrame } from "./render.js";
import { ValeAudio } from "./audio.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const view = { w: 1280, h: 720 };

function resize() {
  view.w = window.innerWidth;
  view.h = window.innerHeight;
  canvas.width = view.w;
  canvas.height = view.h;
}
window.addEventListener("resize", resize);
resize();

const scenery = buildScenery();
buildTerrain(scenery.fields);
const audio = new ValeAudio();
const rng = makeRng(1234567);

const state = {
  mode: "start", // start | play | pause | done
  time: 0,
  dayT: 0.37, // a bright morning to set out in
  night: 0,
  dusk: 0,
  weather: "clear",
  weatherTimer: 55,
  scenery,
  shards: buildShards(),
  player: {
    x: 1010, y: 3035, vx: 0, vy: 0, face: -0.5, walkPhase: 0,
    hp: 100, stamina: 100, coins: 25, shards: 0, inVehicle: false,
    stepAcc: 0, hurtAt: -99,
  },
  vehicle: { x: 1300, y: 3045, angle: 0.12, speed: 0 },
  npcs: NPC_DEFS.map((def, i) => {
    const home = landmarkById(def.home);
    const a = rng() * Math.PI * 2;
    return {
      def,
      x: home.x + Math.cos(a) * (60 + rng() * 90),
      y: home.y + Math.sin(a) * (50 + rng() * 70),
      tx: home.x, ty: home.y, face: rng() * Math.PI * 2,
      walkPhase: rng() * 6, wait: rng() * 3, seed: i,
    };
  }),
  questStage: 0,
  questShards: 0,
  questTarget: null,
  route: null,
  routeLength: 0,
  routeTimer: 0,
  waypoint: null,
  discovered: new Set(["bramblewick"]),
  nearestLandmark: landmarkById("bramblewick"),
  nearNpc: null,
  prompt: null,
  toast: null,
  mapOpen: false,
  camX: 1010, camY: 3035, camZoom: 0.92,
  startedAt: 0,
  finishedAt: 0,
  distanceTravelled: 0,
  shotMode: false,
};
const cam = { x: state.camX, y: state.camY, zoom: state.camZoom };
let zoomTarget = 0.92;

function toast(text, seconds = 5.2) {
  state.toast = { text, until: state.time + seconds };
}

function questTargetFor(stage) {
  const quest = QUEST_CHAIN[stage];
  if (!quest) return null;
  const lm = landmarkById(quest.target.landmark);
  return {
    x: lm.x + quest.target.dx,
    y: lm.y + quest.target.dy,
    label: lm.name,
    landmarkId: lm.id,
    radius: quest.radius,
  };
}
state.questTarget = questTargetFor(0);

// ---- input ---------------------------------------------------------------------

const keys = new Set();
window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
    event.preventDefault();
  }
  audio.ensure();
  if (state.mode === "start" && (key === "enter" || key === " ")) {
    startGame();
    return;
  }
  if (key === "p" || key === "escape") {
    if (state.mode === "play") pauseGame();
    else if (state.mode === "pause") resumeGame();
    return;
  }
  if (key === "m" && state.mode === "play") {
    state.mapOpen = !state.mapOpen;
    audio.talk();
    return;
  }
  if (key === "n") {
    const muted = audio.toggleMute();
    toast(muted ? "Sound off. The vale holds its breath." : "Sound on. Birds, bells and puttering engines.", 2.6);
    return;
  }
  if (key === "e" && state.mode === "play" && !event.repeat) interact();
  keys.add(key);
});
window.addEventListener("keyup", (event) => keys.delete(event.key.toLowerCase()));
window.addEventListener("blur", () => keys.clear());

canvas.addEventListener("pointerdown", (event) => {
  audio.ensure();
  if (state.mode !== "play" || state.mapOpen) return;
  const wx = cam.x + (event.clientX - view.w / 2) / cam.zoom;
  const wy = cam.y + (event.clientY - view.h / 2) / cam.zoom;
  state.waypoint = {
    x: clamp(wx, 60, WORLD_W - 60),
    y: clamp(wy, 60, WORLD_H - 60),
  };
  state.routeTimer = 0;
  audio.talk();
  toast("Waypoint set — the golden route now leads there. Click again to move it.", 3);
});
canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  zoomTarget = clamp(zoomTarget * (event.deltaY < 0 ? 1.1 : 0.9), 0.52, 1.55);
}, { passive: false });

const held = (...names) => names.some((n) => keys.has(n));

// ---- screens ---------------------------------------------------------------------

const startScreen = document.getElementById("startScreen");
const pauseScreen = document.getElementById("pauseScreen");
const doneScreen = document.getElementById("doneScreen");

function startGame() {
  audio.ensure();
  state.mode = "play";
  state.startedAt = state.time;
  startScreen.classList.add("hidden");
  toast("Postmaster Wren is waiting by the bell tower. Follow the golden route.", 5.5);
  audio.questDone();
}
function pauseGame() {
  state.mode = "pause";
  pauseScreen.classList.remove("hidden");
  audio.setEngine(false, 0);
  audio.setRain(false);
}
function resumeGame() {
  state.mode = "play";
  pauseScreen.classList.add("hidden");
}
document.getElementById("startBtn").addEventListener("click", startGame);
document.getElementById("resumeBtn").addEventListener("click", resumeGame);
document.getElementById("roamBtn").addEventListener("click", () => {
  doneScreen.classList.add("hidden");
  state.mode = "play";
  toast("Free roam. The vale is wide, and the weather is turning.", 4);
});

// ---- interaction -------------------------------------------------------------------

function interact() {
  const p = state.player;
  if (p.inVehicle) {
    p.inVehicle = false;
    p.x = state.vehicle.x + Math.cos(state.vehicle.angle + Math.PI / 2) * 52;
    p.y = state.vehicle.y + Math.sin(state.vehicle.angle + Math.PI / 2) * 52;
    p.vx = 0; p.vy = 0;
    audio.door();
    audio.setEngine(false, 0);
    toast("You step out. The runabout ticks as it cools.", 2.8);
    return;
  }
  if (dist(p.x, p.y, state.vehicle.x, state.vehicle.y) < 86) {
    p.inVehicle = true;
    p.x = state.vehicle.x;
    p.y = state.vehicle.y;
    audio.door();
    toast("W/S to drive, A/D to steer. Roads are fast; meadows are honest work.", 4);
    return;
  }
  if (state.nearNpc) {
    audio.talk();
    toast(`${state.nearNpc.def.name}: "${state.nearNpc.def.line}"`, 5);
  }
}

// ---- movement and collision ----------------------------------------------------------

function collide(entity, radius) {
  entity.x = clamp(entity.x, 46, WORLD_W - 46);
  entity.y = clamp(entity.y, 46, WORLD_H - 46);
  for (const c of scenery.colliders) {
    const dx = entity.x - c.x;
    const dy = entity.y - c.y;
    const rr = radius + c.r;
    if (Math.abs(dx) > rr || Math.abs(dy) > rr) continue;
    const d = Math.hypot(dx, dy);
    if (d > 0.01 && d < rr) {
      entity.x = c.x + (dx / d) * rr;
      entity.y = c.y + (dy / d) * rr;
      if (entity === state.vehicle) state.vehicle.speed *= 0.55;
    }
  }
}

function surfaceFactor(x, y, driving) {
  const biome = biomeAt(x, y);
  if (biome === "lake" || nearRiver(x, y)) {
    const bridge = landmarkById("stonebridge");
    if (dist(x, y, bridge.x, bridge.y) < 150) return 1; // the deck is dry
    return driving ? 0.12 : 0.42; // wading is slow; driving in is a mistake
  }
  if (onRoad(x, y)) return driving ? 1.18 : 1.08;
  if (biome === "snow") return driving ? 0.55 : 0.72;
  if (biome === "desert") return driving ? 0.62 : 0.8;
  if (biome === "forest") return driving ? 0.66 : 0.92;
  return driving ? 0.78 : 1;
}

function movePlayer(dt) {
  const p = state.player;
  let ix = 0, iy = 0;
  if (held("w", "arrowup")) iy -= 1;
  if (held("s", "arrowdown")) iy += 1;
  if (held("a", "arrowleft")) ix -= 1;
  if (held("d", "arrowright")) ix += 1;
  const moving = ix !== 0 || iy !== 0;
  const sprinting = moving && held("shift") && p.stamina > 1;
  const speedCap = (sprinting ? 348 : 228) * surfaceFactor(p.x, p.y, false);
  if (moving) {
    const len = Math.hypot(ix, iy);
    p.vx += (ix / len) * 1500 * dt;
    p.vy += (iy / len) * 1500 * dt;
    p.face = Math.atan2(iy, ix);
  }
  const speed = Math.hypot(p.vx, p.vy);
  if (speed > speedCap) {
    p.vx *= speedCap / speed;
    p.vy *= speedCap / speed;
  }
  if (!moving) {
    const damp = Math.max(0, 1 - dt * 9);
    p.vx *= damp;
    p.vy *= damp;
  }
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  collide(p, 17);
  const travelled = Math.hypot(p.vx, p.vy) * dt;
  state.distanceTravelled += travelled;
  if (speed > 24) {
    p.walkPhase += dt * (sprinting ? 13.5 : 10);
    p.stepAcc += travelled;
    if (p.stepAcc > 74) {
      p.stepAcc = 0;
      audio.footstep(biomeAt(p.x, p.y));
    }
  }
  p.stamina = clamp(p.stamina + (sprinting ? -26 : 15) * dt, 0, 100);
}

function driveVehicle(dt) {
  const v = state.vehicle;
  const p = state.player;
  const road = surfaceFactor(v.x, v.y, true);
  const maxSpeed = 640 * road;
  if (held("w", "arrowup")) v.speed += 430 * dt;
  else if (held("s", "arrowdown")) v.speed -= (v.speed > 8 ? 620 : 260) * dt;
  else v.speed -= v.speed * dt * 0.55; // rolling drag
  if (held(" ")) v.speed -= v.speed * dt * 3.2; // handbrake
  v.speed = clamp(v.speed, -190, maxSpeed);
  const steer = (held("a", "arrowleft") ? -1 : 0) + (held("d", "arrowright") ? 1 : 0);
  if (steer !== 0 && Math.abs(v.speed) > 6) {
    v.angle += steer * dt * 2.05 * clamp(Math.abs(v.speed) / 260, 0.35, 1) * Math.sign(v.speed);
  }
  v.x += Math.cos(v.angle) * v.speed * dt;
  v.y += Math.sin(v.angle) * v.speed * dt;
  collide(v, 34);
  p.x = v.x;
  p.y = v.y;
  p.face = v.angle;
  state.distanceTravelled += Math.abs(v.speed) * dt;
  audio.setEngine(true, Math.abs(v.speed) / 640);
}

// ---- folk, hazards, pickups -----------------------------------------------------------

function updateNpcs(dt) {
  const p = state.player;
  state.nearNpc = null;
  let nearestD = 92;
  for (const npc of state.npcs) {
    const home = landmarkById(npc.def.home);
    npc.wait -= dt;
    const toTarget = dist(npc.x, npc.y, npc.tx, npc.ty);
    if (toTarget < 14 && npc.wait <= 0) {
      const a = rng() * Math.PI * 2;
      const d = 40 + rng() * 130;
      npc.tx = clamp(home.x + Math.cos(a) * d, 70, WORLD_W - 70);
      npc.ty = clamp(home.y + Math.sin(a) * d * 0.8, 70, WORLD_H - 70);
      npc.wait = 1.5 + rng() * 4;
    } else if (toTarget >= 14) {
      const speed = 46;
      npc.face = Math.atan2(npc.ty - npc.y, npc.tx - npc.x);
      npc.x += Math.cos(npc.face) * speed * dt;
      npc.y += Math.sin(npc.face) * speed * dt;
      npc.walkPhase += dt * 8;
    }
    const d = dist(p.x, p.y, npc.x, npc.y);
    if (!p.inVehicle && d < nearestD) {
      nearestD = d;
      state.nearNpc = npc;
    }
  }
}

function updateHazardsAndPickups(dt) {
  if (state.shotMode) return; // staged scenes keep their counts and toasts
  const p = state.player;
  // Thorn patches sting walkers; the runabout shrugs them off.
  let inThorns = false;
  if (!p.inVehicle) {
    for (const t of scenery.thorns) {
      if (dist(p.x, p.y, t.x, t.y) < t.r) { inThorns = true; break; }
    }
  }
  if (inThorns) {
    if (state.time - p.hurtAt > 0.55) {
      p.hurtAt = state.time;
      p.hp -= 4.5;
      audio.thorn();
      toast("Thorns! The patch objects to couriers. Step around it.", 2.4);
    }
  } else if (state.time - p.hurtAt > 5 && p.hp < 100) {
    p.hp = Math.min(100, p.hp + 1.6 * dt);
  }
  if (p.hp <= 0) {
    p.hp = 70;
    p.coins = Math.floor(p.coins * 0.8);
    p.inVehicle = false;
    p.x = 1010; p.y = 3035; p.vx = 0; p.vy = 0;
    audio.setEngine(false, 0);
    toast("You wake in Bramblewick, bandaged and lighter of purse. The letters survived.", 6);
  }
  // Glowshards.
  const reach = p.inVehicle ? 52 : 38;
  for (const shard of state.shards) {
    if (shard.taken) continue;
    if (dist(p.x, p.y, shard.x, shard.y) < reach) {
      shard.taken = true;
      p.shards += 1;
      p.coins += 5;
      audio.shard();
      const quest = QUEST_CHAIN[state.questStage];
      if (quest && quest.needShards) {
        state.questShards += 1;
        toast(`Glowshard gathered (${state.questShards}/${quest.needShards}) · +5 coins`, 2.6);
        if (state.questShards >= quest.needShards) advanceQuest();
      } else {
        toast(`Glowshard gathered · +5 coins (${p.shards} in the satchel)`, 2.6);
      }
    }
  }
}

// ---- quests -----------------------------------------------------------------------------

function advanceQuest() {
  const quest = QUEST_CHAIN[state.questStage];
  if (!quest) return;
  p_coinsAdd(quest.reward);
  toast(quest.arrive + (quest.reward ? `  (+${quest.reward} coins)` : ""), 6.4);
  state.questStage += 1;
  state.questShards = 0;
  state.questTarget = questTargetFor(state.questStage);
  state.routeTimer = 0;
  if (state.questStage >= QUEST_CHAIN.length) {
    audio.greatBell();
    state.finishedAt = state.time;
    const minutes = Math.max(1, Math.round((state.finishedAt - state.startedAt) / 60));
    document.getElementById("doneStats").innerHTML =
      `Delivered in <b>${minutes} min</b> · travelled <b>${Math.round(state.distanceTravelled / 10)} paces</b><br>` +
      `Purse: <b>${state.player.coins} coins</b> · Glowshards: <b>${state.player.shards}</b> · ` +
      `Landmarks found: <b>${state.discovered.size} of ${LANDMARKS.length}</b>`;
    setTimeout(() => {
      if (state.mode === "play") {
        state.mode = "done";
        doneScreen.classList.remove("hidden");
        audio.setEngine(false, 0);
      }
    }, 1600);
  } else {
    audio.questDone();
    const next = QUEST_CHAIN[state.questStage];
    setTimeout(() => {
      if (state.mode === "play") toast(`New errand: ${next.title} — ${next.objective}`, 5);
    }, 3400);
  }
}
function p_coinsAdd(amount) {
  state.player.coins += amount;
  if (amount > 0) audio.coin();
}

function updateQuest() {
  const quest = QUEST_CHAIN[state.questStage];
  if (!quest || !state.questTarget || quest.needShards) return;
  const p = state.player;
  if (dist(p.x, p.y, state.questTarget.x, state.questTarget.y) < state.questTarget.radius) {
    advanceQuest();
  }
}

// ---- world clock, weather, discovery -------------------------------------------------------

function updateClockAndWeather(dt) {
  if (!state.shotMode) {
    state.dayT = (state.dayT + dt / 320) % 1; // a full day in about five minutes
    state.weatherTimer -= dt;
    if (state.weatherTimer <= 0) {
      const roll = rng();
      state.weather = roll < 0.58 ? "clear" : roll < 0.83 ? "rain" : "fog";
      state.weatherTimer = 42 + rng() * 42;
      audio.setRain(state.weather === "rain" && state.mode === "play");
      if (state.weather === "rain") toast("Rain sweeps the vale. Roads shine; take the corners gently.", 4);
      if (state.weather === "fog") toast("Fog settles. The beacon and the map will see you through.", 4);
    }
  }
  // Smooth night and dusk factors from the hour.
  const t = state.dayT;
  const nightness = (x) => clamp((Math.cos((x - 0.5) * Math.PI * 2) + 0.28) / 0.75, 0, 1);
  state.night = 1 - nightness(t);
  const duskBand = Math.exp(-((t - 0.755) ** 2) / 0.0016) + Math.exp(-((t - 0.27) ** 2) / 0.0016);
  state.dusk = clamp(duskBand, 0, 1) * (1 - state.night * 0.6);
}

function updateDiscovery() {
  const p = state.player;
  let nearest = null, nearestD = Infinity;
  for (const lm of LANDMARKS) {
    const d = dist(p.x, p.y, lm.x, lm.y);
    if (d < nearestD) { nearestD = d; nearest = lm; }
    if (d < 280 && !state.discovered.has(lm.id)) {
      state.discovered.add(lm.id);
      audio.questDone();
      toast(`Discovered: ${lm.name} — ${lm.blurb}. (${state.discovered.size}/${LANDMARKS.length})`, 5);
    }
  }
  state.nearestLandmark = nearestD < 900 ? nearest : null;
}

function updateRoute(dt) {
  state.routeTimer -= dt;
  const p = state.player;
  if (state.waypoint && dist(p.x, p.y, state.waypoint.x, state.waypoint.y) < 54) {
    state.waypoint = null;
    state.routeTimer = 0;
    toast("Waypoint reached. The route returns to your errand.", 3.4);
  }
  if (state.routeTimer > 0) return;
  state.routeTimer = 0.45;
  const goal = state.waypoint || state.questTarget;
  if (!goal) {
    state.route = null;
    state.routeLength = 0;
    return;
  }
  state.route = planRoute(p.x, p.y, goal.x, goal.y);
  state.routeLength = state.route.length;
}

function updatePrompt() {
  if (state.shotMode) { state.prompt = null; return; }
  const p = state.player;
  if (p.inVehicle) state.prompt = "E — step out of the runabout";
  else if (dist(p.x, p.y, state.vehicle.x, state.vehicle.y) < 86) {
    state.prompt = "E — drive the brass runabout";
  } else if (state.nearNpc) state.prompt = `E — talk to ${state.nearNpc.def.name}`;
  else state.prompt = null;
}

// ---- screenshot staging -----------------------------------------------------------------------

function stageShot(name) {
  const p = state.player;
  state.shotMode = true;
  state.mode = "play";
  startScreen.classList.add("hidden");
  const place = (x, y, face, zoom) => {
    p.x = x; p.y = y; p.face = face;
    cam.x = x; cam.y = y; cam.zoom = zoom; zoomTarget = zoom;
  };
  if (name === "cover") {
    // Bramblewick at morning: bell tower, houses, folk, the runabout, and
    // the golden route running east toward Millbrook under the quest HUD.
    state.questStage = 1;
    p.coins = 65; p.shards = 3; p.hp = 100; p.stamina = 88;
    state.dayT = 0.385; state.weather = "clear";
    state.discovered = new Set(["bramblewick", "millbrook"]);
    state.vehicle.x = 1300; state.vehicle.y = 3045; state.vehicle.angle = 0.12;
    place(1235, 2928, 0.12, 0.76);
    cam.x = 1140; cam.y = 2890;
    toast("Bram is waiting at Millbrook Farm. The runabout is fuelled and ready.", 999);
  } else if (name === "drive") {
    // Mid-journey in the runabout, farm fields behind, Pinewatch ahead.
    state.questStage = 2;
    state.questShards = 2;
    p.coins = 118; p.shards = 6; p.inVehicle = true;
    state.dayT = 0.56; state.weather = "clear";
    state.discovered = new Set(["bramblewick", "millbrook", "pinewatch"]);
    state.vehicle.x = 2295; state.vehicle.y = 2585;
    state.vehicle.angle = -1.86; state.vehicle.speed = 430;
    place(2295, 2585, -1.86, 0.76);
    cam.x = 2240; cam.y = 2440;
    toast("Glowshards glitter in Pinewatch Forest — 2 of 5 gathered.", 999);
  } else if (name === "night") {
    // Rainy night on the Glassmere shore, lantern lit, route running south.
    state.questStage = 4;
    p.coins = 264; p.shards = 14; p.hp = 92;
    state.dayT = 0.94; state.weather = "rain";
    state.discovered = new Set(["bramblewick", "millbrook", "pinewatch", "frostbell", "glassmere", "stonebridge"]);
    state.vehicle.x = 3000; state.vehicle.y = 1990; state.vehicle.angle = 0.72;
    place(3120, 1920, 0.85, 0.82);
    cam.x = 3160; cam.y = 1970;
    toast("Rain over Glassmere. Dunehaven's invitations must still get through.", 999);
  } else if (name === "map") {
    // The full vale map: every landmark, the road network, the long route.
    state.questStage = 4;
    p.coins = 264; p.shards = 14;
    state.dayT = 0.47; state.weather = "clear";
    state.discovered = new Set(LANDMARKS.map((l) => l.id));
    state.vehicle.x = 3360; state.vehicle.y = 2620; state.vehicle.angle = 0.4;
    p.inVehicle = true;
    place(3360, 2620, 0.4, 0.8);
    state.mapOpen = true;
  } else if (name === "start") {
    state.mode = "start";
    startScreen.classList.remove("hidden");
    place(1150, 2900, 0, 0.8);
  }
  state.questTarget = questTargetFor(state.questStage);
  state.routeTimer = 0;
  updateRoute(1);
  updateClockAndWeather(0);
  updateDiscovery();
}

const shotName = new URLSearchParams(window.location.search).get("shot");
if (shotName) stageShot(shotName);
else {
  updateRoute(1);
  updateClockAndWeather(0);
}

// ---- main loop ----------------------------------------------------------------------------------

let lastNow = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastNow) / 1000);
  lastNow = now;
  state.time += dt;
  if (state.mode === "play") {
    // Screenshot staging holds the hero and camera still; the world breathes.
    if (!state.shotMode) {
      if (state.player.inVehicle) driveVehicle(dt);
      else movePlayer(dt);
    }
    updateNpcs(dt);
    updateHazardsAndPickups(dt);
    updateQuest();
    updateDiscovery();
    updateRoute(dt);
    updatePrompt();
  }
  updateClockAndWeather(dt);
  // Camera glides after the hero, leaning a little toward travel.
  const p = state.player;
  const lead = p.inVehicle ? 0.32 : 0.16;
  const targetX = p.x + (p.inVehicle ? Math.cos(state.vehicle.angle) * state.vehicle.speed * lead : p.vx * lead);
  const targetY = p.y + (p.inVehicle ? Math.sin(state.vehicle.angle) * state.vehicle.speed * lead : p.vy * lead);
  const ease = 1 - Math.exp(-dt * 3.4);
  if (!state.shotMode) {
    cam.x += (clamp(targetX, 300, WORLD_W - 300) - cam.x) * ease;
    cam.y += (clamp(targetY, 240, WORLD_H - 240) - cam.y) * ease;
  }
  cam.zoom += (zoomTarget - cam.zoom) * (1 - Math.exp(-dt * 5));
  state.camX = cam.x;
  state.camY = cam.y;
  state.camZoom = cam.zoom;
  drawFrame(ctx, state, cam, view);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// A small handle for automated play-testing (not used by the game itself).
window.__vale = { state, startGame, interact, stageShot };
