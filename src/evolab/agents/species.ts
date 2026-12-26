/** Species ids, stored per agent in a Uint8Array. */
export const RABBIT = 0;
export const FOX = 1;

const DEG = Math.PI / 180;

export interface SpeciesConfig {
  name: string;

  // ── Body & movement ──
  /** acceleration = force / mass, so a lighter body turns and accelerates faster. */
  mass: number;
  /** Cap on the steering force. Max acceleration = maxForce / mass. */
  maxForce: number;
  /** Top speed (m/s) is a gene, inherited, somewhere in this range. */
  maxSpeedRange: readonly [number, number];
  /** Body radius in metres (collisions, catching). */
  radius: number;
  /** Speed fractions used by the placeholder brain. */
  cruiseFraction: number;
  grazeFraction: number;
  /** Wander circle (Reynolds): distance ahead, radius, angle jitter (rad/√s). */
  wanderDistance: number;
  wanderRadius: number;
  wanderJitter: number;

  // ── Senses ──
  /** Vision range (m) is a gene in this range. */
  visionRange: readonly [number, number];
  /** Field of view (radians, full cone angle) is a gene in this range. */
  fovRange: readonly [number, number];
  /** Detection rate multiplier for things outside the FOV cone (hearing). 0 = blind behind. */
  rearSensitivity: number;
  /** Base detection rate (per second) of a close, fast-moving target in front. */
  detectionRate: number;
  /** Reaction delay after noticing something (s), random per individual in this range. */
  reactionRange: readonly [number, number];
  /** Seconds a lost target is remembered (and its position extrapolated) before being forgotten. */
  memory: number;

  // ── Stamina ──
  /** Below this fraction of top speed, stamina recovers; above it, stamina drains. */
  sustainableFraction: number;
  /** Seconds of flat-out running that empty a full stamina bar. */
  sprintDuration: number;
  /** Seconds to refill an empty stamina bar while moving slowly. */
  recoveryTime: number;
  /** Top speed fraction left when completely exhausted. */
  tiredSpeedFraction: number;

  // ── Energy ──
  maxEnergy: number;
  /** Energy of the first animals (later ones are born with childEnergy). */
  startEnergy: number;
  /** Cost per second = basalCost + moveCost · speed² + visionCost · range + fovCost · fov. */
  basalCost: number;
  moveCost: number;
  /** Per metre of vision range, per second. */
  visionCost: number;
  /** Per radian of field of view, per second. */
  fovCost: number;
  /** Energy stored in the body: what a predator can get from eating it (× transfer ratio). */
  bodyEnergy: number;

  // ── Food (grazers only) ──
  /** Grass height eaten per second while grazing. */
  biteRate: number;
  /** Energy gained per unit of grass height eaten. */
  energyPerGrass: number;
  /** Can only eat while moving slower than this fraction of top speed. */
  maxEatSpeedFraction: number;

  // ── Hunting (predators only) ──
  /** Placeholder brain: hunts only below this fraction of max energy. */
  huntBelowEnergy: number;

  // ── Life cycle ──
  /** Seconds before an animal can reproduce. */
  maturity: number;
  /** Needs at least this much energy to reproduce… */
  reproThreshold: number;
  /** …and pays this much; the child starts with childEnergy (the rest is lost: having babies is costly). */
  reproCost: number;
  childEnergy: number;
  /** Seconds between two births. */
  reproCooldown: number;
  /** Dies of old age after this many seconds. */
  maxAge: number;
  /** Population floor: below this count, new animals are spawned. */
  minPopulation: number;
}

/**
 * Starting values, to tune. Rabbits: wide view, short range, quick to tire
 * slowly (good endurance), light and agile, cheap fast breeding, eat grass.
 * Foxes: narrow forward view with longer range, faster top speed but short
 * bursts (low stamina), costly slow breeding, eat rabbits.
 */
export const SPECIES: readonly SpeciesConfig[] = [
  {
    name: 'rabbit',
    mass: 0.5,
    maxForce: 10,
    maxSpeedRange: [6, 10],
    radius: 0.5,
    cruiseFraction: 0.35,
    grazeFraction: 0.08,
    wanderDistance: 4,
    wanderRadius: 2,
    wanderJitter: 3,

    visionRange: [20, 40],
    fovRange: [240 * DEG, 330 * DEG],
    rearSensitivity: 0.15,
    detectionRate: 10,
    reactionRange: [0.2, 0.4],
    memory: 2,

    sustainableFraction: 0.5,
    sprintDuration: 15,
    recoveryTime: 10,
    tiredSpeedFraction: 0.55,

    maxEnergy: 100,
    startEnergy: 60,
    basalCost: 0.4,
    moveCost: 0.02,
    visionCost: 0.008,
    fovCost: 0.04,
    bodyEnergy: 100,

    biteRate: 0.4,
    energyPerGrass: 20,
    maxEatSpeedFraction: 0.5,

    huntBelowEnergy: 0,

    maturity: 30,
    reproThreshold: 75,
    reproCost: 40,
    childEnergy: 30,
    reproCooldown: 20,
    maxAge: 150,
    minPopulation: 10,
  },
  {
    name: 'fox',
    mass: 1.2,
    maxForce: 12,
    maxSpeedRange: [9, 13],
    radius: 0.8,
    cruiseFraction: 0.4,
    grazeFraction: 0,
    wanderDistance: 6,
    wanderRadius: 2.5,
    wanderJitter: 2,

    visionRange: [25, 50],
    fovRange: [80 * DEG, 160 * DEG],
    rearSensitivity: 0.05,
    detectionRate: 4,
    reactionRange: [0.15, 0.25],
    memory: 2,

    sustainableFraction: 0.45,
    sprintDuration: 5,
    recoveryTime: 15,
    tiredSpeedFraction: 0.5,

    maxEnergy: 160,
    startEnergy: 100,
    basalCost: 0.6,
    moveCost: 0.012,
    visionCost: 0.008,
    fovCost: 0.05,
    bodyEnergy: 150,

    biteRate: 0,
    energyPerGrass: 0,
    maxEatSpeedFraction: 0,

    huntBelowEnergy: 0.8,

    maturity: 60,
    reproThreshold: 140,
    reproCost: 90,
    childEnergy: 50,
    reproCooldown: 60,
    maxAge: 300,
    minPopulation: 3,
  },
];

/** Largest possible vision range of any species (the spatial grid's cell size). */
export const MAX_VISION_RANGE = Math.max(...SPECIES.map((s) => s.visionRange[1]));
