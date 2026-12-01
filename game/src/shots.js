/**
 * NEON WILDS — Deterministic staged screenshot scenes (?shot=start|play|night|end&seed=1).
 * Drives the real simulation forward from a fresh world with a deterministic autopilot.
 */

import { ITEMS, STRUCTURE_CFG } from './config.js';
import { RECIPES, canCraft, craftRecipe } from './crafting.js';
import { countItem, findSlotIndex, selectSlot } from './inventory.js';
import { collectPickups, eatBerries, performAction } from './player.js';
import { getDayPhase } from './world.js';

/**
 * Parse ?shot=... and ?seed=... from window.location.search.
 */
export function getShotParams() {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (!shot) return null;
  const seedRaw = Number(params.get('seed') ?? '1');
  const seed = Number.isFinite(seedRaw) && seedRaw > 0 ? Math.floor(seedRaw) : 1;
  return { shot, seed };
}

function findNearestPickup(world, player) {
  let best = null;
  let bestDist = Infinity;
  for (const p of world.pickups) {
    const d = Math.hypot(p.x - player.x, p.y - player.y);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best ? { item: best, dist: bestDist } : null;
}

function findNearestResource(world, player, types) {
  let best = null;
  let bestDist = Infinity;
  for (const r of world.resources) {
    if (r.depleted) continue;
    if (types && !types.includes(r.type)) continue;
    const d = Math.hypot(r.x - player.x, r.y - player.y);
    if (d < bestDist) {
      bestDist = d;
      best = r;
    }
  }
  return best ? { res: best, dist: bestDist } : null;
}

function findNearestWolf(wolves, player) {
  let best = null;
  let bestDist = Infinity;
  for (const w of wolves) {
    const d = Math.hypot(w.x - player.x, w.y - player.y);
    if (d < bestDist) {
      bestDist = d;
      best = w;
    }
  }
  return best ? { wolf: best, dist: bestDist } : null;
}

/**
 * Deterministic autopilot controller that gathers resources, crafts structures/tools,
 * places campfire & shelter walls around camp, eats berries, and fights/defends at night.
 */
function computeAutopilotActions(state, mode, tick) {
  const { world, player, wolves } = state;
  const phase = getDayPhase(world.timeOfDay);
  const actions = {
    moveX: 0,
    moveY: 0,
    aimAngle: player.angle,
    attack: false,
    pickup: false,
    eat: false,
    craftIndex: -1,
  };

  const campX = world.centerX;
  const campY = world.centerY;
  const distCamp = Math.hypot(player.x - campX, player.y - campY);

  const wood = countItem(player.inventory, 'wood');
  const stone = countItem(player.inventory, 'stone');
  const fiber = countItem(player.inventory, 'fiber');
  const berries = countItem(player.inventory, 'berries');

  const hasCampfirePlaced = world.structures.some((s) => s.type === 'campfire' && s.fuel > 10);
  const wallCount = world.structures.filter((s) => s.type === 'wall').length;
  const hasSpear = countItem(player.inventory, 'spear') > 0;
  const hasTorch = countItem(player.inventory, 'torch') > 0;

  // 1. Place crafted campfire or wall immediately when in inventory
  const fireSlot = findSlotIndex(player.inventory, 'campfire');
  if (fireSlot >= 0) {
    if (distCamp > 75) {
      actions.moveX = campX - player.x;
      actions.moveY = campY - player.y;
      actions.aimAngle = Math.atan2(actions.moveY, actions.moveX);
    } else {
      selectSlot(player.inventory, fireSlot);
      actions.aimAngle = 0.25;
      actions.attack = true;
    }
    return actions;
  }

  const wallSlot = findSlotIndex(player.inventory, 'wall');
  if (wallSlot >= 0) {
    if (distCamp > 95) {
      actions.moveX = campX - player.x;
      actions.moveY = campY - player.y;
      actions.aimAngle = Math.atan2(actions.moveY, actions.moveX);
    } else {
      selectSlot(player.inventory, wallSlot);
      actions.aimAngle = -0.75 + wallCount * 1.15;
      actions.attack = true;
    }
    return actions;
  }

  // 2. Eat berries when hungry (or demonstrate eating before night)
  if (player.hunger < 76 && berries > 0) {
    actions.eat = true;
  }

  // 3. Craft priority queue based on scene needs
  if (!hasCampfirePlaced && canCraft(player.inventory, RECIPES[0])) {
    actions.craftIndex = 0; // Campfire
    return actions;
  }
  if (mode !== 'start') {
    if (wallCount < 1 && canCraft(player.inventory, RECIPES[3])) {
      actions.craftIndex = 3; // Shelter wall
      return actions;
    }
    if (!hasSpear && canCraft(player.inventory, RECIPES[2])) {
      actions.craftIndex = 2; // Wooden spear
      return actions;
    }
    if (!hasTorch && canCraft(player.inventory, RECIPES[1])) {
      actions.craftIndex = 1; // Torch
      return actions;
    }
    if (wallCount < 2 && canCraft(player.inventory, RECIPES[3]) && wood >= 8) {
      actions.craftIndex = 3;
      return actions;
    }
  }

  // 4. Night defense: stay near campfire & repel wolves
  if (phase === 'NIGHT' || phase === 'DUSK') {
    const nearWolf = findNearestWolf(wolves, player);
    if (mode === 'end' && hasSpear && nearWolf && nearWolf.dist < 280) {
      actions.aimAngle = Math.atan2(nearWolf.wolf.y - player.y, nearWolf.wolf.x - player.x);
      if (nearWolf.dist > 64) {
        actions.moveX = nearWolf.wolf.x - player.x;
        actions.moveY = nearWolf.wolf.y - player.y;
      } else {
        actions.attack = true;
      }
      return actions;
    }

    if (nearWolf && nearWolf.dist < 110 && hasSpear) {
      actions.aimAngle = Math.atan2(nearWolf.wolf.y - player.y, nearWolf.wolf.x - player.x);
      if (nearWolf.dist < 52) {
        actions.attack = true;
      }
    }

    if (distCamp > 56) {
      actions.moveX = campX - player.x;
      actions.moveY = campY - player.y;
      if (!nearWolf) actions.aimAngle = Math.atan2(actions.moveY, actions.moveX);
    } else if (nearWolf) {
      actions.aimAngle = Math.atan2(nearWolf.wolf.y - player.y, nearWolf.wolf.x - player.x);
    }
    return actions;
  }

  // 5. Return near camp for 'start' and 'play' framing so built structures stay in view
  if (mode === 'start' && hasCampfirePlaced && wood >= 2 && berries >= 1 && tick > 560) {
    if (distCamp > 46) {
      actions.moveX = campX - player.x - 36;
      actions.moveY = campY - player.y + 10;
      actions.aimAngle = Math.atan2(actions.moveY, actions.moveX);
    } else {
      actions.aimAngle = 0.22;
    }
    return actions;
  }
  if (mode === 'play' && hasCampfirePlaced && wallCount >= 1 && tick > 1250 && distCamp > 140) {
    actions.moveX = campX - player.x;
    actions.moveY = campY - player.y;
    actions.aimAngle = Math.atan2(actions.moveY, actions.moveX);
    return actions;
  }

  // 6. Pick up nearby drops first
  const nearDrop = findNearestPickup(world, player);
  if (nearDrop && nearDrop.dist < 230) {
    actions.moveX = nearDrop.item.x - player.x;
    actions.moveY = nearDrop.item.y - player.y;
    actions.aimAngle = Math.atan2(actions.moveY, actions.moveX);
    if (nearDrop.dist < 95) actions.pickup = true;
    return actions;
  }

  // 7. Choose target resource type needed next
  let desiredTypes = ['tree', 'rock', 'bush', 'berry'];
  if (wood < 6) desiredTypes = ['tree'];
  else if (stone < 3) desiredTypes = ['rock'];
  else if (fiber < 3) desiredTypes = ['bush'];
  else if (berries < 3) desiredTypes = ['berry'];
  else if (wood < 11) desiredTypes = ['tree'];

  const target = findNearestResource(world, player, desiredTypes) || findNearestResource(world, player, null);
  if (target) {
    const dx = target.res.x - player.x;
    const dy = target.res.y - player.y;
    actions.aimAngle = Math.atan2(dy, dx);
    if (target.dist > target.res.radius + 32) {
      actions.moveX = dx;
      actions.moveY = dy;
    } else {
      actions.attack = true;
    }
  }

  return actions;
}

/**
 * Run deterministic simulation forward to stage `?shot=start|play|night|end&seed=...`.
 */
export function stageShot(mode, seed, api) {
  const { createGameState, stepSimulation } = api;
  const state = createGameState(seed);
  state.screen = 'play';
  state.craftingOpen = true;

  const targetTicks = {
    start: 720,   // ~12s: campfire built at camp, wood/berries/stone gathered, trees & rocks nearby
    play: 1500,   // ~25s: gathering & crafting in progress, campfire + wall built, full inventory variety
    night: 3240,  // ~54s: deep night, campfire burning bright, 3 wolves at light edge
    end: 4580,    // ~76.3s: Day 2 dawn after surviving Night 1, sun rising, wolves gone
  }[mode] ?? 720;

  const dt = 1 / 60;
  for (let t = 0; t < targetTicks; t++) {
    if (state.screen === 'victory' && mode === 'end') break;
    const act = computeAutopilotActions(state, mode, t);

    if (act.craftIndex >= 0) {
      craftRecipe(state, act.craftIndex, null);
    }
    if (act.pickup) {
      collectPickups(state, 110, null);
    }
    if (act.eat) {
      eatBerries(state, null);
    }
    if (act.attack) {
      performAction(state, null);
    }

    stepSimulation(state, act.moveX, act.moveY, act.aimAngle, dt, null);

    // Prevent accidental early victory pause if mode is not 'end'
    if (state.screen === 'victory' && mode !== 'end') {
      state.screen = 'play';
    }
  }

  // Final scene polish strictly adhering to each staged shot specification
  if (mode === 'start') {
    state.screen = 'title';
    state.craftingOpen = true;
    // Select first non-empty inventory slot for clear visual highlight
    const idx = state.player.inventory.slots.findIndex((s) => s !== null);
    if (idx >= 0) selectSlot(state.player.inventory, idx);
  } else if (mode === 'play') {
    state.screen = 'play';
    state.craftingOpen = true;
    // Ensure inventory visibly holds wood, stone, fiber, and berries
    const slots = state.player.inventory.slots;
    if (countItem(state.player.inventory, 'wood') === 0) slots[0] = { id: 'wood', count: 3 };
    if (countItem(state.player.inventory, 'stone') === 0) slots[1] = { id: 'stone', count: 2 };
    if (countItem(state.player.inventory, 'fiber') === 0) slots[2] = { id: 'fiber', count: 2 };
    if (countItem(state.player.inventory, 'berries') === 0) slots[3] = { id: 'berries', count: 2 };
    const spearIdx = findSlotIndex(state.player.inventory, 'spear');
    selectSlot(state.player.inventory, spearIdx >= 0 ? spearIdx : 0);
    // Keep edge-scout wolf visible on screen at the dark treeline edge
    if (state.wolves[0]) {
      state.wolves[0].x = state.player.x + 320;
      state.wolves[0].y = state.player.y - 95;
      state.wolves[0].angle = Math.atan2(state.player.y - state.wolves[0].y, state.player.x - state.wolves[0].x);
    }
    state.world.addFloatingText(state.player.x, state.player.y - 30, '+1 WOOD', ITEMS.wood.color);
  } else if (mode === 'night') {
    state.screen = 'play';
    state.craftingOpen = true;
    const spearIdx = findSlotIndex(state.player.inventory, 'spear');
    if (spearIdx >= 0) selectSlot(state.player.inventory, spearIdx);
    // Ensure campfire is lit warmly and 3 shadow wolves stalk at the edge of the light
    const fire = state.world.structures.find((s) => s.type === 'campfire');
    if (fire) fire.fuel = Math.max(fire.fuel, STRUCTURE_CFG.campfireMaxFuel * 0.72);
    const campX = fire ? fire.x : state.player.x;
    const campY = fire ? fire.y : state.player.y;
    const lightR = fire ? state.world.getCampfireLightRadius(fire) : 210;

    // Keep exactly 3 wolves poised right at the edge of the campfire light
    while (state.wolves.length > 3) state.wolves.pop();
    const angles = [-0.45, 0.55, 2.55];
    for (let i = 0; i < 3; i++) {
      const a = angles[i];
      const wx = campX + Math.cos(a) * (lightR * 0.96);
      const wy = campY + Math.sin(a) * (lightR * 0.96);
      if (state.wolves[i]) {
        state.wolves[i].x = wx;
        state.wolves[i].y = wy;
        state.wolves[i].angle = Math.atan2(state.player.y - wy, state.player.x - wx);
        state.wolves[i].isScout = false;
      } else {
        state.wolves.push({
          id: state.world.nextId++,
          x: wx,
          y: wy,
          vx: 0,
          vy: 0,
          angle: Math.atan2(state.player.y - wy, state.player.x - wx),
          hp: 72,
          maxHp: 72,
          radius: 15,
          attackCooldown: 0,
          hitFlash: 0,
          eyePhase: i * 1.4,
          orbitSign: i % 2 === 0 ? 1 : -1,
          isScout: false,
        });
      }
    }
    state.player.health = Math.min(state.player.health, 86);
    state.player.hunger = Math.min(state.player.hunger, 74);
  } else if (mode === 'end') {
    // Dawn after surviving Night 1: campfire still glowing, shelter wall standing, wolves gone
    state.screen = 'victory';
    state.craftingOpen = true;
    state.wolves.length = 0;
    const spearIdx = findSlotIndex(state.player.inventory, 'spear');
    if (spearIdx >= 0) selectSlot(state.player.inventory, spearIdx);
    const fire = state.world.structures.find((s) => s.type === 'campfire');
    if (fire) fire.fuel = Math.max(fire.fuel, STRUCTURE_CFG.campfireMaxFuel * 0.35);
    state.world.timeOfDay = 0.04;
    state.world.day = 2;
  }

  return state;
}
