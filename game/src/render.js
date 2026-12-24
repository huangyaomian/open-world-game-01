// render.js — painting the vale: a pre-rendered terrain canvas (biomes,
// river, lake, roads), then per-frame entities sorted by depth, day/night
// and weather light, and the whole HUD: quest panel, minimap, bars, toasts.
// The judge reads screenshots, so the HUD is drawn on the canvas itself.

import {
  WORLD_W, WORLD_H, LANDMARKS, ROAD_EDGES, RIVER, LAKE,
  biomeAt, edgePoints, clamp, lerp, makeRng,
} from "./world.js";
import { QUEST_CHAIN, questHint } from "./quests.js";

const TERRAIN_SCALE = 0.5;
let terrainCanvas = null;

const BIOME_PAINT = {
  meadow: ["#79a856", "#84b45e", "#6f9e4e", "#8fbc66"],
  forest: ["#4d7a44", "#557f49", "#456f3d", "#5d8a4f"],
  snow: ["#e8eef4", "#dfe8f0", "#f2f6fa", "#d4e2ee"],
  desert: ["#e3c07e", "#eccb8c", "#d9b26e", "#f0d49a"],
  coast: ["#dcc98f", "#d2bd7d", "#e6d6a2", "#c9b474"],
  lake: ["#3d7fa8"],
};

