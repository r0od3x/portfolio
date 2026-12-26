/**
 * "Save the rabbits!" — every tunable gameplay value in one place.
 *
 * Distances are in metres, times in seconds, speeds in m/s, forces in
 * newtons (a = F / m). Change a number here and the game, its HUD and its
 * tests follow. Values marked "tested" have a Vitest test relying on their
 * meaning (not on the exact number).
 */

/** Map seeds of the game (not the test arenas 3000+ or the play arenas 5000+). */
export const RESCUE_SEED = 7000;
/** Rabbits at the start, at most, and born before each new wave. */
export const START_RABBITS = 10;
export const MAX_RABBITS = 12;
export const RABBITS_PER_WAVE = 3;
/** Foxes per wave: 3, 4, 5 … up to MAX_WAVE_FOXES. */
export const MAX_WAVE_FOXES = 8;
export function foxesInWave(wave: number): number {
  return Math.min(MAX_WAVE_FOXES, 2 + wave);
}
/** Seconds of set-up (the build phase) before the foxes come out of the forest (the first wave gets longer); Enter skips. */
export const SETUP_SECONDS = 14;
export const FIRST_SETUP_SECONDS = 18;
/** Start: rabbits within this distance of the field's centre… */
export const RABBIT_START_SPREAD = 14;
/** …foxes enter near the edges, at least this far from the centre. */
export const FOX_START_DISTANCE = 30;

/** The ranger's body: a = F/m like the animals, faster than a walking fox, slower than a sprinting one. */
export const RANGER = {
  radius: 0.6,
  mass: 1,
  /** Max acceleration = maxForce / mass = 14 m/s² (fox 10, rabbit 20). */
  maxForce: 14,
  maxSpeed: 7.5,
  /** Steering = (desired velocity − velocity) × gain, then capped at maxForce. */
  steerGain: 4,
  /** Turning speed with the left / right arrows (rad/s): a half turn in ~1 s. */
  turnRate: 3,
  /**
   * How quickly the turning speed follows the arrows (1/s): the turning speed
   * eases towards ±turnRate with a time constant of 1/turnResponse = 0.125 s,
   * so turns start and stop smoothly instead of snapping.
   */
  turnResponse: 8,
  /** Walking backwards is slower. */
  backFraction: 0.5,
};

export const STONE = {
  speed: 26,
  /** Metres a stone flies before it drops. */
  range: 22,
  radius: 0.2,
  /** Seconds between two throws. */
  cooldown: 0.6,
  /** Stones in flight at most (pre-allocated pool; triple shot throws 3 at once). */
  pool: 18,
  /** Triple shot: angle between the stones of a fan (rad). */
  fan: 0.2,
};

/** Finite rocks: every throw uses one; it lands where its flight ends and must be picked up again. */
export const ROCKS = {
  /** Rocks in hand at the start, and at most. */
  start: 6,
  carry: 8,
  /** Walking within this distance of a rock on the ground picks it up (if there is room in your hands). */
  pickupRadius: 1.4,
  /** Rocks lying on the field at the start (around the middle), and fresh ones dropped before each new wave. */
  scattered: 8,
  perWave: 3,
  /** At most this many rocks on the ground (pre-allocated). */
  groundMax: 64,
  /**
   * Magnet: a rock on the ground within `radius` m of the ranger (with room in
   * its hands) seeks the ranger, up to `speed` m/s (faster than the ranger
   * walks), with a light body (mass kg, maxForce N: up to 75 m/s²).
   */
  magnet: { radius: 4.5, speed: 9, mass: 0.4, maxForce: 30 },
};

/**
 * Aim assist (small): when a fox's predicted position (where it will be when
 * the rock arrives, with a clear line) is within `cone` rad of where the
 * ranger faces, the throw turns towards it by at most `maxTurn` rad. On by
 * default; can be turned off in the settings.
 */
export const AIM_ASSIST = { cone: 0.21, maxTurn: 0.1 };

/**
 * Fox hunger (from the simulation's energy model: a fox starts a wave with
 * full energy, 160, and burns ~1.5–2.5 per second; a rabbit gives it back).
 */
export const HUNGER = {
  /** Below this fraction of its maximum energy a fox is reckless: no longer scared of the ranger. */
  recklessBelow: 0.45,
};

/** The build phase (set-up before each wave): fences and burrows bought with materials. */
export const BUILD = {
  /** Materials at the start, added before each new wave, and at most. */
  start: 8,
  perWave: 5,
  maxMaterials: 14,
  /** Fence (F): cost, length, post radius and spacing (posts overlap: spacing < 2r), posts left out for the rabbit gap. */
  fenceCost: 3,
  fenceLength: 6,
  postRadius: 0.3,
  postSpacing: 0.5,
  fenceGapPosts: 3,
  /** The fence's middle is this far in front of the ranger. */
  fenceAhead: 3,
  /** Burrow (H): cost, radius (tall cover + a safe zone where no rabbit can be caught), distance in front. */
  burrowCost: 2,
  burrowRadius: 1.3,
  burrowAhead: 2.5,
};

