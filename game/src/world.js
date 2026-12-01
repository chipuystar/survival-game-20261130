/**
 * NEON WILDS — Procedural island generation, resources, structures, day/night cycle, and weather.
 */

import {
  DAY_DURATION,
  GRID_COLS,
  GRID_ROWS,
  PALETTE,
  PHASES,
  STRUCTURE_CFG,
  TILE_SIZE,
  WORLD_H,
  WORLD_W,
} from './config.js';
import { SeededRandom } from './random.js';

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function hash2D(ix, iy, seed) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2D(x, y, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);
  const v00 = hash2D(ix, iy, seed);
  const v10 = hash2D(ix + 1, iy, seed);
  const v01 = hash2D(ix, iy + 1, seed);
  const v11 = hash2D(ix + 1, iy + 1, seed);
  const a = v00 + (v10 - v00) * fx;
  const b = v01 + (v11 - v01) * fx;
  return a + (b - a) * fy;
}

function fbm2D(x, y, seed) {
  let sum = 0;
  let amp = 0.55;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    sum += valueNoise2D(x * freq, y * freq, seed + i * 97) * amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return sum;
}

/**
 * Determine phase name from normalized timeOfDay in [0, 1).
 */
export function getDayPhase(timeOfDay) {
  if (timeOfDay < PHASES.DAWN_END) return 'DAWN';
  if (timeOfDay < PHASES.DAY_END) return 'DAY';
  if (timeOfDay < PHASES.DUSK_END) return 'DUSK';
  return 'NIGHT';
}

/**
 * Compute darkness overlay alpha in [0, 0.88].
 */
export function getAmbientDarkness(timeOfDay) {
  if (timeOfDay < PHASES.DAWN_END) {
    const t = timeOfDay / PHASES.DAWN_END;
    return 0.72 * (1 - smoothstep(t)) + 0.04 * smoothstep(t);
  }
  if (timeOfDay < PHASES.DAY_END) {
    return 0.04;
  }
  if (timeOfDay < PHASES.DUSK_END) {
    const t = (timeOfDay - PHASES.DAY_END) / (PHASES.DUSK_END - PHASES.DAY_END);
    return 0.04 + 0.82 * smoothstep(t);
  }
  if (timeOfDay > 0.94) {
    const t = (timeOfDay - 0.94) / 0.06;
    return 0.86 - 0.14 * smoothstep(t);
  }
  return 0.86;
}

/**
 * Format 24-hour clock string where 0.0 = 06:00 Dawn.
 */
