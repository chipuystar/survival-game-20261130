/**
 * NEON WILDS — Player state, movement, health/hunger/safety, gathering, eating, and building.
 */

import { ITEMS, PALETTE, PLAYER_CFG, STRUCTURE_CFG, WORLD_H, WORLD_W } from './config.js';
import { addItem, consumeFromSlot, countItem, findSlotIndex, getSelected } from './inventory.js';
import { getDayPhase } from './world.js';

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function createPlayer(x, y) {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    angle: -0.35,
    radius: PLAYER_CFG.radius,
    health: PLAYER_CFG.maxHealth,
    maxHealth: PLAYER_CFG.maxHealth,
    hunger: PLAYER_CFG.maxHunger,
    maxHunger: PLAYER_CFG.maxHunger,
    safety: PLAYER_CFG.maxSafety,
    maxSafety: PLAYER_CFG.maxSafety,
    torchFuel: 0,
    swingTimer: 0,
    swingCooldown: 0,
    swingAngle: 0,
    hitFlash: 0,
    stepPhase: 0,
    gatheredTotal: 0,
    craftedCount: 0,
    builtCount: 0,
    wolvesSlain: 0,
    inventory: null, // assigned in main/state creation
  };
}

/**
 * Return active torch light radius if player has a torch and fuel.
 */
export function getPlayerTorchRadius(player, world) {
  if (countItem(player.inventory, 'torch') <= 0 || player.torchFuel <= 0) return 0;
  const rainDim = 1 - 0.18 * world.rainLevel;
  const flicker = 1 + Math.sin(world.elapsed * 11.2 + 1.3) * 0.04;
  return STRUCTURE_CFG.torchLightRadius * rainDim * flicker;
}

/**
 * Check if player is currently standing within warm firelight.
 */
export function isPlayerInLight(player, world) {
  if (getPlayerTorchRadius(player, world) > 0) return true;
  for (const s of world.structures) {
    if (s.type === 'campfire' && s.fuel > 0) {
      const r = world.getCampfireLightRadius(s);
      if (Math.hypot(player.x - s.x, player.y - s.y) <= r * 0.92) {
        return true;
      }
    }
  }
  return false;
}

function resolveCircleCollisions(player, world) {
  // Clamp to world bounds
  player.x = Math.max(40, Math.min(WORLD_W - 40, player.x));
  player.y = Math.max(40, Math.min(WORLD_H - 40, player.y));

  // Push out of solid resources
  for (const r of world.resources) {
    if (r.depleted || !r.solid) continue;
    const minDist = player.radius + r.radius * 0.72;
    const dx = player.x - r.x;
    const dy = player.y - r.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.001 && dist < minDist) {
      const push = minDist - dist;
      player.x += (dx / dist) * push;
      player.y += (dy / dist) * push;
    }
  }

  // Push out of campfires / shelter walls slightly
  for (const s of world.structures) {
    const rad = s.type === 'campfire' ? 14 : 16;
    const minDist = player.radius + rad;
    const dx = player.x - s.x;
    const dy = player.y - s.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.001 && dist < minDist) {
      const push = minDist - dist;
      player.x += (dx / dist) * push;
      player.y += (dy / dist) * push;
    }
  }
}