/** Score: foxes stopped within `window` s of each other build a combo (points × combo, up to `max`). */
export const COMBO = {
  window: 3,
  max: 5,
  /** A stone hit from at least this far counts as a "best moment" (m). */
  greatThrow: 18,
};

/** Meta-progression across runs: goals and the head starts they unlock (see game/meta.ts). */
export const META = {
  materials: { runs: 3, bonus: 3 },
  trap: { foxes: 25 },
  triple: { combo: 3 },
  dog: { wave: 6 },
  rocks: { rabbits: 60, bonus: 2 },
  bush: { wave: 10, bonus: 1 },
};

/**
 * Day and night (game time; the clock stops on the card screen). Time of day
 * t ∈ [0, 1): 0 = midnight, 0.5 = noon. Sun height = −cos(2πt); daylight =
 * smoothstep of the sun height between −dusk and +dusk, so light fades in and
 * out smoothly at dawn and dusk.
 */
export const DAYNIGHT = {
  /** Seconds for a whole day. */
  cycle: 300,
  /** The run starts in the morning. */
  start: 0.3,
  /** Width of dawn and dusk (in sun height, −1…1). */
  dusk: 0.3,
  /** At full night every animal sees this fraction of its vision range (foxes notice the ranger later too). */
  nightVision: 0.55,
};

export type WeatherKind = 'clear' | 'rain' | 'fog' | 'wind' | 'snow';
/** Weather: one per wave (wave 1 is clear), drawn with the run's seed; changes fade in over `fade` s. */
export const WEATHER = {
  /** Draw weights from wave 2 on. */
  weights: { clear: 3, rain: 2, fog: 2, wind: 2, snow: 2 } as Record<WeatherKind, number>,
  fade: 5,
  /** Fog: every animal sees this fraction of its vision range. */
  fogVision: 0.55,
  /** Snow: every top speed (animals and ranger) × this. */
  snowSpeed: 0.85,
  /** Wind: a steady push on rocks in flight (m/s²), between min and max, from a random direction. */
  windMin: 5,
  windMax: 9,
  /** Rain is visual only (user's choice). */
};

/** What each weather does, for the HUD and the card screen. */
export const WEATHER_TEXT: Record<WeatherKind, string> = {
  clear: 'Clear sky.',
  rain: 'Rain: just wet.',
  fog: 'Fog: every animal sees 45% less far.',
  wind: 'Wind: your rocks drift with it.',
  snow: 'Snow: everyone moves 15% slower, and leaves tracks.',
};

/** Game feel. The wave's last moments: after the last fox, the world lives on for `outro` s (game time) before the cards. */
export const FEEL = {
  outro: 0.8,
};

/** Danger indicators: a rabbit tracked by a fox closer than this (m) is shown as in danger. */
export const DANGER = { range: 8 };

/** Herd commands (G gather, X scatter): steering overrides on the rabbits within call range. */
export const HERD = {
  callRange: 22,
  /** Gather: arrive at a ring of this radius around the ranger, at this fraction of top speed, for this long. */
  ring: 2.5,
  gatherSpeed: 0.85,
  gatherSeconds: 4,
  /** Scatter: flee from the ranger at full speed for this long. */
  scatterSeconds: 2.5,
  /** Seconds before the next command (shared). */
  cooldown: 8,
};

/** Carrying a rabbit to safety (key E): no throwing while carrying, and a little slower. */
export const CARRY = {
  /** Reach to scoop up the nearest rabbit. */
  reach: 1.8,
  /** Top speed and acceleration while carrying, as a fraction. */
  speedFactor: 0.8,
  /** The rabbit is set down this far in front of the ranger. */
  ahead: 1.2,
};

export const BUSH = {
  radius: 2.5,
  start: 4,
  max: 6,
  /** A new bush every this many seconds during a wave (up to max). */
  every: 15,
  /** The bush is planted this far in front of the ranger (centre). */
  ahead: 4.5,
  /** No fox may stand within radius + this, or it would be trapped inside. */
  foxClearance: 2,
};

export const TRAP = {
  /** Placed this far in front of the ranger. */
  ahead: 2.5,
  /** A fox whose centre comes this close to an armed trap is caught by it. */
  reach: 1.1,
  /** Seconds a snared fox is held (an easy target), then it breaks free and the trap is spent. */
  hold: 6,
  /** Traps per card, and armed traps on the field at most. */
  perCard: 3,
  maxOnField: 8,
};