export function getClockString(timeOfDay) {
  const totalMinutes = Math.floor(((timeOfDay * 24 + 6) % 24) * 60);
  const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
  const mm = String(totalMinutes % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export class World {
  /** @param {number} seed */
  constructor(seed) {
    this.seed = (Number(seed) >>> 0) || 1;
    this.rng = new SeededRandom(this.seed);
    this.centerX = WORLD_W * 0.5;
    this.centerY = WORLD_H * 0.5;

    this.day = 1;
    this.timeOfDay = 0.18; // Morning daylight
    this.elapsed = 0;
    this.dawnReachedEvent = false;
    this.dawnVictoryShown = false;

    this.rainLevel = 0;
    this.fogLevel = 0;
    this.targetRain = 0;
    this.targetFog = 0;
    this.weatherLabel = 'CLEAR';
    this.weatherTimer = 18;

    this.nextId = 1;
    this.elevation = new Float32Array(GRID_COLS * GRID_ROWS);
    this.tufts = [];
    this.resources = [];
    this.structures = [];
    this.pickups = [];
    this.particles = [];
    this.floatingTexts = [];
    this.raindrops = [];
    this.fogBanks = [];

    this._generateIsland();
    this._populateResources();
    this._initAtmosphere();
  }

  _generateIsland() {
    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        const wx = (col + 0.5) * TILE_SIZE;
        const wy = (row + 0.5) * TILE_SIZE;
        const dx = (wx - this.centerX) / (WORLD_W * 0.41);
        const dy = (wy - this.centerY) / (WORLD_H * 0.40);
        const dist = Math.hypot(dx, dy);
        const n = fbm2D(col * 0.085, row * 0.085, this.seed);
        const detail = fbm2D(col * 0.22 + 13.7, row * 0.22 + 7.1, this.seed + 313) * 0.18;
        let elev = 1.0 - dist * 0.92 + (n - 0.5) * 0.55 + (detail - 0.09);

        // Ensure central camp glade is flat solid land
        const campDist = Math.hypot(wx - this.centerX, wy - this.centerY);
        if (campDist < 190) {
          elev = Math.max(elev, 0.58 - campDist * 0.0005);
        }

        this.elevation[row * GRID_COLS + col] = Math.max(0, Math.min(1, elev));
      }
    }

    // Subtle decorative grass tufts & neon moss specks on land
    for (let i = 0; i < 280; i++) {
      const x = this.rng.range(160, WORLD_W - 160);
      const y = this.rng.range(160, WORLD_H - 160);
      if (this.getElevationAt(x, y) >= 0.42) {
        this.tufts.push({
          x,
          y,
          size: this.rng.range(3, 7),
          hue: this.rng.chance(0.22) ? 'cyan' : 'moss',
          phase: this.rng.range(0, Math.PI * 2),
        });
      }
    }
  }

  _initAtmosphere() {
    for (let i = 0; i < 95; i++) {
      this.raindrops.push({
        x: this.rng.range(0, 1280),
        y: this.rng.range(0, 720),
        len: this.rng.range(12, 24),
        speed: this.rng.range(540, 780),
      });
    }
    for (let i = 0; i < 16; i++) {
      this.fogBanks.push({
        x: this.rng.range(0, WORLD_W),
        y: this.rng.range(0, WORLD_H),
        rx: this.rng.range(160, 310),
        ry: this.rng.range(80, 150),
        vx: this.rng.range(8, 20) * (this.rng.chance(0.5) ? 1 : -1),
        alpha: this.rng.range(0.06, 0.13),
      });
    }
  }

  getElevationAt(x, y) {
    const col = Math.floor(x / TILE_SIZE);
    const row = Math.floor(y / TILE_SIZE);
    if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) return 0;
    return this.elevation[row * GRID_COLS + col];
  }

  isOnLand(x, y, margin = 0) {
    const minElev = 0.32 + margin * 0.002;
    return this.getElevationAt(x, y) >= minElev;
  }

  _canPlaceResource(x, y, minDist) {
    if (this.getElevationAt(x, y) < 0.40) return false;
    if (Math.hypot(x - this.centerX, y - this.centerY) < 95) return false;
    for (const r of this.resources) {
      if (Math.hypot(r.x - x, r.y - y) < minDist) return false;
    }
    return true;
  }

  _spawnResource(type, x, y) {
    const specs = {
      tree: { hp: 4, radius: 22, drop: 'wood', dropCount: 3, solid: true },
      rock: { hp: 4, radius: 20, drop: 'stone', dropCount: 3, solid: true },
      bush: { hp: 2, radius: 15, drop: 'fiber', dropCount: 2, solid: false },
      berry: { hp: 2, radius: 16, drop: 'berries', dropCount: 2, solid: false },
    };
    const s = specs[type];
    this.resources.push({
      id: this.nextId++,
      type,
      x,
      y,
      radius: s.radius,
      hp: s.hp,
      maxHp: s.hp,
      drop: s.drop,
      dropCount: s.dropCount,
      solid: s.solid,
      depleted: false,
      regrowTimer: 0,
      hitFlash: 0,
      shake: 0,
      scale: this.rng.range(0.92, 1.12),
      variant: this.rng.int(0, 2),
    });
  }

  _populateResources() {
    // Guaranteed ring of trees, rocks, bushes, and berry shrubs near starting camp
    const nearSpecs = [
      { type: 'tree', count: 7, rMin: 125, rMax: 290 },
      { type: 'rock', count: 5, rMin: 125, rMax: 280 },
      { type: 'bush', count: 5, rMin: 115, rMax: 270 },
      { type: 'berry', count: 4, rMin: 120, rMax: 260 },
    ];

    for (const spec of nearSpecs) {
      let placed = 0;
      let tries = 0;
      while (placed < spec.count && tries < 140) {
        tries++;
        const ang = (placed / spec.count) * Math.PI * 2 + this.rng.range(-0.35, 0.35);
        const rad = this.rng.range(spec.rMin, spec.rMax);
        const x = this.centerX + Math.cos(ang) * rad;
        const y = this.centerY + Math.sin(ang) * rad;
        if (this._canPlaceResource(x, y, 54)) {
          this._spawnResource(spec.type, x, y);
          placed++;
        }
      }
    }

    // Island-wide procedural distribution
    const globalSpecs = [
      { type: 'tree', count: 62, minDist: 56 },
      { type: 'rock', count: 32, minDist: 56 },
      { type: 'bush', count: 36, minDist: 44 },
      { type: 'berry', count: 24, minDist: 48 },
    ];

    for (const spec of globalSpecs) {
      let placed = 0;
      let tries = 0;
      while (placed < spec.count && tries < 700) {
        tries++;
        const x = this.rng.range(200, WORLD_W - 200);
        const y = this.rng.range(180, WORLD_H - 180);
        if (this._canPlaceResource(x, y, spec.minDist)) {
          this._spawnResource(spec.type, x, y);
          placed++;
        }
      }
    }
  }

  addStructure(type, x, y, angle = 0) {
    if (type === 'campfire') {
      const s = {
        id: this.nextId++,
        type: 'campfire',
        x,
        y,
        angle: 0,
        radius: STRUCTURE_CFG.campfireRadius,
        hp: 100,
        maxHp: 100,
        fuel: STRUCTURE_CFG.campfireMaxFuel,
        maxFuel: STRUCTURE_CFG.campfireMaxFuel,
        flickerPhase: this.rng.range(0, Math.PI * 2),
      };
      this.structures.push(s);
      return s;
    }
    const s = {
      id: this.nextId++,
      type: 'wall',
      x,
      y,
      angle,
      radius: STRUCTURE_CFG.wallCollisionRadius,
      hp: STRUCTURE_CFG.wallMaxHp,
      maxHp: STRUCTURE_CFG.wallMaxHp,
      fuel: 0,
      maxFuel: 0,
    };
    this.structures.push(s);
    return s;
  }

  spawnPickup(itemId, count, x, y) {
    const ang = this.rng.range(0, Math.PI * 2);
    const spd = this.rng.range(45, 95);
    this.pickups.push({
      id: this.nextId++,
      itemId,
      count,
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      age: 0,
      bobPhase: this.rng.range(0, Math.PI * 2),
    });
  }

  spawnBurst(x, y, color, count = 8, speed = 80) {
    for (let i = 0; i < count; i++) {
      const ang = this.rng.range(0, Math.PI * 2);
      const spd = this.rng.range(speed * 0.35, speed);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: this.rng.range(2.2, 4.8),
        color,
        life: this.rng.range(0.24, 0.55),
        maxLife: 0.55,
      });
    }
    if (this.particles.length > 260) {
      this.particles.splice(0, this.particles.length - 260);
    }
  }

  addFloatingText(x, y, text, color = PALETTE.cyan) {
    this.floatingTexts.push({
      x,
      y,
      vy: -36,
      text,
      color,
      life: 1.05,
      maxLife: 1.05,
    });
    if (this.floatingTexts.length > 36) {
      this.floatingTexts.shift();
    }
  }

  getCampfireLightRadius(campfire) {
    if (!campfire || campfire.fuel <= 0) return 0;
    const fuelFactor = Math.min(1, 0.45 + 0.55 * (campfire.fuel / campfire.maxFuel));
    const rainDim = 1 - 0.18 * this.rainLevel;
    const flicker = 1 + Math.sin(this.elapsed * 9.5 + campfire.flickerPhase) * 0.035;
    return STRUCTURE_CFG.campfireLightRadius * fuelFactor * rainDim * flicker;
  }

  update(dt) {
    this.elapsed += dt;

    const prevTime = this.timeOfDay;
    this.timeOfDay += dt / DAY_DURATION;
    if (this.timeOfDay >= 1) {
      this.timeOfDay -= 1;
      this.day += 1;
      if (this.day === 2 && !this.dawnVictoryShown) {
        this.dawnReachedEvent = true;
      }
      this.addFloatingText(this.centerX, this.centerY - 40, `DAY ${this.day} DAWN`, PALETTE.amberBright);
    }

    // Weather transitions
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      const phase = getDayPhase(this.timeOfDay);
      const roll = this.rng.next();
      if (roll < 0.46) {
        this.targetRain = 0;
        this.targetFog = 0;
        this.weatherLabel = 'CLEAR';
      } else if (roll < 0.70) {
        this.targetRain = phase === 'DAY' ? 0.65 : 0.85;
        this.targetFog = 0.15;
        this.weatherLabel = 'RAIN';
      } else if (roll < 0.88) {
        this.targetRain = 0;
        this.targetFog = 0.85;
        this.weatherLabel = 'FOG';
      } else {
        this.targetRain = 0.75;
        this.targetFog = 0.75;
        this.weatherLabel = 'STORM FOG';
      }
      this.weatherTimer = this.rng.range(16, 28);
    }

    const lerpRate = dt * 0.45;
    this.rainLevel += (this.targetRain - this.rainLevel) * lerpRate;
    this.fogLevel += (this.targetFog - this.fogLevel) * lerpRate;

    // Update raindrop visuals
    if (this.rainLevel > 0.03) {
      for (const d of this.raindrops) {
        d.x -= d.speed * 0.24 * dt;
        d.y += d.speed * dt;
        if (d.y > 740) {
          d.y = -20;
          d.x = this.rng.range(-40, 1320);
        }
        if (d.x < -60) d.x += 1360;
      }
    }

    // Update fog banks
    for (const f of this.fogBanks) {
      f.x += f.vx * dt;
      if (f.x < -300) f.x = WORLD_W + 300;
      if (f.x > WORLD_W + 300) f.x = -300;
    }

    // Update structures (campfire fuel & ambient embers)
    const phase = getDayPhase(this.timeOfDay);
    const burnMul = (phase === 'NIGHT' ? 1.0 : 0.45) + this.rainLevel * 0.2;
    for (let i = this.structures.length - 1; i >= 0; i--) {
      const s = this.structures[i];
      if (s.type === 'campfire' && s.fuel > 0) {
        s.fuel = Math.max(0, s.fuel - dt * burnMul);
        if (this.rng.chance(dt * 8)) {
          this.particles.push({
            x: s.x + this.rng.range(-8, 8),
            y: s.y - 4,
            vx: this.rng.range(-14, 14),
            vy: this.rng.range(-48, -22),
            size: this.rng.range(1.8, 3.6),
            color: this.rng.chance(0.5) ? PALETTE.amberBright : PALETTE.amber,
            life: 0.48,
            maxLife: 0.48,
          });
        }
      }
      if (s.hp <= 0) {
        this.spawnBurst(s.x, s.y, PALETTE.wood, 14, 110);
        this.structures.splice(i, 1);
      }
    }

    // Update resource hit flashes and regrowth
    for (const r of this.resources) {
      if (r.hitFlash > 0) r.hitFlash = Math.max(0, r.hitFlash - dt * 6);
      if (r.shake > 0) r.shake = Math.max(0, r.shake - dt * 5);
      if (r.depleted) {
        r.regrowTimer -= dt;
        if (r.regrowTimer <= 0) {
          r.depleted = false;
          r.hp = r.maxHp;
        }
      }
    }

    // Update pickups physics
    for (const p of this.pickups) {
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.03, dt);
      p.vy *= Math.pow(0.03, dt);
      if (!this.isOnLand(p.x, p.y)) {
        p.x -= p.vx * dt * 2;
        p.y -= p.vy * dt * 2;
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.pow(0.18, dt);
      pt.vy *= Math.pow(0.18, dt);
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }

    // Update floating text
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y += ft.vy * dt;
      ft.life -= dt;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }

    // Prevent unused variable warning on prevTime
    if (prevTime > 1) this.timeOfDay = 0;
  }
}