export function updatePlayer(state, moveX, moveY, aimAngle, dt, audio) {
  const { player, world } = state;

  if (player.swingCooldown > 0) player.swingCooldown = Math.max(0, player.swingCooldown - dt);
  if (player.swingTimer > 0) player.swingTimer = Math.max(0, player.swingTimer - dt);
  if (player.hitFlash > 0) player.hitFlash = Math.max(0, player.hitFlash - dt * 4);

  // Movement
  const mag = Math.hypot(moveX, moveY);
  const nx = mag > 0.01 ? moveX / mag : 0;
  const ny = mag > 0.01 ? moveY / mag : 0;

  const targetVx = nx * PLAYER_CFG.speed;
  const targetVy = ny * PLAYER_CFG.speed;
  player.vx += (targetVx - player.vx) * Math.min(1, dt * 16);
  player.vy += (targetVy - player.vy) * Math.min(1, dt * 16);

  const prevX = player.x;
  const prevY = player.y;

  player.x += player.vx * dt;
  if (!world.isOnLand(player.x, player.y)) player.x = prevX;

  player.y += player.vy * dt;
  if (!world.isOnLand(player.x, player.y)) player.y = prevY;

  resolveCircleCollisions(player, world);

  if (mag > 0.1) {
    player.stepPhase += dt * 11;
  }

  if (aimAngle !== null && aimAngle !== undefined) {
    player.angle = aimAngle;
  } else if (mag > 0.1) {
    player.angle = Math.atan2(ny, nx);
  }

  // Torch burn at dusk/night
  const phase = getDayPhase(world.timeOfDay);
  if ((phase === 'NIGHT' || phase === 'DUSK') && countItem(player.inventory, 'torch') > 0) {
    if (player.torchFuel <= 0) {
      player.torchFuel = STRUCTURE_CFG.torchMaxFuel;
    }
    player.torchFuel -= dt;
    if (player.torchFuel <= 0) {
      const idx = findSlotIndex(player.inventory, 'torch');
      if (idx >= 0) consumeFromSlot(player.inventory, idx, 1);
      if (countItem(player.inventory, 'torch') > 0) {
        player.torchFuel = STRUCTURE_CFG.torchMaxFuel;
      } else {
        player.torchFuel = 0;
        world.addFloatingText(player.x, player.y - 34, 'TORCH EXPIRED', PALETTE.amber);
      }
    }
  }

  // Hunger drain
  player.hunger = Math.max(0, player.hunger - PLAYER_CFG.hungerDrainPerSec * dt);

  // Safety / darkness drain at night
  const lit = isPlayerInLight(player, world);
  if (phase === 'NIGHT' && !lit) {
    const fogPenalty = 1 + 0.35 * world.fogLevel;
    player.safety = Math.max(0, player.safety - PLAYER_CFG.darkSafetyDrainPerSec * fogPenalty * dt);
    if (player.safety <= 0) {
      player.health = Math.max(0, player.health - PLAYER_CFG.darkHealthDrainPerSec * dt);
    }
  } else {
    player.safety = Math.min(player.maxSafety, player.safety + PLAYER_CFG.safeRecoveryPerSec * dt);
  }

  // Starvation & slow health regeneration
  if (player.hunger <= 0) {
    player.health = Math.max(0, player.health - PLAYER_CFG.starveDrainPerSec * dt);
  } else if (player.hunger > player.maxHunger * 0.5 && player.safety > 20 && player.health < player.maxHealth) {
    player.health = Math.min(player.maxHealth, player.health + PLAYER_CFG.healthRegenPerSec * dt);
  }

  // Auto-collect pickups directly under player feet
  collectPickups(state, PLAYER_CFG.autoPickupRadius, audio);
}

/**
 * Pick up ground drops within `radius`.
 */
export function collectPickups(state, radius, audio = null) {
  const { player, world } = state;
  let pickedAny = false;

  for (let i = world.pickups.length - 1; i >= 0; i--) {
    const p = world.pickups[i];
    if (Math.hypot(p.x - player.x, p.y - player.y) <= radius) {
      const res = addItem(player.inventory, p.itemId, p.count);
      if (res.added > 0) {
        const meta = ITEMS[p.itemId];
        world.addFloatingText(p.x, p.y - 14, `+${res.added} ${meta.name}`, meta.color);
        world.spawnBurst(p.x, p.y, meta.color, 9, 85);
        player.gatheredTotal += res.added;
        pickedAny = true;
        if (res.added >= p.count) {
          world.pickups.splice(i, 1);
        } else {
          p.count -= res.added;
        }
      }
    }
  }

  if (pickedAny && audio) audio.playPickup();
  return pickedAny;
}

/**
 * Eat 1 berry from selected slot (if berry) or first berry slot.
 */
export function eatBerries(state, audio = null) {
  const { player, world } = state;
  const selected = getSelected(player.inventory);
  let idx = selected && selected.id === 'berries' ? player.inventory.selected : findSlotIndex(player.inventory, 'berries');
  if (idx < 0) return false;

  if (player.hunger >= player.maxHunger - 1) {
    world.addFloatingText(player.x, player.y - 28, 'FULL HUNGER', PALETTE.green);
    return false;
  }

  consumeFromSlot(player.inventory, idx, 1);
  player.hunger = Math.min(player.maxHunger, player.hunger + PLAYER_CFG.berryHungerRestore);
  world.addFloatingText(player.x, player.y - 30, `+${PLAYER_CFG.berryHungerRestore} HUNGER`, PALETTE.green);
  world.spawnBurst(player.x, player.y - 6, PALETTE.green, 10, 80);
  if (audio) audio.playPickup();
  return true;
}

/**
 * Place selected structure (campfire or shelter wall) in front of the player.
 */
