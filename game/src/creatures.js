/**
 * NEON WILDS — Shadow wolf spawning, light-fear AI, wall blocking, and combat.
 */

import { PALETTE, STRUCTURE_CFG, WOLF_CFG, WORLD_H, WORLD_W } from './config.js';
import { getPlayerTorchRadius } from './player.js';
import { getDayPhase } from './world.js';

export function createWolf(id, x, y, nightNum = 1, isScout = false) {
  const hpBonus = (nightNum - 1) * 18;
  return {
    id,
    x,
    y,
    vx: 0,
    vy: 0,
    angle: 0,
    hp: WOLF_CFG.maxHp + hpBonus,
    maxHp: WOLF_CFG.maxHp + hpBonus,
    radius: WOLF_CFG.radius,
    attackCooldown: 0,
    hitFlash: 0,
    eyePhase: (id * 1.7) % (Math.PI * 2),
    orbitSign: id % 2 === 0 ? 1 : -1,
    isScout,
  };
}

/**
 * Spawn a wolf on land near the dark perimeter outside camp light.
 */
function spawnEdgeWolf(world, player, wolves, nightNum) {
  for (let tries = 0; tries < 40; tries++) {
    const ang = world.rng.range(0, Math.PI * 2);
    const dist = world.rng.range(430, 620);
    const wx = Math.max(80, Math.min(WORLD_W - 80, player.x + Math.cos(ang) * dist));
    const wy = Math.max(80, Math.min(WORLD_H - 80, player.y + Math.sin(ang) * dist));
    if (!world.isOnLand(wx, wy, 10)) continue;

    // Ensure outside campfire light
    let insideFire = false;
    for (const s of world.structures) {
      if (s.type === 'campfire' && s.fuel > 0) {
        if (Math.hypot(wx - s.x, wy - s.y) < world.getCampfireLightRadius(s) + 40) {
          insideFire = true;
          break;
        }
      }
    }
    if (insideFire) continue;

    wolves.push(createWolf(world.nextId++, wx, wy, nightNum, false));
    return true;
  }
  return false;
}

/**
 * Update all shadow wolves for one fixed tick.
 */
