/**
 * NEON WILDS — Game configuration, palette, item catalog, and tuning constants.
 */

export const WIDTH = 1280;
export const HEIGHT = 720;
export const FIXED_DT = 1 / 60;

export const WORLD_W = 2400;
export const WORLD_H = 1800;
export const TILE_SIZE = 20;
export const GRID_COLS = WORLD_W / TILE_SIZE; // 120
export const GRID_ROWS = WORLD_H / TILE_SIZE; // 90

export const DAY_DURATION = 90; // seconds per full day-night cycle

export const PHASES = {
  DAWN_END: 0.12,
  DAY_END: 0.56,
  DUSK_END: 0.68,
};

export const PALETTE = {
  bgNavy: '#060d19',
  bgTeal: '#091b2a',
  waterDeep: '#051526',
  waterShallow: '#0a2b42',
  waterEdge: '#00e5ff',
  sand: '#1c3b4c',
  turfOuter: '#0e2836',
  turfInner: '#133443',
  highland: '#193d4c',
  cyan: '#00f0ff',
  cyanSoft: 'rgba(0, 240, 255, 0.35)',
  amber: '#ff9e2c',
  amberBright: '#ffd066',
  green: '#2dff8c',
  greenDark: '#0d4732',
  red: '#ff3455',
  redGlow: 'rgba(255, 52, 85, 0.65)',
  textLight: '#e8f7ff',
  textMuted: '#88b2c8',
  panelBg: 'rgba(7, 15, 29, 0.86)',
  panelBorder: 'rgba(0, 240, 255, 0.45)',
  wood: '#b57b4c',
  stone: '#7d93a8',
  fiber: '#6ee7b7',
  berry: '#2dff8c',
};

export const PLAYER_CFG = {
  speed: 225,
  radius: 15,
  maxHealth: 100,
  maxHunger: 100,
  maxSafety: 100,
  hungerDrainPerSec: 0.72,
  healthRegenPerSec: 2.2,
  starveDrainPerSec: 3.4,
  darkSafetyDrainPerSec: 13.5,
  safeRecoveryPerSec: 26,
  darkHealthDrainPerSec: 4.5,
  swingCooldown: 0.30,
  swingDuration: 0.18,
  baseReach: 64,
  spearReach: 90,
  swingArc: 1.45,
  bareDamage: 12,
  spearDamage: 36,
  pickupMagnetRadius: 105,
  autoPickupRadius: 28,
  berryHungerRestore: 28,
};

export const STRUCTURE_CFG = {
  campfireRadius: 18,
  campfireLightRadius: 245,
  campfireSafeRadius: 195,
  campfireMaxFuel: 85,
  torchLightRadius: 155,
  torchSafeRadius: 120,
  torchMaxFuel: 60,
  wallLength: 56,
  wallThickness: 16,
  wallCollisionRadius: 22,
  wallMaxHp: 120,
};

export const WOLF_CFG = {
  baseSpeed: 138,
  lungeSpeed: 192,
  radius: 15,
  maxHp: 72,
  damage: 14,
  attackCooldown: 1.05,
  telegraphRange: 640,
};

export const ITEMS = {
  wood: { id: 'wood', name: 'WOOD', short: 'WOOD', color: PALETTE.wood, maxStack: 99, kind: 'resource' },
  stone: { id: 'stone', name: 'STONE', short: 'STONE', color: PALETTE.stone, maxStack: 99, kind: 'resource' },
  fiber: { id: 'fiber', name: 'FIBER', short: 'FIBER', color: PALETTE.fiber, maxStack: 99, kind: 'resource' },
  berries: { id: 'berries', name: 'BERRIES', short: 'BERRY', color: PALETTE.berry, maxStack: 99, kind: 'food' },
  campfire: { id: 'campfire', name: 'CAMPFIRE', short: 'FIRE', color: PALETTE.amber, maxStack: 10, kind: 'placeable' },
  torch: { id: 'torch', name: 'TORCH', short: 'TORCH', color: PALETTE.amberBright, maxStack: 5, kind: 'tool' },
  spear: { id: 'spear', name: 'WOODEN SPEAR', short: 'SPEAR', color: PALETTE.cyan, maxStack: 1, kind: 'weapon' },
  wall: { id: 'wall', name: 'SHELTER WALL', short: 'WALL', color: '#47b8d6', maxStack: 20, kind: 'placeable' },
};

export const INVENTORY_SIZE = 8;
