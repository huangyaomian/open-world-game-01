// quests.js — the courier's commission: a chain of errands that walks the
// player across the whole vale, landmark by landmark, before the bell rings.
//
// Each stage: where to go, what the HUD says, what is said on arrival, and
// what it pays. main.js advances the chain; render.js draws the beacon.

export const QUEST_CHAIN = [
  {
    id: "accept",
    title: "The Silent Bells",
    objective: "Speak with Postmaster Wren in Bramblewick Town",
    target: { landmark: "bramblewick", dx: 26, dy: 64 },
    radius: 92,
    reward: 0,
    arrive: "Wren: \"The festival letters, courier. Millbrook first — Bram is waiting on seed orders.\"",
  },
  {
    id: "millbrook",
    title: "Seed Orders for Bram",
    objective: "Deliver the seed orders to Millbrook Farm",
    target: { landmark: "millbrook", dx: 0, dy: 70 },
    radius: 110,
    reward: 40,
    arrive: "Bram: \"Just in time for sowing! Take these coins, and mind — glowshards fell in Pinewatch.\"",
  },
  {
    id: "shards",
    title: "Glowshards of Pinewatch",
    objective: "Gather 5 glowshards in Pinewatch Forest",
    target: { landmark: "pinewatch", dx: 0, dy: 40 },
    radius: 9999, // progress comes from pickups, not arrival
    needShards: 5,
    reward: 70,
    arrive: "The shards hum in your satchel like a pocketful of bees. North, then — to the snow.",
  },
  {
    id: "frostbell",
    title: "A Letter for the Snow",
    objective: "Carry Sister Lumen's letter up to Frostbell Peak",
    target: { landmark: "frostbell", dx: 0, dy: 84 },
    radius: 115,
    reward: 90,
    arrive: "Sister Lumen: \"From my sister, after all these years. Bless your boots, courier.\"",
  },
  {
    id: "dunehaven",
    title: "The Long Sand Road",
    objective: "Ride the runabout to Dunehaven Oasis with the festival invitations",
    target: { landmark: "dunehaven", dx: 0, dy: 76 },
    radius: 120,
    reward: 140,
    arrive: "Yasmin: \"Invitations for the whole oasis! The festival lives, courier.\"",
  },
  {
    id: "return",
    title: "Ring the Bramblewick Bell",
    objective: "Return home and ring the great bell of Bramblewick",
    target: { landmark: "bramblewick", dx: 0, dy: 30 },
    radius: 96,
    reward: 200,
    arrive: "The bell speaks, and nine valleys answer. The season can turn now.",
  },
];

export const TOTAL_REWARD = QUEST_CHAIN.reduce((sum, q) => sum + q.reward, 0);

// A one-line hint for the HUD when the player asks the map for help.
export function questHint(stage) {
  const q = QUEST_CHAIN[stage];
  if (!q) return "Free roam — the vale is yours.";
  if (q.id === "shards") return "Shards glitter brightest at dusk. Follow the gold route north-west.";
  if (q.id === "dunehaven") return "The runabout is far faster on roads than off them.";
  if (q.id === "frostbell") return "Snow slows your boots. Sprint in bursts, rest by the lamps.";
  return "Follow the golden route; the beacon marks your letter's home.";
}