export function updateWolves(state, dt, audio) {
  const { world, player, wolves } = state;
  const phase = getDayPhase(world.timeOfDay);
  const isNight = phase === 'NIGHT';
  const isDusk = phase === 'DUSK';

  if (state.wolfSpawnTimer === undefined) state.wolfSpawnTimer = 1.5;

  // Dawn burns away active night wolves
  if (phase === 'DAWN') {
    for (let i = wolves.length - 1; i >= 0; i--) {
      const w = wolves[i];
      if (w.isScout) continue;
      world.spawnBurst(w.x, w.y, PALETTE.amberBright, 10, 95);
      wolves.splice(i, 1);
    }
    return;
  }

  // Night spawning logic
  if (isNight || isDusk) {
    const nightCap = isNight ? Math.min(10, 3 + (world.day - 1) * 2) : 1;
    state.wolfSpawnTimer -= dt;
    if (wolves.length < nightCap && state.wolfSpawnTimer <= 0) {
      if (spawnEdgeWolf(world, player, wolves, world.day)) {
        if (audio && isNight) audio.playHowl();
      }
      state.wolfSpawnTimer = Math.max(2.0, 4.8 - (world.day - 1) * 0.6);
    }
  }

  const torchR = getPlayerTorchRadius(player, world);
  const speedScale = 1 + (world.day - 1) * 0.08;

  for (let i = wolves.length - 1; i >= 0; i--) {
    const w = wolves[i];
    if (w.attackCooldown > 0) w.attackCooldown = Math.max(0, w.attackCooldown - dt);
    if (w.hitFlash > 0) w.hitFlash = Math.max(0, w.hitFlash - dt * 6);

    const dxP = player.x - w.x;
    const dyP = player.y - w.y;
    const distP = Math.hypot(dxP, dyP) || 1;

    // Determine desired steering vector
    let steerX = dxP / distP;
    let steerY = dyP / distP;

    // Daytime scout wolf stays shy at forest edge unless player gets close
    if (!isNight && !isDusk) {
      if (distP < 270) {
        steerX = -dxP / distP;
        steerY = -dyP / distP;
      } else {
        // Prowl tangentially at edge
        steerX = (-dyP / distP) * w.orbitSign * 0.55;
        steerY = (dxP / distP) * w.orbitSign * 0.55;
      }
    }

    // Firelight repulsion: lit campfires & torch hold wolves back at the light edge
    let heldByFire = false;
    for (const s of world.structures) {
      if (s.type === 'campfire' && s.fuel > 0) {
        const lightR = world.getCampfireLightRadius(s);
        const keepOutR = Math.max(95, lightR * 0.84 - (world.day - 1) * 10);
        const dxF = w.x - s.x;
        const dyF = w.y - s.y;
        const distF = Math.hypot(dxF, dyF) || 1;
        if (distF < keepOutR + 28) {
          heldByFire = true;
          const pushWeight = distF < keepOutR ? 2.2 : 1.0;
          const tangX = (-dyF / distF) * w.orbitSign;
          const tangY = (dxF / distF) * w.orbitSign;
          steerX += (dxF / distF) * pushWeight + tangX * 0.85;
          steerY += (dyF / distF) * pushWeight + tangY * 0.85;
        }
      }
    }

    if (torchR > 0) {
      const torchKeepOut = STRUCTURE_CFG.torchSafeRadius * (1 - 0.18 * world.rainLevel);
      if (distP < torchKeepOut + 24) {
        heldByFire = true;
        const pushWeight = distP < torchKeepOut ? 2.0 : 0.9;
        const tangX = (-dyP / distP) * w.orbitSign;
        const tangY = (dxP / distP) * w.orbitSign;
        steerX += (-dxP / distP) * pushWeight + tangX * 0.85;
        steerY += (-dyP / distP) * pushWeight + tangY * 0.85;
      }
    }

    const sMag = Math.hypot(steerX, steerY) || 1;
    const baseSpd = (distP < 120 && !heldByFire && isNight ? WOLF_CFG.lungeSpeed : WOLF_CFG.baseSpeed) * speedScale;
    const desiredVx = (steerX / sMag) * (isNight ? baseSpd : baseSpd * 0.6);
    const desiredVy = (steerY / sMag) * (isNight ? baseSpd : baseSpd * 0.6);

    w.vx += (desiredVx - w.vx) * Math.min(1, dt * 6.5);
    w.vy += (desiredVy - w.vy) * Math.min(1, dt * 6.5);

    const prevX = w.x;
    const prevY = w.y;
    w.x += w.vx * dt;
    w.y += w.vy * dt;

    if (!world.isOnLand(w.x, w.y)) {
      w.x = prevX;
      w.y = prevY;
    }

    // Shelter walls block wolves solidly
    for (const s of world.structures) {
      if (s.type === 'wall') {
        const minDist = w.radius + STRUCTURE_CFG.wallCollisionRadius + 4;
        const dxW = w.x - s.x;
        const dyW = w.y - s.y;
        const distW = Math.hypot(dxW, dyW) || 1;
        if (distW < minDist) {
          const push = minDist - distW;
          w.x += (dxW / distW) * push;
          w.y += (dyW / distW) * push;
          // On night 2+, blocked wolves slowly scratch walls
          if (world.day >= 2 && isNight && w.attackCooldown <= 0) {
            s.hp -= 6;
            w.attackCooldown = 1.2;
            world.spawnBurst(s.x, s.y, PALETTE.amber, 4, 60);
          }
        }
      }
    }

    // Wolf-to-wolf spacing
    for (let j = i - 1; j >= 0; j--) {
      const other = wolves[j];
      const dx = w.x - other.x;
      const dy = w.y - other.y;
      const d = Math.hypot(dx, dy) || 1;
      const minD = w.radius + other.radius + 6;
      if (d < minD) {
        const push = (minD - d) * 0.5;
        w.x += (dx / d) * push;
        w.y += (dy / d) * push;
        other.x -= (dx / d) * push;
        other.y -= (dy / d) * push;
      }
    }

    w.angle = Math.atan2(player.y - w.y, player.x - w.x);

    // Bite player if within melee reach and not repelled
    const newDistP = Math.hypot(player.x - w.x, player.y - w.y);
    if (isNight && newDistP <= w.radius + player.radius + 8 && w.attackCooldown <= 0) {
      const biteDmg = WOLF_CFG.damage + (world.day - 1) * 3;
      player.health = Math.max(0, player.health - biteDmg);
      player.hitFlash = 1;
      w.attackCooldown = WOLF_CFG.attackCooldown;
      world.spawnBurst(player.x, player.y, PALETTE.red, 10, 110);
      world.addFloatingText(player.x, player.y - 28, `-${biteDmg} HP`, PALETTE.red);
      if (audio) audio.playHit();
    }
  }
}
