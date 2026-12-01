/**
 * NEON WILDS — Deterministic seeded PRNG using mulberry32.
 */

/**
 * Create a mulberry32 PRNG function returning floats in [0, 1).
 * @param {number} seed
 * @returns {() => number}
 */
export function mulberry32(seed) {
  let state = (Number(seed) >>> 0) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Convenience seeded RNG wrapper for world generation and runtime simulation.
 */
export class SeededRandom {
  /** @param {number} seed */
  constructor(seed) {
    this.seed = (Number(seed) >>> 0) || 1;
    this._next = mulberry32(this.seed);
  }

  next() {
    return this._next();
  }

  /** @param {number} min @param {number} max */
  range(min, max) {
    return min + this._next() * (max - min);
  }

  /** @param {number} min @param {number} maxInclusive */
  int(min, maxInclusive) {
    return Math.floor(min + this._next() * (maxInclusive - min + 1));
  }

  /** @param {number} probability */
  chance(probability) {
    return this._next() < probability;
  }

  /** @template T @param {T[]} list @returns {T} */
  pick(list) {
    return list[Math.floor(this._next() * list.length)];
  }
}