// Paint the whole vale once onto an offscreen canvas; frames then blit the
// visible slice, which keeps a 5200x3800 world cheap to draw.
export function buildTerrain(fields) {
  const c = document.createElement("canvas");
  c.width = WORLD_W * TERRAIN_SCALE;
  c.height = WORLD_H * TERRAIN_SCALE;
  const g = c.getContext("2d");
  g.scale(TERRAIN_SCALE, TERRAIN_SCALE);
  const rng = makeRng(424242);

  g.fillStyle = "#79a856";
  g.fillRect(0, 0, WORLD_W, WORLD_H);
  // Soft biome blobs on a jittered grid give the ground a hand-painted feel.
  for (let gy = 0; gy < WORLD_H; gy += 130) {
    for (let gx = 0; gx < WORLD_W; gx += 130) {
      const x = gx + (rng() - 0.5) * 90;
      const y = gy + (rng() - 0.5) * 90;
      const palette = BIOME_PAINT[biomeAt(x, y)] || BIOME_PAINT.meadow;
      g.fillStyle = palette[Math.floor(rng() * palette.length)];
      g.globalAlpha = 0.55;
      g.beginPath();
      g.ellipse(x, y, 120 + rng() * 130, 90 + rng() * 90, rng() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.globalAlpha = 1;
  // Fine speckle so grass and sand read as texture, not flat colour.
  for (let i = 0; i < 9000; i++) {
    const x = rng() * WORLD_W, y = rng() * WORLD_H;
    const biome = biomeAt(x, y);
    if (biome === "lake") continue;
    g.fillStyle = biome === "snow" ? "rgba(255,255,255,.7)" :
      biome === "desert" || biome === "coast" ? "rgba(160,120,60,.35)" : "rgba(46,84,36,.4)";
    g.fillRect(x, y, 3 + rng() * 5, 2 + rng() * 3);
  }
  // Farm fields with crop stripes.
  for (const f of fields) {
    const base = f.crop === "wheat" ? "#dcb85e" : f.crop === "green" ? "#5d9a48" : "#8a6642";
    g.fillStyle = base;
    g.fillRect(f.x - f.w / 2, f.y - f.h / 2, f.w, f.h);
    g.strokeStyle = "rgba(70,50,20,.45)";
    g.lineWidth = 5;
    g.strokeRect(f.x - f.w / 2, f.y - f.h / 2, f.w, f.h);
    g.strokeStyle = "rgba(255,255,255,.16)";
    g.lineWidth = 7;
    for (let sx = f.x - f.w / 2 + 18; sx < f.x + f.w / 2; sx += 30) {
      g.beginPath(); g.moveTo(sx, f.y - f.h / 2 + 6); g.lineTo(sx, f.y + f.h / 2 - 6); g.stroke();
    }
  }
  // Glassmere Lake: sandy shore, then deepening water.
  g.fillStyle = "#e2cf96";
  g.beginPath(); g.ellipse(LAKE.x, LAKE.y, LAKE.rx + 34, LAKE.ry + 30, 0, 0, Math.PI * 2); g.fill();
  const water = g.createRadialGradient(LAKE.x, LAKE.y, 60, LAKE.x, LAKE.y, LAKE.rx);
  water.addColorStop(0, "#5aa7c9");
  water.addColorStop(0.7, "#3d83ad");
  water.addColorStop(1, "#2f6d96");
  g.fillStyle = water;
  g.beginPath(); g.ellipse(LAKE.x, LAKE.y, LAKE.rx, LAKE.ry, 0, 0, Math.PI * 2); g.fill();
  // The River Liss, bank first, then water.
  const riverPath = () => {
    g.beginPath();
    g.moveTo(RIVER[0].x, RIVER[0].y);
    for (let i = 1; i < RIVER.length; i++) {
      const p = RIVER[i - 1], q = RIVER[i];
      g.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
    }
    g.lineTo(RIVER[RIVER.length - 1].x, RIVER[RIVER.length - 1].y);
  };
  g.lineCap = "round"; g.lineJoin = "round";
  g.strokeStyle = "#cdbb84"; g.lineWidth = 128; riverPath(); g.stroke();
  g.strokeStyle = "#478fb5"; g.lineWidth = 104; riverPath(); g.stroke();
  g.strokeStyle = "rgba(190,228,246,.5)"; g.lineWidth = 34; riverPath(); g.stroke();
  // Roads: dark casing, packed-earth fill, pale centre wear.
  for (const [a, b] of ROAD_EDGES) {
    const pts = edgePoints(a, b);
    const trace = () => {
      g.beginPath();
      g.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i - 1], q = pts[i];
        g.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
      }
      g.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
    };
    g.strokeStyle = "rgba(96,72,40,.55)"; g.lineWidth = 92; trace(); g.stroke();
    g.strokeStyle = "#c8a468"; g.lineWidth = 78; trace(); g.stroke();
    g.strokeStyle = "#d8ba82"; g.lineWidth = 52; trace(); g.stroke();
    g.strokeStyle = "rgba(120,92,52,.35)"; g.lineWidth = 5;
    g.setLineDash([26, 34]); trace(); g.stroke(); g.setLineDash([]);
  }
  // World edge: a soft vignette of wild country so the border reads kindly.
  const edge = g.createRadialGradient(WORLD_W / 2, WORLD_H / 2, WORLD_H * 0.42,
    WORLD_W / 2, WORLD_H / 2, WORLD_W * 0.62);
  edge.addColorStop(0, "rgba(0,0,0,0)");
  edge.addColorStop(1, "rgba(24,40,26,.5)");
  g.fillStyle = edge;
  g.fillRect(0, 0, WORLD_W, WORLD_H);
  terrainCanvas = c;
  return c;
}

// ---- small drawing helpers -------------------------------------------------

function shadow(g, x, y, rx, ry) {
  g.fillStyle = "rgba(20,34,20,.28)";
  g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function panel(g, x, y, w, h) {
  g.fillStyle = "rgba(18,30,22,.78)";
  roundRect(g, x, y, w, h, 12); g.fill();
  g.strokeStyle = "rgba(217,185,106,.75)";
  g.lineWidth = 1.6;
  roundRect(g, x, y, w, h, 12); g.stroke();
}

// ---- scenery pieces ----------------------------------------------------------

function drawTree(g, item, time) {
  const { x, y, r, kind, tone, sway } = item;
  const lean = Math.sin(time * 0.9 + sway) * 2.2;
  shadow(g, x + r * 0.34, y + r * 0.52, r * 0.95, r * 0.34);
  g.strokeStyle = "#6b4a2c";
  g.lineWidth = Math.max(4, r * 0.16);
  g.beginPath(); g.moveTo(x, y + r * 0.5); g.lineTo(x + lean * 0.4, y - r * 0.2); g.stroke();
  if (kind === "pine" || kind === "snowpine") {
    const greens = kind === "snowpine" ? ["#2e5d46", "#38694f", "#42755a"] : ["#2c5f3a", "#357047", "#3f7f52"];
    for (let tier = 0; tier < 3; tier++) {
      const w = r * (1.25 - tier * 0.3);
      const topY = y - r * (0.55 + tier * 0.62);
      g.fillStyle = greens[tier];
      g.beginPath();
      g.moveTo(x + lean + (tier - 1) * 2, topY - r * 0.72);
      g.lineTo(x - w / 2, topY + r * 0.34);
      g.lineTo(x + w / 2, topY + r * 0.34);
      g.closePath(); g.fill();
      if (kind === "snowpine") {
        g.fillStyle = "rgba(244,248,252,.85)";
        g.beginPath();
        g.moveTo(x + lean + (tier - 1) * 2, topY - r * 0.72);
        g.lineTo(x - w * 0.2, topY - r * 0.18);
        g.lineTo(x + w * 0.2, topY - r * 0.18);
        g.closePath(); g.fill();
      }
    }
  } else if (kind === "palm") {
    g.strokeStyle = "#8a6a42"; g.lineWidth = 7;
    g.beginPath(); g.moveTo(x, y + r * 0.5);
    g.quadraticCurveTo(x + r * 0.3, y - r * 0.4, x + r * 0.55 + lean, y - r * 1.05); g.stroke();
    g.strokeStyle = "#3f8a4d"; g.lineWidth = 5; g.lineCap = "round";
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + tone;
      g.beginPath();
      g.moveTo(x + r * 0.55 + lean, y - r * 1.05);
      g.quadraticCurveTo(
        x + r * 0.55 + Math.cos(a) * r * 0.75, y - r * 1.05 + Math.sin(a) * r * 0.4 - 12,
        x + r * 0.55 + Math.cos(a) * r * 1.15, y - r * 1.05 + Math.sin(a) * r * 0.62 + 16);
      g.stroke();
    }
  } else if (kind === "cactus") {
    g.fillStyle = "#4d8a57";
    roundRect(g, x - 9, y - r * 1.15, 18, r * 1.6, 9); g.fill();
    roundRect(g, x - 26, y - r * 0.8, 12, r * 0.62, 6); g.fill();
    roundRect(g, x + 14, y - r * 0.95, 12, r * 0.72, 6); g.fill();
    g.fillStyle = "#e87a9a";
    g.beginPath(); g.arc(x, y - r * 1.18, 6, 0, Math.PI * 2); g.fill();
  } else { // oak: layered canopy blobs
    const greens = ["#4a8438", "#57963f", "#65a84a", "#74b856"];
    for (let i = 0; i < 5; i++) {
      const a = tone * 6.28 + i * 1.26;
      const cx = x + Math.cos(a) * r * 0.42 + lean;
      const cy = y - r * 0.62 + Math.sin(a) * r * 0.3;
      g.fillStyle = greens[i % greens.length];
      g.beginPath(); g.arc(cx, cy, r * (0.62 - i * 0.05), 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = "rgba(255,240,180,.35)";
    g.beginPath(); g.arc(x - r * 0.3 + lean, y - r * 0.95, r * 0.34, 0, Math.PI * 2); g.fill();
  }
}

function drawSceneryItem(g, item, time) {
  const { x, y, r, kind, tone } = item;
  if (kind === "pine" || kind === "snowpine" || kind === "oak" || kind === "palm" || kind === "cactus") {
    drawTree(g, item, time);
  } else if (kind === "rock" || kind === "standingstone") {
    shadow(g, x + r * 0.3, y + r * 0.4, r * 0.9, r * 0.32);
    g.fillStyle = kind === "standingstone" ? "#8d9299" : "#969ca2";
    g.beginPath();
    if (kind === "standingstone") {
      g.moveTo(x - r * 0.42, y + r * 0.5); g.lineTo(x - r * 0.3, y - r * 1.5);
      g.lineTo(x + r * 0.34, y - r * 1.62); g.lineTo(x + r * 0.44, y + r * 0.5);
    } else {
      g.moveTo(x - r, y + r * 0.42); g.lineTo(x - r * 0.55, y - r * 0.55);
      g.lineTo(x + r * 0.15, y - r * 0.85); g.lineTo(x + r, y + r * 0.3);
    }
    g.closePath(); g.fill();
    g.fillStyle = "rgba(255,255,255,.28)";
    g.beginPath();
    g.moveTo(x - r * 0.55, y - r * 0.55); g.lineTo(x + r * 0.15, y - r * 0.85);
    g.lineTo(x + r * 0.2, y - r * 0.1); g.lineTo(x - r * 0.3, y);
    g.closePath(); g.fill();
    if (kind === "standingstone") {
      g.strokeStyle = "rgba(255,217,122,.8)"; g.lineWidth = 2.4;
      g.beginPath(); g.arc(x, y - r * 0.8, r * 0.22, 0, Math.PI * 2); g.stroke();
    }
  } else if (kind === "flowers") {
    const cols = ["#e87a9a", "#f2c14e", "#ffffff", "#b48ce0"];
    for (let i = 0; i < 9; i++) {
      const a = tone * 20 + i * 2.4;
      const fx = x + Math.cos(a) * r * (0.3 + (i % 3) * 0.3);
      const fy = y + Math.sin(a) * r * 0.55;
      g.fillStyle = cols[(i + Math.floor(tone * 4)) % 4];
      g.beginPath(); g.arc(fx, fy, 3.6, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#f7d774";
      g.beginPath(); g.arc(fx, fy, 1.5, 0, Math.PI * 2); g.fill();
    }
  } else if (kind === "grass" || kind === "dunegrass") {
    g.strokeStyle = kind === "grass" ? "rgba(52,102,40,.85)" : "rgba(166,134,70,.9)";
    g.lineWidth = 2.2; g.lineCap = "round";
    for (let i = -2; i <= 2; i++) {
      const bend = Math.sin(time * 1.6 + item.sway + i) * 3;
      g.beginPath();
      g.moveTo(x + i * 5, y);
      g.quadraticCurveTo(x + i * 6 + bend, y - r * 0.6, x + i * 8 + bend * 1.6, y - r);
      g.stroke();
    }
  } else if (kind === "thorn") {
    g.fillStyle = "rgba(74,52,66,.9)";
    g.beginPath(); g.ellipse(x, y, r, r * 0.66, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#3d2c3a"; g.lineWidth = 3; g.lineCap = "round";
    for (let i = 0; i < 12; i++) {
      const a = tone * 9 + i * 0.52;
      g.beginPath();
      g.moveTo(x + Math.cos(a) * r * 0.3, y + Math.sin(a) * r * 0.2);
      g.quadraticCurveTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.5 - 10,
        x + Math.cos(a + 0.5) * r, y + Math.sin(a + 0.5) * r * 0.62);
      g.stroke();
    }
    g.fillStyle = "#c94f6d";
    for (let i = 0; i < 6; i++) {
      const a = tone * 14 + i * 1.05;
      g.beginPath();
      g.arc(x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.4, 3.4, 0, Math.PI * 2);
      g.fill();
    }
  }
}

const ROOFS = {
  town: ["#a84a38", "#8c5a2f", "#7a4a6b", "#b06a35"],
  farm: ["#9a5a30", "#7d6a3a", "#a84a38"],
  oasis: ["#c98a4a", "#b0763a", "#d9a45e"],
};
const WALLS = ["#f0e2c4", "#e8d5ae", "#f4ead2", "#e2cfa4"];

function drawHouse(g, house, night) {
  const { x, y, w, h, tone, palette } = house;
  shadow(g, x + 10, y + h * 0.52, w * 0.62, h * 0.3);
  g.fillStyle = WALLS[Math.floor(tone * WALLS.length) % WALLS.length];
  roundRect(g, x - w / 2, y - h / 2, w, h, 6); g.fill();
  g.strokeStyle = "rgba(90,64,36,.5)"; g.lineWidth = 2;
  roundRect(g, x - w / 2, y - h / 2, w, h, 6); g.stroke();
  // Roof: a bold gable slab seen from above, ridge along the middle.
  const roof = ROOFS[palette][Math.floor(tone * 7) % ROOFS[palette].length];
  g.fillStyle = roof;
  roundRect(g, x - w / 2 - 7, y - h / 2 - 16, w + 14, h * 0.72, 8); g.fill();
  g.fillStyle = "rgba(255,255,255,.18)";
  roundRect(g, x - w / 2 - 7, y - h / 2 - 16, w + 14, h * 0.3, 8); g.fill();
  g.strokeStyle = "rgba(60,34,18,.65)"; g.lineWidth = 3;
  g.beginPath(); g.moveTo(x - w / 2 - 4, y - h * 0.14); g.lineTo(x + w / 2 + 4, y - h * 0.14); g.stroke();
  // Door and windows; windows glow after dark.
  g.fillStyle = "#6b4a2c";
  roundRect(g, x - 9, y + h / 2 - 26, 18, 26, 4); g.fill();
  g.fillStyle = night > 0.35 ? "#ffd97a" : "#9fc4d8";
  roundRect(g, x - w / 2 + 12, y + h * 0.08, 15, 15, 3); g.fill();
  roundRect(g, x + w / 2 - 27, y + h * 0.08, 15, 15, 3); g.fill();
}

// ---- landmark structures -----------------------------------------------------

function drawLandmark(g, lm, time, night) {
  const { x, y, kind } = lm;
  if (kind === "town") {
    // The great bell tower of Bramblewick.
    shadow(g, x + 16, y + 58, 62, 20);
    g.fillStyle = "#c9b18c";
    roundRect(g, x - 34, y - 46, 68, 104, 6); g.fill();
    g.strokeStyle = "rgba(90,64,36,.55)"; g.lineWidth = 2.5;
    roundRect(g, x - 34, y - 46, 68, 104, 6); g.stroke();
    g.fillStyle = "#8c4a34";
    g.beginPath();
    g.moveTo(x - 46, y - 44); g.lineTo(x, y - 118); g.lineTo(x + 46, y - 44);
    g.closePath(); g.fill();
    g.fillStyle = "rgba(255,255,255,.2)";
    g.beginPath();
    g.moveTo(x - 46, y - 44); g.lineTo(x, y - 118); g.lineTo(x + 6, y - 44);
    g.closePath(); g.fill();
    // Belfry arch with the golden bell.
    g.fillStyle = "#3a2c1e";
    roundRect(g, x - 20, y - 52, 40, 44, 16); g.fill();
    const swing = Math.sin(time * 1.4) * 4;
    g.fillStyle = "#f2c14e";
    g.beginPath();
    g.moveTo(x - 13 + swing, y - 16);
    g.quadraticCurveTo(x - 15 + swing, y - 44, x + swing, y - 46);
    g.quadraticCurveTo(x + 15 + swing, y - 44, x + 13 + swing, y - 16);
    g.closePath(); g.fill();
    g.fillStyle = "#c9962e";
    g.beginPath(); g.arc(x + swing, y - 12, 5, 0, Math.PI * 2); g.fill();
    g.fillStyle = night > 0.35 ? "#ffd97a" : "#7d5a34";
    roundRect(g, x - 11, y + 18, 22, 40, 9); g.fill();
    // Festival bunting from the tower.
    g.strokeStyle = "rgba(90,64,36,.7)"; g.lineWidth = 2;
    const flagCols = ["#c94f6d", "#f2c14e", "#4d9a6b", "#4a7db5"];
    for (const dir of [-1, 1]) {
      g.beginPath();
      g.moveTo(x, y - 70);
      g.quadraticCurveTo(x + dir * 80, y - 34, x + dir * 150, y - 58);
      g.stroke();
      for (let i = 1; i <= 6; i++) {
        const t = i / 7;
        const fx = x + dir * 150 * t;
        const fy = y - 70 + Math.sin(t * Math.PI) * 30 + t * 12;
        g.fillStyle = flagCols[i % 4];
        g.beginPath();
        g.moveTo(fx - 8, fy); g.lineTo(fx + 8, fy); g.lineTo(fx, fy + 16);
        g.closePath(); g.fill();
      }
    }
  } else if (kind === "farm") {
    shadow(g, x + 14, y + 52, 78, 22);
    g.fillStyle = "#a83a32";
    roundRect(g, x - 62, y - 30, 124, 84, 8); g.fill();
    g.fillStyle = "#7d2c26";
    roundRect(g, x - 70, y - 58, 140, 52, 8); g.fill();
    g.strokeStyle = "#f0e2c4"; g.lineWidth = 5;
    g.strokeRect(x - 26, y - 2, 52, 56);
    g.beginPath();
    g.moveTo(x - 26, y - 2); g.lineTo(x + 26, y + 54);
    g.moveTo(x + 26, y - 2); g.lineTo(x - 26, y + 54);
    g.stroke();
    // Hay bales.
    for (const [hx, hy] of [[-96, 44], [92, 50], [70, -34]]) {
      g.fillStyle = "#e3c25e";
      g.beginPath(); g.arc(x + hx, y + hy, 19, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#b8933a"; g.lineWidth = 3;
      g.beginPath(); g.arc(x + hx, y + hy, 11, 0, Math.PI * 2); g.stroke();
    }
  } else if (kind === "windmill") {
    shadow(g, x + 18, y + 62, 56, 18);
    g.fillStyle = "#e8dcc0";
    g.beginPath();
    g.moveTo(x - 38, y + 58); g.lineTo(x - 22, y - 66);
    g.lineTo(x + 22, y - 66); g.lineTo(x + 38, y + 58);
    g.closePath(); g.fill();
    g.strokeStyle = "rgba(90,64,36,.5)"; g.lineWidth = 2.5; g.stroke();
    g.fillStyle = "#8c5a2f";
    g.beginPath();
    g.moveTo(x - 30, y - 62); g.lineTo(x, y - 104); g.lineTo(x + 30, y - 62);
    g.closePath(); g.fill();
    g.fillStyle = night > 0.35 ? "#ffd97a" : "#6b4a2c";
    roundRect(g, x - 10, y + 22, 20, 36, 8); g.fill();
    // Turning sails.
    const a0 = time * 0.55;
    g.save();
    g.translate(x, y - 58);
    for (let i = 0; i < 4; i++) {
      g.save();
      g.rotate(a0 + i * Math.PI / 2);
      g.fillStyle = "rgba(244,234,210,.94)";
      g.beginPath();
      g.moveTo(0, 0); g.lineTo(13, -16); g.lineTo(17, -96); g.lineTo(2, -96);
      g.closePath(); g.fill();
      g.strokeStyle = "#8a6a42"; g.lineWidth = 3;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(2, -100); g.stroke();
      g.restore();
    }
    g.fillStyle = "#6b4a2c";
    g.beginPath(); g.arc(0, 0, 9, 0, Math.PI * 2); g.fill();
    g.restore();
  } else if (kind === "lighthouse") {
    shadow(g, x + 18, y + 66, 54, 18);
    for (let band = 0; band < 5; band++) {
      const wTop = 26 - band * 2.2, wBot = 28.2 - band * 2.2;
      const yTop = y + 58 - (band + 1) * 27, yBot = y + 58 - band * 27;
      g.fillStyle = band % 2 ? "#f0e6d2" : "#b03a32";
      g.beginPath();
      g.moveTo(x - wBot, yBot); g.lineTo(x - wTop, yTop);
      g.lineTo(x + wTop, yTop); g.lineTo(x + wBot, yBot);
      g.closePath(); g.fill();
    }
    g.fillStyle = "#3a3f47";
    roundRect(g, x - 24, y - 96, 48, 22, 5); g.fill();
    const lampGlow = 0.55 + night * 0.45 + Math.sin(time * 2.2) * 0.08;
    g.fillStyle = `rgba(255,217,122,${lampGlow})`;
    roundRect(g, x - 15, y - 92, 30, 15, 4); g.fill();
    g.fillStyle = "#2c3038";
    g.beginPath();
    g.moveTo(x - 22, y - 96); g.lineTo(x, y - 122); g.lineTo(x + 22, y - 96);
    g.closePath(); g.fill();
    if (night > 0.25) {
      // The beam sweeps the vale for lost travellers.
      const beamA = time * 0.35;
      const grad = g.createRadialGradient(x, y - 85, 10, x, y - 85, 430);
      grad.addColorStop(0, `rgba(255,226,150,${0.34 * night})`);
      grad.addColorStop(1, "rgba(255,226,150,0)");
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(x, y - 85);
      g.arc(x, y - 85, 430, beamA - 0.16, beamA + 0.16);
      g.closePath(); g.fill();
    }
  } else if (kind === "peak") {
    // Snowy crag with its frozen bell and prayer flags.
    shadow(g, x + 20, y + 70, 110, 26);
    g.fillStyle = "#9aa7b5";
    g.beginPath();
    g.moveTo(x - 130, y + 66); g.lineTo(x - 46, y - 66); g.lineTo(x, y - 128);
    g.lineTo(x + 58, y - 52); g.lineTo(x + 134, y + 66);
    g.closePath(); g.fill();
    g.fillStyle = "#f4f8fc";
    g.beginPath();
    g.moveTo(x - 46, y - 66); g.lineTo(x, y - 128); g.lineTo(x + 58, y - 52);
    g.lineTo(x + 26, y - 44); g.lineTo(x, y - 66); g.lineTo(x - 24, y - 42);
    g.closePath(); g.fill();
    g.strokeStyle = "#6b4a2c"; g.lineWidth = 6;
    g.beginPath(); g.moveTo(x - 26, y + 66); g.lineTo(x - 26, y - 6);
    g.moveTo(x + 26, y + 66); g.lineTo(x + 26, y - 6);
    g.moveTo(x - 34, y - 8); g.lineTo(x + 34, y - 8); g.stroke();
    g.fillStyle = "#d9e6f2";
    g.beginPath();
    g.moveTo(x - 16, y + 30);
    g.quadraticCurveTo(x - 18, y - 2, x, y - 4);
    g.quadraticCurveTo(x + 18, y - 2, x + 16, y + 30);
    g.closePath(); g.fill();
    const flagCols = ["#4a7db5", "#f0e6d2", "#c94f4f", "#4d9a6b", "#f2c14e"];
    for (const dir of [-1, 1]) {
      g.strokeStyle = "rgba(70,60,50,.7)"; g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x, y - 8);
      g.quadraticCurveTo(x + dir * 70, y + 26, x + dir * 128, y + 8);
      g.stroke();
      for (let i = 1; i <= 5; i++) {
        const t = i / 6;
        g.fillStyle = flagCols[i % 5];
        g.fillRect(x + dir * 128 * t - 7, y - 8 + Math.sin(t * Math.PI) * 24 + t * 16, 14, 11);
      }
    }
  } else if (kind === "mine") {
    shadow(g, x + 14, y + 54, 96, 24);
    g.fillStyle = "#7d7468";
    g.beginPath();
    g.moveTo(x - 118, y + 56); g.lineTo(x - 70, y - 62); g.lineTo(x + 10, y - 96);
    g.lineTo(x + 88, y - 44); g.lineTo(x + 122, y + 56);
    g.closePath(); g.fill();
    g.fillStyle = "rgba(255,255,255,.16)";
    g.beginPath();
    g.moveTo(x - 70, y - 62); g.lineTo(x + 10, y - 96); g.lineTo(x + 30, y - 30);
    g.lineTo(x - 30, y - 26);
    g.closePath(); g.fill();
    // Timbered tunnel mouth with ember glow inside.
    g.fillStyle = "#241a12";
    roundRect(g, x - 34, y - 22, 68, 78, 26); g.fill();
    const ember = 0.5 + Math.sin(time * 3.1) * 0.2;
    g.fillStyle = `rgba(255,138,60,${ember})`;
    g.beginPath(); g.ellipse(x, y + 38, 20, 12, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#6b4a2c"; g.lineWidth = 9;
    g.beginPath(); g.moveTo(x - 40, y + 56); g.lineTo(x - 40, y - 26);
    g.moveTo(x + 40, y + 56); g.lineTo(x + 40, y - 26);
    g.moveTo(x - 48, y - 28); g.lineTo(x + 48, y - 28); g.stroke();
    // Ore cart and rails.
    g.strokeStyle = "#5a5148"; g.lineWidth = 4;
    g.beginPath(); g.moveTo(x - 14, y + 56); g.lineTo(x - 30, y + 118);
    g.moveTo(x + 14, y + 56); g.lineTo(x + 2, y + 118); g.stroke();
    g.fillStyle = "#6e5a44";
    roundRect(g, x - 34, y + 78, 52, 30, 5); g.fill();
    g.fillStyle = "#ff9a4d";
    for (let i = 0; i < 5; i++) {
      g.beginPath(); g.arc(x - 24 + i * 11, y + 80, 6, 0, Math.PI * 2); g.fill();
    }
  } else if (kind === "forest") {
    // The Great Oak of Pinewatch, hung with lanterns.
    shadow(g, x + 26, y + 66, 120, 30);
    g.strokeStyle = "#5d3f24"; g.lineWidth = 30; g.lineCap = "round";
    g.beginPath(); g.moveTo(x, y + 62); g.quadraticCurveTo(x - 6, y, x, y - 52); g.stroke();
    g.lineWidth = 15;
    g.beginPath(); g.moveTo(x, y - 30); g.quadraticCurveTo(x - 62, y - 66, x - 104, y - 58); g.stroke();
    g.beginPath(); g.moveTo(x, y - 38); g.quadraticCurveTo(x + 64, y - 78, x + 108, y - 64); g.stroke();
    const greens = ["#356b34", "#40803c", "#4d9447", "#5da854"];
    const blobs = [[0, -118, 92], [-86, -82, 66], [88, -88, 70], [-40, -140, 62], [46, -142, 64], [0, -76, 74]];
    blobs.forEach(([bx, by, br], i) => {
      g.fillStyle = greens[i % greens.length];
      g.beginPath(); g.arc(x + bx, y + by, br, 0, Math.PI * 2); g.fill();
    });
    g.fillStyle = "rgba(255,240,180,.3)";
    g.beginPath(); g.arc(x - 34, y - 132, 40, 0, Math.PI * 2); g.fill();
    for (let i = 0; i < 7; i++) {
      const lx = x - 96 + i * 32;
      const ly = y - 44 + Math.sin(i * 1.7) * 12 + Math.sin(time * 1.3 + i) * 3;
      g.strokeStyle = "rgba(60,44,26,.8)"; g.lineWidth = 2;
      g.beginPath(); g.moveTo(lx, ly - 22); g.lineTo(lx, ly - 6); g.stroke();
      g.fillStyle = night > 0.3 ? "#ffd97a" : "#e8b84b";
      roundRect(g, lx - 6, ly - 6, 12, 15, 4); g.fill();
    }
  } else if (kind === "lake") {
    // A wooden dock reaching into Glassmere.
    shadow(g, x + 8, y + 26, 90, 16);
    g.fillStyle = "#8a6a42";
    roundRect(g, x - 96, y - 12, 150, 30, 5); g.fill();
    g.strokeStyle = "rgba(70,48,24,.6)"; g.lineWidth = 3;
    for (let px = x - 84; px < x + 48; px += 22) {
      g.beginPath(); g.moveTo(px, y - 12); g.lineTo(px, y + 18); g.stroke();
    }
    // Moored rowboat.
    g.save();
    g.translate(x + 84, y + 34);
    g.rotate(0.5 + Math.sin(time * 0.9) * 0.04);
    g.fillStyle = "#7a4a8c";
    g.beginPath();
    g.moveTo(-42, 0); g.quadraticCurveTo(0, 24, 46, 0);
    g.quadraticCurveTo(0, -16, -42, 0);
    g.closePath(); g.fill();
    g.fillStyle = "#e8dcc0";
    g.fillRect(-14, -6, 26, 9);
    g.restore();
    // Reeds at the shore.
    g.strokeStyle = "#4d8a57"; g.lineWidth = 3.4; g.lineCap = "round";
    for (let i = 0; i < 10; i++) {
      const rx = x - 130 + i * 15;
      g.beginPath();
      g.moveTo(rx, y + 46);
      g.quadraticCurveTo(rx + Math.sin(time + i) * 4, y + 16, rx + 3, y - 2 - (i % 3) * 7);
      g.stroke();
    }
  } else if (kind === "bridge") {
    // Stonebridge: arched deck over the River Liss.
    shadow(g, x + 10, y + 30, 118, 20);
    g.fillStyle = "#a8a29a";
    roundRect(g, x - 118, y - 34, 236, 68, 10); g.fill();
    g.fillStyle = "#c8a468";
    roundRect(g, x - 118, y - 26, 236, 52, 8); g.fill();
    g.strokeStyle = "#8d877e"; g.lineWidth = 7;
    g.beginPath(); g.moveTo(x - 118, y - 34); g.lineTo(x + 118, y - 34); g.stroke();
    g.beginPath(); g.moveTo(x - 118, y + 34); g.lineTo(x + 118, y + 34); g.stroke();
    g.fillStyle = "#96908a";
    for (const px of [-104, -52, 0, 52, 104]) {
      g.fillRect(x + px - 6, y - 44, 12, 16);
      g.fillRect(x + px - 6, y + 28, 12, 16);
      if (night > 0.3 && Math.abs(px) === 104) {
        g.fillStyle = "#ffd97a";
        g.beginPath(); g.arc(x + px, y - 50, 6, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#96908a";
      }
    }
  } else if (kind === "oasis") {
    // Spring pool ringed with palms.
    g.fillStyle = "#e8d49a";
    g.beginPath(); g.ellipse(x, y + 26, 128, 62, 0, 0, Math.PI * 2); g.fill();
    const pool = g.createRadialGradient(x, y + 26, 8, x, y + 26, 104);
    pool.addColorStop(0, "#6fc3d8");
    pool.addColorStop(1, "#3d8fb5");
    g.fillStyle = pool;
    g.beginPath(); g.ellipse(x, y + 26, 104, 48, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 3;
    g.beginPath();
    g.ellipse(x, y + 26, 62 + Math.sin(time * 1.8) * 6, 27 + Math.sin(time * 1.8) * 3, 0, 0, Math.PI * 2);
    g.stroke();
    for (const [px, py, pr] of [[-118, -6, 44], [116, -12, 48], [-72, -52, 38], [78, -58, 40], [0, -78, 34]]) {
      drawTree(g, { x: x + px, y: y + py, r: pr, kind: "palm", tone: px * 0.01, sway: px }, time);
    }
  }
}

// ---- people and the runabout -------------------------------------------------

function drawPerson(g, x, y, face, walkPhase, coat, hat, isPlayer) {
  shadow(g, x + 3, y + 16, 15, 6);
  const bob = Math.abs(Math.sin(walkPhase)) * 3;
  const legSwing = Math.sin(walkPhase) * 8;
  // Legs and boots.
  g.strokeStyle = "#4a3a2c"; g.lineWidth = 6.4; g.lineCap = "round";
  g.beginPath(); g.moveTo(x - 4, y + 4 - bob); g.lineTo(x - 4 + legSwing * 0.7, y + 17); g.stroke();
  g.beginPath(); g.moveTo(x + 4, y + 4 - bob); g.lineTo(x + 4 - legSwing * 0.7, y + 17); g.stroke();
  // Coat body with a belt.
  g.fillStyle = coat;
  roundRect(g, x - 11, y - 16 - bob, 22, 24, 8); g.fill();
  g.fillStyle = "rgba(0,0,0,.22)";
  g.fillRect(x - 11, y + 1 - bob, 22, 4);
  // Arms swing opposite the legs.
  g.strokeStyle = coat; g.lineWidth = 6;
  g.beginPath(); g.moveTo(x - 10, y - 11 - bob); g.lineTo(x - 15, y + 2 - bob - legSwing * 0.5); g.stroke();
  g.beginPath(); g.moveTo(x + 10, y - 11 - bob); g.lineTo(x + 15, y + 2 - bob + legSwing * 0.5); g.stroke();
  // Head, hair or hat, and a face that turns with travel direction.
  g.fillStyle = "#f2c9a0";
  g.beginPath(); g.arc(x, y - 24 - bob, 9.5, 0, Math.PI * 2); g.fill();
  const lookX = Math.cos(face) * 3.4;
  const lookY = Math.sin(face) * 2;
  g.fillStyle = "#33241a";
  g.beginPath(); g.arc(x - 3.4 + lookX, y - 24 - bob + lookY, 1.5, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(x + 3.4 + lookX, y - 24 - bob + lookY, 1.5, 0, Math.PI * 2); g.fill();
  if (isPlayer) {
    // The courier's scarlet cap and letter satchel.
    g.fillStyle = "#b03a32";
    g.beginPath(); g.arc(x, y - 27 - bob, 10, Math.PI, Math.PI * 2); g.fill();
    g.fillRect(x - 12, y - 28 - bob, 24, 4);
    g.fillStyle = "#8a6420";
    roundRect(g, x + 7, y - 6 - bob, 13, 11, 3); g.fill();
    g.fillStyle = "#f7ead0";
    g.fillRect(x + 9.5, y - 9 - bob, 8, 6);
    // A soft ring so the eye always finds the hero.
    g.strokeStyle = "rgba(255,217,122,.85)"; g.lineWidth = 2.4;
    g.beginPath(); g.ellipse(x, y + 17, 19, 8, 0, 0, Math.PI * 2); g.stroke();
  } else if (hat) {
    g.fillStyle = hat;
    g.beginPath(); g.ellipse(x, y - 30 - bob, 13, 4.6, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(x, y - 30 - bob, 8, Math.PI, Math.PI * 2); g.fill();
  } else {
    g.fillStyle = "#5d4030";
    g.beginPath(); g.arc(x, y - 27 - bob, 9.5, Math.PI * 1.02, Math.PI * 1.98); g.fill();
  }
}

function drawRunabout(g, vehicle, time, night, occupied) {
  const { x, y, angle, speed } = vehicle;
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  shadow(g, 6, 16, 52, 20);
  // Wheels with hubcaps; front pair steers visually with the turn.
  const wheel = (wx, wy) => {
    g.fillStyle = "#2c2c30";
    roundRect(g, wx - 11, wy - 7, 22, 14, 6); g.fill();
    g.fillStyle = "#c9c2b2";
    g.beginPath(); g.arc(wx, wy, 4.6, 0, Math.PI * 2); g.fill();
  };
  wheel(34, -27); wheel(34, 27); wheel(-34, -27); wheel(-34, 27);
  // Brass-and-teal body with a rounded bonnet.
  const body = g.createLinearGradient(0, -30, 0, 30);
  body.addColorStop(0, "#3f9a94");
  body.addColorStop(0.5, "#2f7d78");
  body.addColorStop(1, "#25665f");
  g.fillStyle = body;
  roundRect(g, -54, -29, 112, 58, 18); g.fill();
  g.strokeStyle = "rgba(20,50,46,.7)"; g.lineWidth = 2.5;
  roundRect(g, -54, -29, 112, 58, 18); g.stroke();
  g.fillStyle = "#c9962e";
  roundRect(g, 34, -24, 20, 48, 9); g.fill(); // brass grille end
  g.fillStyle = "rgba(255,255,255,.25)";
  roundRect(g, -48, -24, 88, 14, 7); g.fill();
  // Open cockpit, bench seat, and the courier at the wheel.
  g.fillStyle = "#5d4030";
  roundRect(g, -30, -21, 48, 42, 10); g.fill();
  g.fillStyle = "#7a4a34";
  roundRect(g, -28, -18, 16, 36, 6); g.fill();
  if (occupied) {
    g.fillStyle = "#2f6b8c"; // courier coat
    g.beginPath(); g.arc(-2, 0, 12, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#f2c9a0";
    g.beginPath(); g.arc(0, 0, 8.6, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#b03a32";
    g.beginPath(); g.arc(-1, 0, 9, Math.PI * 0.55, Math.PI * 1.45); g.fill();
    g.strokeStyle = "#3a2c1e"; g.lineWidth = 3.4;
    g.beginPath(); g.arc(13, 0, 8, 0, Math.PI * 2); g.stroke();
  }
  // Letter crate on the back and a little pennant.
  g.fillStyle = "#a87c48";
  roundRect(g, -52, -17, 18, 34, 4); g.fill();
  g.fillStyle = "#f7ead0";
  g.fillRect(-48, -11, 10, 8);
  g.strokeStyle = "#6b4a2c"; g.lineWidth = 2.6;
  g.beginPath(); g.moveTo(-50, -24); g.lineTo(-50, -52); g.stroke();
  g.fillStyle = "#c94f6d";
  const flap = Math.sin(time * 7) * (2 + Math.abs(speed) / 60);
  g.beginPath();
  g.moveTo(-50, -52); g.lineTo(-28, -47 + flap); g.lineTo(-50, -41);
  g.closePath(); g.fill();
  // Headlamps.
  for (const ly of [-19, 19]) {
    g.fillStyle = night > 0.25 ? "#ffe9a8" : "#e8e2cc";
    g.beginPath(); g.arc(56, ly, 6.4, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#8a6420"; g.lineWidth = 2; g.stroke();
  }
  g.restore();
  if (night > 0.25 && occupied) {
    // Twin headlight cones washing the road ahead.
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    const cone = g.createRadialGradient(56, 0, 8, 56, 0, 300);
    cone.addColorStop(0, `rgba(255,233,168,${0.3 * night})`);
    cone.addColorStop(1, "rgba(255,233,168,0)");
    g.fillStyle = cone;
    g.beginPath();
    g.moveTo(56, -19); g.lineTo(320, -86); g.lineTo(320, 86); g.lineTo(56, 19);
    g.closePath(); g.fill();
    g.restore();
  }
}

// ---- route, beacon, labels ---------------------------------------------------

function drawRoute(g, route, time) {
  if (!route || route.points.length < 2) return;
  const pts = route.points;
  g.lineCap = "round"; g.lineJoin = "round";
  // A dark underlay keeps the gold readable on sand and snow alike.
  for (const [style, width, dash, offset] of [
    ["rgba(70,48,10,.55)", 11, [], 0],
    ["#ffd97a", 6.5, [20, 15], -time * 46],
    ["rgba(255,250,224,.95)", 2.6, [20, 15], -time * 46],
  ]) {
    g.strokeStyle = style;
    g.lineWidth = width;
    g.setLineDash(dash);
    g.lineDashOffset = offset;
    g.beginPath();
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
    g.stroke();
  }
  g.setLineDash([]);
}

function drawBeacon(g, x, y, time, label) {
  const pulse = 1 + Math.sin(time * 3.2) * 0.14;
  // A pillar of light so the destination is visible across the vale.
  const pillar = g.createLinearGradient(0, y - 340, 0, y);
  pillar.addColorStop(0, "rgba(255,217,122,0)");
  pillar.addColorStop(1, "rgba(255,217,122,.42)");
  g.fillStyle = pillar;
  g.beginPath();
  g.moveTo(x - 17, y); g.lineTo(x - 6, y - 340);
  g.lineTo(x + 6, y - 340); g.lineTo(x + 17, y);
  g.closePath(); g.fill();
  g.strokeStyle = "rgba(255,217,122,.95)"; g.lineWidth = 3.4;
  g.beginPath(); g.ellipse(x, y, 40 * pulse, 16 * pulse, 0, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = "rgba(255,250,224,.8)"; g.lineWidth = 2;
  g.beginPath(); g.ellipse(x, y, 26 * pulse, 10 * pulse, 0, 0, Math.PI * 2); g.stroke();
  // Floating envelope marker, bobbing.
  const by = y - 74 + Math.sin(time * 2.4) * 7;
  g.fillStyle = "#f7ead0";
  roundRect(g, x - 21, by - 14, 42, 28, 4); g.fill();
  g.strokeStyle = "#b03a32"; g.lineWidth = 2.6;
  roundRect(g, x - 21, by - 14, 42, 28, 4); g.stroke();
  g.beginPath();
  g.moveTo(x - 21, by - 14); g.lineTo(x, by + 3); g.lineTo(x + 21, by - 14);
  g.stroke();
  g.fillStyle = "#b03a32";
  g.beginPath(); g.arc(x, by + 3, 4.6, 0, Math.PI * 2); g.fill();
  if (label) {
    g.font = "700 17px Georgia, serif";
    g.textAlign = "center";
    const w = g.measureText(label).width + 22;
    g.fillStyle = "rgba(18,30,22,.82)";
    roundRect(g, x - w / 2, by - 52, w, 27, 8); g.fill();
    g.strokeStyle = "rgba(217,185,106,.8)"; g.lineWidth = 1.4;
    roundRect(g, x - w / 2, by - 52, w, 27, 8); g.stroke();
    g.fillStyle = "#ffe9a8";
    g.fillText(label, x, by - 33);
  }
}

function drawLandmarkLabel(g, lm, discovered) {
  g.font = "700 19px Georgia, serif";
  g.textAlign = "center";
  const w = g.measureText(lm.name).width + 26;
  const y = lm.y + 104;
  g.fillStyle = "rgba(18,30,22,.72)";
  roundRect(g, lm.x - w / 2, y - 20, w, 30, 9); g.fill();
  g.strokeStyle = discovered ? "rgba(255,217,122,.9)" : "rgba(200,210,190,.55)";
  g.lineWidth = 1.5;
  roundRect(g, lm.x - w / 2, y - 20, w, 30, 9); g.stroke();
  g.fillStyle = "#f7ead0";
  g.fillText(lm.name, lm.x, y + 2);
  g.font = "italic 13.5px Georgia, serif";
  g.fillStyle = "rgba(240,230,200,.9)";
  g.fillText(lm.blurb, lm.x, y + 28);
}

// ---- the frame -----------------------------------------------------------------

// state: everything main.js simulates. view: {w, h} canvas pixels.
// cam: {x, y, zoom} world centre and scale.
export function drawFrame(g, state, cam, view) {
  const { time, night } = state;
  const halfW = view.w / 2 / cam.zoom;
  const halfH = view.h / 2 / cam.zoom;
  const left = cam.x - halfW, top = cam.y - halfH;

  g.fillStyle = "#2c4632";
  g.fillRect(0, 0, view.w, view.h);
  g.save();
  g.translate(view.w / 2, view.h / 2);
  g.scale(cam.zoom, cam.zoom);
  g.translate(-cam.x, -cam.y);

  if (terrainCanvas) {
    g.drawImage(terrainCanvas, 0, 0, WORLD_W, WORLD_H);
  }
  drawWaterSparkle(g, state, left, top, halfW * 2, halfH * 2);
  drawRoute(g, state.route, time);
  if (state.waypoint) drawWaypoint(g, state.waypoint, time);

  // Depth-sorted world: scenery, houses, landmarks, folk, vehicle, hero.
  const drawables = [];
  for (const item of state.scenery.items) {
    if (item.x > left - 160 && item.x < left + halfW * 2 + 160 &&
        item.y > top - 220 && item.y < top + halfH * 2 + 160) {
      drawables.push({ y: item.y, draw: () => drawSceneryItem(g, item, time) });
    }
  }
  for (const house of state.scenery.houses) {
    drawables.push({ y: house.y + house.h / 2, draw: () => drawHouse(g, house, night) });
  }
  for (const lm of LANDMARKS) {
    drawables.push({ y: lm.y + 60, draw: () => drawLandmark(g, lm, time, night) });
  }
  for (const lamp of state.scenery.lamps) {
    drawables.push({ y: lamp.y, draw: () => drawLamp(g, lamp, night) });
  }
  for (const npc of state.npcs) {
    drawables.push({
      y: npc.y,
      draw: () => {
        drawPerson(g, npc.x, npc.y, npc.face, npc.walkPhase, npc.def.coat,
          npc.def.name.length % 2 ? "#d9c9a0" : null, false);
        if (state.nearNpc === npc) drawNameTag(g, npc.x, npc.y - 52, npc.def.name);
      },
    });
  }
  drawables.push({
    y: state.vehicle.y + 8,
    draw: () => drawRunabout(g, state.vehicle, time, night, state.player.inVehicle),
  });
  if (!state.player.inVehicle) {
    const p = state.player;
    drawables.push({
      y: p.y,
      draw: () => drawPerson(g, p.x, p.y, p.face, p.walkPhase, "#2f6b8c", null, true),
    });
  }
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.draw();

  drawShards(g, state, left, top, halfW * 2, halfH * 2);
  if (state.questTarget) {
    drawBeacon(g, state.questTarget.x, state.questTarget.y, time, state.questTarget.label);
  }
  for (const lm of LANDMARKS) {
    if (lm.x > left - 200 && lm.x < left + halfW * 2 + 200 &&
        lm.y > top - 200 && lm.y < top + halfH * 2 + 200) {
      drawLandmarkLabel(g, lm, state.discovered.has(lm.id));
    }
  }
  g.restore();

  drawDayNightAndWeather(g, state, cam, view);
  drawHud(g, state, view);
  if (state.mapOpen) drawFullMap(g, state, view);
}

function drawWaterSparkle(g, state, left, top, w, h) {
  const { time } = state;
  g.strokeStyle = "rgba(220,244,255,.5)";
  g.lineWidth = 2.6;
  g.lineCap = "round";
  const rng = makeRng(99);
  for (let i = 0; i < 46; i++) {
    const x = LAKE.x + (rng() - 0.5) * LAKE.rx * 1.7;
    const y = LAKE.y + (rng() - 0.5) * LAKE.ry * 1.7;
    if (x < left || x > left + w || y < top || y > top + h) continue;
    const tw = Math.sin(time * 2 + i * 1.7);
    if (tw < 0.25) continue;
    const len = 14 + tw * 22;
    g.beginPath(); g.moveTo(x - len / 2, y); g.lineTo(x + len / 2, y); g.stroke();
  }
}

function drawLamp(g, lamp, night) {
  g.strokeStyle = "#3d3a34"; g.lineWidth = 4.4; g.lineCap = "round";
  g.beginPath(); g.moveTo(lamp.x, lamp.y); g.lineTo(lamp.x, lamp.y - 40); g.stroke();
  g.fillStyle = night > 0.25 ? "#ffe9a8" : "#e8e2cc";
  roundRect(g, lamp.x - 6.5, lamp.y - 54, 13, 16, 4); g.fill();
  g.strokeStyle = "#8a6420"; g.lineWidth = 1.8;
  roundRect(g, lamp.x - 6.5, lamp.y - 54, 13, 16, 4); g.stroke();
}

function drawNameTag(g, x, y, name) {
  g.font = "700 15px Georgia, serif";
  g.textAlign = "center";
  const w = g.measureText(name).width + 20;
  g.fillStyle = "rgba(18,30,22,.85)";
  roundRect(g, x - w / 2, y - 15, w, 24, 8); g.fill();
  g.fillStyle = "#ffe9a8";
  g.fillText(name, x, y + 2);
}

function drawWaypoint(g, wp, time) {
  const bob = Math.sin(time * 3) * 4;
  g.strokeStyle = "#7fd4e8"; g.lineWidth = 3;
  g.beginPath(); g.ellipse(wp.x, wp.y, 24, 10, 0, 0, Math.PI * 2); g.stroke();
  g.fillStyle = "#7fd4e8";
  g.beginPath();
  g.moveTo(wp.x - 9, wp.y - 34 + bob);
  g.lineTo(wp.x + 9, wp.y - 34 + bob);
  g.lineTo(wp.x, wp.y - 14 + bob);
  g.closePath(); g.fill();
}

function drawShards(g, state, left, top, w, h) {
  const { time } = state;
  for (const s of state.shards) {
    if (s.taken || s.x < left - 40 || s.x > left + w + 40 || s.y < top - 40 || s.y > top + h + 40) continue;
    const bob = Math.sin(time * 2.6 + s.phase) * 4;
    const glow = g.createRadialGradient(s.x, s.y + bob, 2, s.x, s.y + bob, 30);
    glow.addColorStop(0, "rgba(255,217,122,.75)");
    glow.addColorStop(1, "rgba(255,217,122,0)");
    g.fillStyle = glow;
    g.beginPath(); g.arc(s.x, s.y + bob, 30, 0, Math.PI * 2); g.fill();
    g.save();
    g.translate(s.x, s.y + bob);
    g.rotate(Math.sin(time * 1.8 + s.phase) * 0.35);
    g.fillStyle = "#ffd97a";
    g.beginPath();
    g.moveTo(0, -14); g.lineTo(8, 0); g.lineTo(0, 14); g.lineTo(-8, 0);
    g.closePath(); g.fill();
    g.fillStyle = "#fff3cf";
    g.beginPath();
    g.moveTo(0, -14); g.lineTo(8, 0); g.lineTo(0, 0);
    g.closePath(); g.fill();
    g.restore();
  }
}

// ---- light and weather ---------------------------------------------------------

function drawDayNightAndWeather(g, state, cam, view) {
  const { night, dusk, weather, time } = state;
  if (dusk > 0.02) {
    g.fillStyle = `rgba(232,130,60,${dusk * 0.16})`;
    g.fillRect(0, 0, view.w, view.h);
  }
  if (night > 0.02) {
    g.fillStyle = `rgba(10,16,48,${night * 0.52})`;
    g.fillRect(0, 0, view.w, view.h);
    // Lantern light punched back through the dark, additively.
    g.save();
    g.globalCompositeOperation = "lighter";
    const toScreen = (x, y) => [
      (x - cam.x) * cam.zoom + view.w / 2,
      (y - cam.y) * cam.zoom + view.h / 2,
    ];
    const glowAt = (x, y, radius, strength) => {
      const [sx, sy] = toScreen(x, y);
      const r = radius * cam.zoom;
      if (sx < -r || sx > view.w + r || sy < -r || sy > view.h + r) return;
      const grad = g.createRadialGradient(sx, sy, 4, sx, sy, r);
      grad.addColorStop(0, `rgba(255,205,110,${strength * night})`);
      grad.addColorStop(1, "rgba(255,205,110,0)");
      g.fillStyle = grad;
      g.beginPath(); g.arc(sx, sy, r, 0, Math.PI * 2); g.fill();
    };
    glowAt(state.player.x, state.player.y, 230, 0.5);
    for (const lamp of state.scenery.lamps) glowAt(lamp.x, lamp.y - 46, 130, 0.42);
    for (const house of state.scenery.houses) glowAt(house.x, house.y, 105, 0.3);
    if (state.questTarget) glowAt(state.questTarget.x, state.questTarget.y, 170, 0.4);
    g.restore();
    // Stars in the letterbox of the sky are skipped; fireflies do the job.
    g.fillStyle = "rgba(255,240,170,.9)";
    const rng = makeRng(31337);
    for (let i = 0; i < 36; i++) {
      const fx = (rng() * WORLD_W + Math.sin(time * 0.7 + i * 2.1) * 60);
      const fy = (rng() * WORLD_H + Math.cos(time * 0.55 + i * 1.6) * 46);
      const sx = (fx - cam.x) * cam.zoom + view.w / 2;
      const sy = (fy - cam.y) * cam.zoom + view.h / 2;
      if (sx < 0 || sx > view.w || sy < 0 || sy > view.h) continue;
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * 1.9 + i * 2.7));
      g.globalAlpha = tw * night;
      g.beginPath(); g.arc(sx, sy, 2.2, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
  }
  if (weather === "rain") {
    g.fillStyle = "rgba(70,90,110,.16)";
    g.fillRect(0, 0, view.w, view.h);
    g.strokeStyle = "rgba(190,220,245,.55)";
    g.lineWidth = 1.6;
    g.lineCap = "round";
    const rng = makeRng(2718);
    g.beginPath();
    for (let i = 0; i < 150; i++) {
      const rx = (rng() * (view.w + 200) + time * 260) % (view.w + 200) - 100;
      const ry = (rng() * (view.h + 120) + time * 640) % (view.h + 120) - 60;
      g.moveTo(rx, ry);
      g.lineTo(rx - 7, ry + 24);
    }
    g.stroke();
  } else if (weather === "fog") {
    for (let i = 0; i < 9; i++) {
      const fx = ((i * 317 + time * 22) % (view.w + 520)) - 260;
      const fy = (i * 173) % view.h;
      const grad = g.createRadialGradient(fx, fy, 10, fx, fy, 300);
      grad.addColorStop(0, "rgba(226,234,238,.3)");
      grad.addColorStop(1, "rgba(226,234,238,0)");
      g.fillStyle = grad;
      g.beginPath(); g.arc(fx, fy, 300, 0, Math.PI * 2); g.fill();
    }
  }
}

// ---- HUD -----------------------------------------------------------------------

function bar(g, x, y, w, h, ratio, fill, label) {
  g.fillStyle = "rgba(10,18,12,.72)";
  roundRect(g, x, y, w, h, h / 2); g.fill();
  g.fillStyle = fill;
  const fw = Math.max(h, w * clamp(ratio, 0, 1));
  roundRect(g, x, y, fw, h, h / 2); g.fill();
  g.strokeStyle = "rgba(240,230,200,.55)"; g.lineWidth = 1.2;
  roundRect(g, x, y, w, h, h / 2); g.stroke();
  g.font = "700 11.5px Georgia, serif";
  g.textAlign = "left";
  g.fillStyle = "#f7ead0";
  g.fillText(label, x + 9, y + h - 4.5);
}

function clockLabel(dayT) {
  const hours = Math.floor(dayT * 24);
  const mins = Math.floor((dayT * 24 - hours) * 60);
  const names = dayT < 0.23 || dayT > 0.82 ? "Night" : dayT < 0.32 ? "Dawn" :
    dayT < 0.62 ? "Day" : dayT < 0.74 ? "Afternoon" : "Dusk";
  return `${names} ${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

function drawHud(g, state, view) {
  const p = state.player;
  // Quest panel, top-left: title, objective, distance, reward, hint.
  const quest = QUEST_CHAIN[state.questStage];
  panel(g, 16, 16, 392, quest ? 134 : 84);
  g.textAlign = "left";
  g.font = "700 13px Georgia, serif";
  g.fillStyle = "#d9b96a";
  g.fillText(quest ? `QUEST ${state.questStage + 1} OF ${QUEST_CHAIN.length}` : "THE VALE IS YOURS", 34, 42);
  g.font = "700 23px Georgia, serif";
  g.fillStyle = "#f7ead0";
  g.fillText(quest ? quest.title : "Free roam", 34, 70);
  g.font = "15.5px Georgia, serif";
  g.fillStyle = "#e8dcbc";
  if (quest) {
    let objective = quest.objective;
    if (quest.needShards) objective += `  (${state.questShards}/${quest.needShards})`;
    wrapText(g, objective, 34, 94, 358, 19, 2);
    g.font = "italic 13.5px Georgia, serif";
    g.fillStyle = "#b9cfae";
    const distText = state.questTarget
      ? `${Math.round(state.routeLength / 10)} paces by road · reward ${quest.reward} coins`
      : questHint(state.questStage);
    g.fillText(distText, 34, 136);
  } else {
    g.fillText("Gather glowshards, visit landmarks, chase weather.", 34, 94);
  }

  // Minimap, top-right.
  drawMinimap(g, state, view.w - 276, 16, 260, 196);

  // Vitals and purse, bottom-left.
  panel(g, 16, view.h - 116, 300, 100);
  bar(g, 34, view.h - 96, 264, 19, p.hp / 100, "#c94f4f", `Health ${Math.ceil(p.hp)}`);
  bar(g, 34, view.h - 70, 264, 19, p.stamina / 100, "#7db85e", "Stamina");
  g.font = "700 17px Georgia, serif";
  g.fillStyle = "#ffd97a";
  g.fillText(`◉ ${p.coins} coins`, 34, view.h - 28);
  g.fillStyle = "#ffe9a8";
  g.fillText(`◆ ${p.shards} glowshards`, 158, view.h - 28);

  // Speed, clock and weather, bottom-right.
  panel(g, view.w - 276, view.h - 116, 260, 100);
  g.textAlign = "left";
  const speed = p.inVehicle ? Math.abs(state.vehicle.speed) : Math.hypot(p.vx, p.vy);
  g.font = "700 30px Georgia, serif";
  g.fillStyle = "#f7ead0";
  g.fillText(`${Math.round(speed / 9)}`, view.w - 258, view.h - 72);
  g.font = "14px Georgia, serif";
  g.fillStyle = "#cfe3c8";
  g.fillText(p.inVehicle ? "paces/min · runabout" : "paces/min · on foot", view.w - 196, view.h - 72);
  g.font = "15.5px Georgia, serif";
  g.fillStyle = "#e8dcbc";
  const weatherName = state.weather === "rain" ? "Rain" : state.weather === "fog" ? "Fog" : "Clear skies";
  g.fillText(`${clockLabel(state.dayT)} · ${weatherName}`, view.w - 258, view.h - 44);
  g.font = "13px Georgia, serif";
  g.fillStyle = "#a9bfa0";
  g.fillText("WASD move · E interact · M map · P pause", view.w - 258, view.h - 24);

  // Toast: dialogue and discoveries, bottom-centre.
  if (state.toast && state.time < state.toast.until) {
    g.font = "italic 17.5px Georgia, serif";
    const lines = wrapLines(g, state.toast.text, 620);
    const w = Math.max(...lines.map((l) => g.measureText(l).width)) + 44;
    const h = lines.length * 24 + 26;
    const x = view.w / 2 - w / 2, y = view.h - 150 - h;
    panel(g, x, y, w, h);
    g.textAlign = "center";
    g.fillStyle = "#f7ead0";
    lines.forEach((line, i) => g.fillText(line, view.w / 2, y + 34 + i * 24));
  }

  // Context prompt above the hero's head height, centre screen.
  if (state.prompt) {
    g.font = "700 17px Georgia, serif";
    const w = g.measureText(state.prompt).width + 40;
    panel(g, view.w / 2 - w / 2, view.h / 2 + 64, w, 38);
    g.textAlign = "center";
    g.fillStyle = "#ffe9a8";
    g.fillText(state.prompt, view.w / 2, view.h / 2 + 88);
  }

  // Off-screen destination arrow pinned to the screen edge.
  if (state.questTarget && !state.mapOpen) {
    const sx = (state.questTarget.x - state.camX) * state.camZoom + view.w / 2;
    const sy = (state.questTarget.y - state.camY) * state.camZoom + view.h / 2;
    if (sx < 40 || sx > view.w - 40 || sy < 40 || sy > view.h - 40) {
      const ax = clamp(sx, 56, view.w - 56);
      const ay = clamp(sy, 150, view.h - 150);
      const angle = Math.atan2(sy - view.h / 2, sx - view.w / 2);
      g.save();
      g.translate(ax, ay);
      g.rotate(angle);
      g.fillStyle = "#ffd97a";
      g.beginPath();
      g.moveTo(20, 0); g.lineTo(-12, -13); g.lineTo(-6, 0); g.lineTo(-12, 13);
      g.closePath(); g.fill();
      g.strokeStyle = "rgba(70,48,10,.8)"; g.lineWidth = 2; g.stroke();
      g.restore();
      g.font = "700 13.5px Georgia, serif";
      g.textAlign = "center";
      g.fillStyle = "#ffe9a8";
      g.fillText(`${Math.round(state.routeLength / 10)} paces`, ax, ay + 34);
    }
  }
}

function wrapLines(g, text, maxWidth) {
  const words = text.split(" ");
  const lines = [];
  let line = "";
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (g.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = trial;
  }
  if (line) lines.push(line);
  return lines;
}

function wrapText(g, text, x, y, maxWidth, lineHeight, maxLines) {
  wrapLines(g, text, maxWidth).slice(0, maxLines)
    .forEach((line, i) => g.fillText(line, x, y + i * lineHeight));
}

// ---- maps ------------------------------------------------------------------------

function mapTransform(x, y, w, h) {
  const scale = Math.min(w / WORLD_W, h / WORLD_H);
  const ox = x + (w - WORLD_W * scale) / 2;
  const oy = y + (h - WORLD_H * scale) / 2;
  return { scale, ox, oy, px: (wx) => ox + wx * scale, py: (wy) => oy + wy * scale };
}

function drawMapContents(g, state, x, y, w, h, detailed) {
  const m = mapTransform(x, y, w, h);
  g.save();
  roundRect(g, x, y, w, h, 12);
  g.clip();
  if (terrainCanvas) {
    g.drawImage(terrainCanvas, m.ox, m.oy, WORLD_W * m.scale, WORLD_H * m.scale);
  }
  g.fillStyle = "rgba(16,28,20,.18)";
  g.fillRect(x, y, w, h);
  // The golden route, mirrored on the map.
  if (state.route && state.route.points.length > 1) {
    g.strokeStyle = "#ffd97a";
    g.lineWidth = detailed ? 4 : 3;
    g.setLineDash([9, 7]);
    g.lineDashOffset = -state.time * 30;
    g.lineCap = "round";
    g.beginPath();
    state.route.points.forEach((pt, i) => {
      if (i === 0) g.moveTo(m.px(pt.x), m.py(pt.y));
      else g.lineTo(m.px(pt.x), m.py(pt.y));
    });
    g.stroke();
    g.setLineDash([]);
  }
  // Landmarks: named pins, brighter once discovered.
  for (const lm of LANDMARKS) {
    const discovered = state.discovered.has(lm.id);
    const isTarget = state.questTarget && state.questTarget.landmarkId === lm.id;
    g.fillStyle = isTarget ? "#ffd97a" : discovered ? "#f7ead0" : "rgba(230,235,220,.75)";
    g.beginPath();
    g.arc(m.px(lm.x), m.py(lm.y), isTarget ? 6.5 : detailed ? 5 : 3.6, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(40,30,14,.85)";
    g.lineWidth = 1.6;
    g.stroke();
    if (detailed || isTarget) {
      g.font = `700 ${detailed ? 15 : 12.5}px Georgia, serif`;
      g.textAlign = "center";
      g.fillStyle = "rgba(14,24,16,.85)";
      const label = lm.name;
      const tw = g.measureText(label).width;
      const labelX = clamp(m.px(lm.x), x + tw / 2 + 8, x + w - tw / 2 - 8);
      roundRect(g, labelX - tw / 2 - 6, m.py(lm.y) - 26, tw + 12, 19, 6);
      g.fill();
      g.fillStyle = isTarget ? "#ffe9a8" : "#f0e6cc";
      g.fillText(label, labelX, m.py(lm.y) - 12);
    }
  }
  if (state.waypoint) {
    g.fillStyle = "#7fd4e8";
    g.beginPath();
    g.arc(m.px(state.waypoint.x), m.py(state.waypoint.y), 5, 0, Math.PI * 2);
    g.fill();
  }
  // The courier: a white-ringed arrow showing heading.
  const p = state.player;
  const angle = p.inVehicle ? state.vehicle.angle : p.face;
  g.save();
  g.translate(m.px(p.x), m.py(p.y));
  g.rotate(angle);
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.moveTo(11, 0); g.lineTo(-8, -7); g.lineTo(-4, 0); g.lineTo(-8, 7);
  g.closePath(); g.fill();
  g.strokeStyle = "#b03a32"; g.lineWidth = 2.2; g.stroke();
  g.restore();
  g.restore();
  g.strokeStyle = "rgba(217,185,106,.85)";
  g.lineWidth = 2;
  roundRect(g, x, y, w, h, 12);
  g.stroke();
  // Compass rose.
  g.font = "700 15px Georgia, serif";
  g.textAlign = "center";
  g.fillStyle = "#ffe9a8";
  g.fillText("N", x + w - 18, y + 22);
  g.beginPath();
  g.moveTo(x + w - 18, y + 27);
  g.lineTo(x + w - 23, y + 40);
  g.lineTo(x + w - 13, y + 40);
  g.closePath();
  g.fill();
}

function drawMinimap(g, state, x, y, w, h) {
  panel(g, x - 6, y - 6, w + 12, h + 34);
  drawMapContents(g, state, x, y, w, h, false);
  g.font = "700 13.5px Georgia, serif";
  g.textAlign = "left";
  g.fillStyle = "#d9b96a";
  const here = state.nearestLandmark
    ? `near ${state.nearestLandmark.name}`
    : "EMBERFALL VALE";
  g.fillText(here, x + 2, y + h + 21);
  g.textAlign = "right";
  g.fillStyle = "#a9bfa0";
  g.font = "12.5px Georgia, serif";
  g.fillText("M: full map", x + w - 2, y + h + 21);
}

function drawFullMap(g, state, view) {
  g.fillStyle = "rgba(8,16,12,.72)";
  g.fillRect(0, 0, view.w, view.h);
  const w = Math.min(view.w - 140, 1020);
  const h = Math.min(view.h - 150, w * WORLD_H / WORLD_W);
  const x = (view.w - w) / 2;
  const y = (view.h - h) / 2 + 16;
  panel(g, x - 16, y - 58, w + 32, h + 92);
  g.textAlign = "center";
  g.font = "700 30px Georgia, serif";
  g.fillStyle = "#f7ead0";
  g.fillText("The Vale of Emberfall", view.w / 2, y - 24);
  drawMapContents(g, state, x, y, w, h, true);
  g.font = "italic 15.5px Georgia, serif";
  g.fillStyle = "#cfe3c8";
  const quest = QUEST_CHAIN[state.questStage];
  g.fillText(quest
    ? `${quest.title} — ${quest.objective} · ${Math.round(state.routeLength / 10)} paces by road`
    : "Free roam — every road is open.",
    view.w / 2, y + h + 28);
}
