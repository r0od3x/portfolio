import type { SimConfig } from '../core/config';
import type { Rng } from '../core/rng';
import type { Vec2 } from '../core/vec2';
import { generateTerrain, type Obstacle } from './obstacles';
import { Vegetation } from './vegetation';

/** The environment: size, rocks and grass. */
export class World {
  constructor(
    readonly width: number,
    readonly height: number,
    readonly obstacles: readonly Obstacle[],
    readonly vegetation: Vegetation,
  ) {}

  static create(config: SimConfig, rng: Rng): World {
    const obstacles = generateTerrain(rng, config.worldWidth, config.worldHeight, {
      walls: config.walls, rockClusters: config.rockClusters, boulders: config.boulders,
      trees: config.trees ?? 0, logs: config.logs ?? 0,
    });
    const vegetation = Vegetation.create(config.worldWidth, config.worldHeight, rng, config.tallGrassPatches, obstacles);
    return new World(config.worldWidth, config.worldHeight, obstacles, vegetation);
  }

  /** Keeps a body inside the world; the velocity component going out through a wall is cancelled. */
  confine(pos: Vec2, vel: Vec2, radius: number): void {
    if (pos.x < radius) { pos.x = radius; if (vel.x < 0) vel.x = 0; }
    else if (pos.x > this.width - radius) { pos.x = this.width - radius; if (vel.x > 0) vel.x = 0; }
    if (pos.y < radius) { pos.y = radius; if (vel.y < 0) vel.y = 0; }
    else if (pos.y > this.height - radius) { pos.y = this.height - radius; if (vel.y > 0) vel.y = 0; }
  }
}