export function tryPlaceSelected(state, audio = null) {
  const { player, world } = state;
  const selected = getSelected(player.inventory);
  if (!selected || (selected.id !== 'campfire' && selected.id !== 'wall')) return false;

  const dist = selected.id === 'campfire' ? 50 : 48;
  const tx = player.x + Math.cos(player.angle) * dist;
  const ty = player.y + Math.sin(player.angle) * dist;

  if (!world.isOnLand(tx, ty)) {
    world.addFloatingText(tx, ty - 16, 'WATER BLOCKED', PALETTE.red);
    return false;
  }

  for (const s of world.structures) {
    if (Math.hypot(s.x - tx, s.y - ty) < 30) {
      world.addFloatingText(tx, ty - 16, 'TOO CLOSE', PALETTE.red);
      return false;
    }
  }

  for (const r of world.resources) {
    if (!r.depleted && r.solid && Math.hypot(r.x - tx, r.y - ty) < r.radius + 14) {
      world.addFloatingText(tx, ty - 16, 'BLOCKED', PALETTE.red);
      return false;
    }
  }

  consumeFromSlot(player.inventory, player.inventory.selected, 1);
  world.addStructure(selected.id, tx, ty, player.angle);
  player.builtCount += 1;

  const label = selected.id === 'campfire' ? 'CAMPFIRE LIT' : 'WALL BUILT';
  const color = selected.id === 'campfire' ? PALETTE.amber : PALETTE.cyan;
  world.addFloatingText(tx, ty - 24, label, color);
  world.spawnBurst(tx, ty, color, 14, 100);
  if (audio) audio.playCraft();
  return true;
}

/**
 * Perform primary click / Space action: place selected structure OR swing to attack/gather.
 */
export function performAction(state, audio = null) {
  const { player, world, wolves } = state;
  if (player.swingCooldown > 0) return false;

  const selected = getSelected(player.inventory);
  if (selected && (selected.id === 'campfire' || selected.id === 'wall')) {
    if (tryPlaceSelected(state, audio)) {
      player.swingCooldown = 0.22;
      return true;
    }
  }

  const hasSpear = countItem(player.inventory, 'spear') > 0;
  const reach = hasSpear ? PLAYER_CFG.spearReach : PLAYER_CFG.baseReach;
  const dmg = hasSpear ? PLAYER_CFG.spearDamage : PLAYER_CFG.bareDamage;

  player.swingCooldown = PLAYER_CFG.swingCooldown;
  player.swingTimer = PLAYER_CFG.swingDuration;
  player.swingAngle = player.angle;

  let hitSomething = false;

  // 1. Attack shadow wolves in arc
  for (let i = wolves.length - 1; i >= 0; i--) {
    const w = wolves[i];
    const dx = w.x - player.x;
    const dy = w.y - player.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= reach + w.radius) {
      const ang = Math.atan2(dy, dx);
      if (Math.abs(angleDiff(ang, player.angle)) <= PLAYER_CFG.swingArc * 0.55 || dist < 34) {
        w.hp -= dmg;
        w.hitFlash = 1;
        const kb = hasSpear ? 240 : 120;
        if (dist > 0.1) {
          w.vx += (dx / dist) * kb;
          w.vy += (dy / dist) * kb;
        }
        world.spawnBurst(w.x, w.y, PALETTE.red, 10, 120);
        world.addFloatingText(w.x, w.y - 22, `-${dmg}`, PALETTE.amberBright);
        hitSomething = true;

        if (w.hp <= 0) {
          world.spawnBurst(w.x, w.y, PALETTE.cyan, 16, 140);
          world.addFloatingText(w.x, w.y - 34, 'WOLF SLAIN', PALETTE.cyan);
          player.wolvesSlain += 1;
          wolves.splice(i, 1);
        }
      }
    }
  }

  if (hitSomething) {
    if (audio) audio.playHit();
    return true;
  }

  // 2. Gather closest non-depleted resource in swing arc
  let bestRes = null;
  let bestDist = Infinity;
  for (const r of world.resources) {
    if (r.depleted) continue;
    const dx = r.x - player.x;
    const dy = r.y - player.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= reach + r.radius * 0.6) {
      const ang = Math.atan2(dy, dx);
      if (Math.abs(angleDiff(ang, player.angle)) <= PLAYER_CFG.swingArc * 0.65 || dist < 34) {
        if (dist < bestDist) {
          bestDist = dist;
          bestRes = r;
        }
      }
    }
  }

  if (bestRes) {
    bestRes.hp -= 1;
    bestRes.hitFlash = 1;
    bestRes.shake = 1;
    const meta = ITEMS[bestRes.drop];
    world.spawnBurst(bestRes.x, bestRes.y, meta.color, 7, 90);

    if (bestRes.hp === Math.floor(bestRes.maxHp / 2)) {
      world.spawnPickup(bestRes.drop, 1, bestRes.x, bestRes.y);
    }

    if (bestRes.hp <= 0) {
      bestRes.depleted = true;
      bestRes.regrowTimer = bestRes.type === 'berry' ? 45 : 95;
      const remaining = Math.max(1, bestRes.dropCount - 1);
      world.spawnPickup(bestRes.drop, remaining, bestRes.x, bestRes.y);
      world.spawnBurst(bestRes.x, bestRes.y, meta.color, 12, 115);
    }

    if (audio) audio.playHit();
    return true;
  }

  return false;
}