/** The sheepdog: Reynolds pursue on foxes it can see, leader following (arrive behind the ranger) otherwise. */
export const DOG = {
  radius: 0.55,
  mass: 1,
  maxForce: 18,
  maxSpeed: 11.5,
  /** It notices foxes within this distance, with a clear line of sight. */
  sight: 22,
  /** It gives up a chase after this many seconds, and rests this long after a chase or a catch. */
  chase: 6,
  rest: 5,
  /** Leader following: the point it arrives at, behind the ranger (m). */
  behind: 2.5,
};

/** Game arena terrain: the standard test arena plus tree groves and fallen logs, and NO natural tall grass. */
export const RESCUE_TERRAIN = { trees: 7, logs: 3, tallGrassPatches: 0 };

// ── Upgrade cards ──

export type CardId = 'sling' | 'arm' | 'pierce' | 'triple' | 'garden' | 'bigbush' | 'boots' | 'litter' | 'trap' | 'dog';
export interface CardInfo {
  title: string;
  /** The gain… */
  text: string;
  /** …and the price (every card is a trade-off). */
  cost: string;
  /** Times it can be taken. */
  max: number;
}

/** What each card level does, gains and costs (used by the systems; the card texts below say the same). */
export const UPGRADE = {
  /** Quick sling: reload time × reload per level; stones fly `range` m less. */
  sling: { reload: 0.75, range: -3 },
  /** Strong arm: + range m and + speed (fraction) per level; reload time × reload. */
  arm: { range: 6, speed: 0.15, reload: 1.15 },
  /** Piercing stones: each stone stops one more fox; you carry `rocks` fewer. */
  pierce: { rocks: -1 },
  /** Green thumb: + bushes now, + stock, regrowth `regrow` s faster; `materials` per wave. */
  garden: { bushes: 2, stock: 1, regrow: 4, materials: -1 },
  /** Big bushes: + radius m; bush stock `stock`. */
  bigbush: { radius: 1, stock: -1 },
  /** Swift boots: + speed and + force (fractions); you carry `rocks` fewer. */
  boots: { speed: 0.15, force: 0.2, rocks: -1 },
  /** New litter: + rabbits now; + foxes in the next wave. */
  litter: { rabbits: 4, foxes: 1 },
  /** Snare traps: + traps; `materials` now. */
  trap: { traps: 3, materials: -2 },
  /** Sheepdog: herd commands' cooldown + herdCooldown s (the rabbits are wary of the dog). */
  dog: { herdCooldown: 4 },
  /** You always carry at least this many rocks. */
  minRocks: 3,
};

export const CARDS: Record<CardId, CardInfo> = {
  sling: { title: 'Quick sling', text: 'Reload 25% faster.', cost: 'Stones fly 3 m shorter.', max: 3 },
  arm: { title: 'Strong arm', text: 'Stones fly 6 m further and 15% faster.', cost: 'Reload 15% slower.', max: 3 },
  pierce: { title: 'Piercing stones', text: 'Each stone can stop one more fox in its path.', cost: 'Carry 1 rock fewer.', max: 2 },
  triple: { title: 'Triple shot', text: 'Throw three stones in a fan.', cost: 'Every throw uses 3 rocks.', max: 1 },
  garden: { title: 'Green thumb', text: '+2 bushes now, +1 bush stock, bushes regrow 4 s faster.', cost: '1 material fewer per wave.', max: 3 },
  bigbush: { title: 'Big bushes', text: 'New bushes are 1 m wider.', cost: '1 bush fewer in stock.', max: 2 },
  boots: { title: 'Swift boots', text: 'Run 15% faster, accelerate 20% harder.', cost: 'Carry 1 rock fewer.', max: 2 },
  litter: { title: 'New litter', text: '+4 rabbits, children of your survivors, now.', cost: '+1 fox in the next wave.', max: 99 },
  trap: { title: 'Snare traps', text: '+3 traps (key T): a fox that steps in is held for 6 s.', cost: '2 materials fewer now.', max: 99 },
  dog: { title: 'Sheepdog', text: 'A dog that chases the foxes it sees (Reynolds pursue) and follows you otherwise.', cost: 'Herd commands recharge 4 s slower.', max: 1 },
};
export const CARD_IDS = Object.keys(CARDS) as CardId[];

// ── The fox scare rule (a GAME rule, never active in experiments: see Simulation.scareReflex) ──

/**
 * Game mode scare reflex: a fox hears the ranger within SCARE_HEAR m in any
 * direction, flees while the ranger is within SCARE_RANGE m of where it last
 * perceived it, and remembers that spot for SCARE_MEMORY s.
 */
export const SCARE_HEAR = 6;
export const SCARE_RANGE = 16;
export const SCARE_MEMORY = 2;
