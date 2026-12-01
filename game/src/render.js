/**
 * NEON WILDS — Complete Canvas 2D renderer: island terrain, entities, dynamic lighting, weather, and HUD.
 */

import {
  GRID_COLS,
  GRID_ROWS,
  HEIGHT,
  INVENTORY_SIZE,
  ITEMS,
  PALETTE,
  PHASES,
  STRUCTURE_CFG,
  TILE_SIZE,
  WIDTH,
  WOLF_CFG,
  WORLD_H,
  WORLD_W,
} from './config.js';
import { RECIPES, canCraft } from './crafting.js';
import { countItem, getSelected } from './inventory.js';
import { getPlayerTorchRadius, isPlayerInLight } from './player.js';
import { getAmbientDarkness, getClockString, getDayPhase } from './world.js';

const FONT_TITLE = '"Bungee", sans-serif';
const FONT_HUD = '"Chakra Petch", sans-serif';

/**
 * Compute clickable HUD layout rectangles in logical 1280x720 space.
 */
export function getHudLayout() {
  const slotSize = 62;
  const slotGap = 8;
  const invTotalW = INVENTORY_SIZE * slotSize + (INVENTORY_SIZE - 1) * slotGap;
  const invX = Math.round((WIDTH - invTotalW) * 0.5);
  const invY = HEIGHT - 108;

  const slots = [];
  for (let i = 0; i < INVENTORY_SIZE; i++) {
    slots.push({
      index: i,
      x: invX + i * (slotSize + slotGap),
      y: invY,
      w: slotSize,
      h: slotSize,
    });
  }

  const craftX = 16;
  const craftY = 108;
  const craftW = 248;
  const recipeRects = RECIPES.map((r, i) => ({
    index: i,
    x: craftX + 10,
    y: craftY + 42 + i * 62,
    w: craftW - 20,
    h: 54,
  }));

  const muteBtn = { x: WIDTH - 64, y: 18, w: 42, h: 36 };
  const craftToggleBtn = { x: 16, y: 108, w: 128, h: 34 };

  const startBtn = { x: WIDTH * 0.5 - 130, y: 208, w: 260, h: 34 };
  const resumeBtn = { x: WIDTH * 0.5 - 120, y: 344, w: 240, h: 44 };
  const restartBtn = { x: WIDTH * 0.5 - 120, y: 400, w: 240, h: 44 };
  const victoryContinueBtn = { x: WIDTH * 0.5 - 220, y: 246, w: 210, h: 40 };
  const victoryRestartBtn = { x: WIDTH * 0.5 + 10, y: 246, w: 210, h: 40 };

  return {
    slots,
    invBox: { x: invX - 10, y: invY - 8, w: invTotalW + 20, h: slotSize + 16 },
    craftPanel: { x: craftX, y: craftY, w: craftW, h: 298 },
    recipeRects,
    muteBtn,
    craftToggleBtn,
    startBtn,
    resumeBtn,
    restartBtn,
    victoryContinueBtn,
    victoryRestartBtn,
  };
}

export class Renderer {
  constructor() {
    this.terrainCanvas = null;
    this.terrainSeed = null;

    this.lightCanvas = document.createElement('canvas');
    this.lightCanvas.width = WIDTH;
    this.lightCanvas.height = HEIGHT;
    this.lightCtx = this.lightCanvas.getContext('2d');
  }

  _ensureTerrainCache(world) {
    if (this.terrainCanvas && this.terrainSeed === world.seed) return;
    this.terrainSeed = world.seed;

    // Render terrain at half-res (1200x900) with smooth anti-aliased coastline contours
    const scale = 0.5;
    const cw = Math.floor(WORLD_W * scale);
    const ch = Math.floor(WORLD_H * scale);
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const tctx = c.getContext('2d');
    const img = tctx.createImageData(cw, ch);
    const data = img.data;

    for (let py = 0; py < ch; py++) {
      const wy = py / scale;
      const gy = wy / TILE_SIZE - 0.5;
      const r0 = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(gy)));
      const r1 = Math.min(GRID_ROWS - 1, r0 + 1);
      const fy = Math.max(0, gy - r0);

      for (let px = 0; px < cw; px++) {
        const wx = px / scale;
        const gx = wx / TILE_SIZE - 0.5;
        const c0 = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(gx)));
        const c1 = Math.min(GRID_COLS - 1, c0 + 1);
        const fx = Math.max(0, gx - c0);

        const e00 = world.elevation[r0 * GRID_COLS + c0];
        const e10 = world.elevation[r0 * GRID_COLS + c1];
        const e01 = world.elevation[r1 * GRID_COLS + c0];
        const e11 = world.elevation[r1 * GRID_COLS + c1];
        const e = (e00 + (e10 - e00) * fx) * (1 - fy) + (e01 + (e11 - e01) * fx) * fy;

        let r, g, b;
        if (e < 0.24) {
          r = 5; g = 21; b = 38;
        } else if (e < 0.305) {
          const t = (e - 0.24) / 0.065;
          r = 6 + t * 8;
          g = 28 + t * 34;
          b = 48 + t * 42;
        } else if (e < 0.332) {
          // Smooth neon cyan shoreline rim
          const d = Math.abs(e - 0.3185) / 0.0135;
          const glow = Math.max(0, 1 - d * d);
          r = 16 * (1 - glow);
          g = 52 + glow * 178;
          b = 76 + glow * 172;
        } else if (e < 0.39) {
          // Dark teal beach
          const t = (e - 0.332) / 0.058;
          r = 22 - t * 6;
          g = 54 - t * 10;
          b = 70 - t * 12;
        } else if (e < 0.56) {
          // Outer mossy forest floor
          r = 14; g = 42; b = 56;
        } else if (e < 0.72) {
          // Inner glade
          r = 18; g = 54; b = 68;
        } else {
          // Highland ridge
          r = 25; g = 66; b = 82;
        }

        const idx = (py * cw + px) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
    }

    tctx.putImageData(img, 0, 0);
    this.terrainCanvas = c;
  }

  /**
   * Draw full logical 1280x720 frame onto `ctx`.
   */
  render(ctx, state) {
    const { world, player, wolves } = state;
    this._ensureTerrainCache(world);

    const camX = Math.max(0, Math.min(WORLD_W - WIDTH, player.x - WIDTH * 0.5));
    const camY = Math.max(0, Math.min(WORLD_H - HEIGHT, player.y - HEIGHT * 0.5));

    ctx.save();
    ctx.fillStyle = PALETTE.waterDeep;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // 1. World space transform
    ctx.save();
    ctx.translate(-camX, -camY);

    this._drawTerrain(ctx, world, camX, camY);
    this._drawPickups(ctx, world, camX, camY);
    this._drawStructures(ctx, world, camX, camY);
    this._drawResources(ctx, world, camX, camY);
    this._drawPlacementGhost(ctx, state);
    this._drawPlayer(ctx, state);
    this._drawWolves(ctx, wolves);
    this._drawParticles(ctx, world);

    ctx.restore();

    // 2. Dynamic lighting, fog, wolf-eye telegraphs, rain, floating text
    this._drawLighting(ctx, state, camX, camY);
    this._drawWeather(ctx, world, camX, camY);
    this._drawWolfEyeTelegraphs(ctx, state, camX, camY);

    ctx.save();
    ctx.translate(-camX, -camY);
    this._drawFloatingTexts(ctx, world);
    ctx.restore();

    // 3. HUD & Screens
    this._drawHUD(ctx, state);
    this._drawOverlays(ctx, state);

    ctx.restore();
  }

  _drawTerrain(ctx, world, camX, camY) {
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.terrainCanvas, 0, 0, WORLD_W, WORLD_H);

    // Subtle animated ocean grid/waves in visible ocean
    const pulse = 0.08 + 0.04 * Math.sin(world.elapsed * 2.2);
    ctx.strokeStyle = `rgba(0, 229, 255, ${pulse})`;
    ctx.lineWidth = 1;
    const startX = Math.floor(camX / 120) * 120;
    const startY = Math.floor(camY / 120) * 120;
    for (let x = startX; x < camX + WIDTH + 120; x += 120) {
      if (world.getElevationAt(x, camY + HEIGHT * 0.5) < 0.28) {
        ctx.beginPath();
        ctx.moveTo(x, camY);
        ctx.lineTo(x, camY + HEIGHT);
        ctx.stroke();
      }
    }
    for (let y = startY; y < camY + HEIGHT + 120; y += 120) {
      if (world.getElevationAt(camX + WIDTH * 0.5, y) < 0.28) {
        ctx.beginPath();
        ctx.moveTo(camX, y);
        ctx.lineTo(camX + WIDTH, y);
        ctx.stroke();
      }
    }

    // Grass tufts & neon moss specks
    for (const t of world.tufts) {
      if (t.x < camX - 20 || t.x > camX + WIDTH + 20 || t.y < camY - 20 || t.y > camY + HEIGHT + 20) continue;
      const sway = Math.sin(world.elapsed * 2.4 + t.phase) * 1.6;
      ctx.strokeStyle = t.hue === 'cyan' ? 'rgba(0, 240, 255, 0.28)' : 'rgba(45, 255, 140, 0.22)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(t.x - 2, t.y);
      ctx.lineTo(t.x - 3 + sway, t.y - t.size);
      ctx.moveTo(t.x + 2, t.y);
      ctx.lineTo(t.x + 3 + sway, t.y - t.size * 0.85);
      ctx.stroke();
    }
  }

  _drawResources(ctx, world, camX, camY) {
    for (const r of world.resources) {
      if (r.depleted) continue;
      if (r.x < camX - 50 || r.x > camX + WIDTH + 50 || r.y < camY - 50 || r.y > camY + HEIGHT + 50) continue;

      const shakeX = r.shake > 0 ? Math.sin(world.elapsed * 55) * r.shake * 4 : 0;
      ctx.save();
      ctx.translate(r.x + shakeX, r.y);
      ctx.scale(r.scale, r.scale);

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.beginPath();
      ctx.ellipse(3, 7, r.radius * 0.95, r.radius * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();

      if (r.type === 'tree') {
        // Trunk
        ctx.fillStyle = '#4e3524';
        ctx.fillRect(-4, 2, 8, 12);
        // Layered neon-edged pine canopy
        const layers = [
          { rad: 22, fill: '#0b3a40', stroke: '#19978f', oy: -2 },
          { rad: 16, fill: '#0f4c50', stroke: '#23d4b8', oy: -7 },
          { rad: 10, fill: '#166362', stroke: '#00f0ff', oy: -12 },
        ];
        for (const l of layers) {
          ctx.beginPath();
          for (let k = 0; k < 7; k++) {
            const a = (k / 7) * Math.PI * 2 - Math.PI * 0.5;
            const rad = k % 2 === 0 ? l.rad : l.rad * 0.78;
            const px = Math.cos(a) * rad;
            const py = l.oy + Math.sin(a) * rad;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fillStyle = r.hitFlash > 0 ? '#8ffcff' : l.fill;
          ctx.fill();
          ctx.strokeStyle = l.stroke;
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
      } else if (r.type === 'rock') {
        ctx.beginPath();
        const pts = [
          [-18, 4],
          [-14, -12],
          [2, -16],
          [17, -7],
          [15, 9],
          [-4, 13],
        ];
        pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
        ctx.closePath();
        ctx.fillStyle = r.hitFlash > 0 ? '#cce9ff' : '#32485c';
        ctx.fill();
        ctx.strokeStyle = '#6da7cc';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Neon cyan mineral vein
        ctx.strokeStyle = PALETTE.cyan;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-7, -5);
        ctx.lineTo(2, -1);
        ctx.lineTo(7, 4);
        ctx.stroke();
      } else if (r.type === 'bush') {
        ctx.fillStyle = r.hitFlash > 0 ? '#b9ffd8' : '#164d47';
        ctx.strokeStyle = PALETTE.fiber;
        ctx.lineWidth = 1.4;
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 6, Math.sin(a) * 5 - 2, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      } else if (r.type === 'berry') {
        ctx.fillStyle = r.hitFlash > 0 ? '#d8ffe7' : '#11423a';
        ctx.strokeStyle = '#25a87a';
        ctx.lineWidth = 1.3;
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2 + 0.4;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 6, Math.sin(a) * 5 - 1, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        // Glowing neon-green berries
        const berries = [
          [-6, -5],
          [5, -6],
          [0, 1],
          [-5, 5],
          [6, 4],
        ];
        for (const [bx, by] of berries) {
          ctx.fillStyle = PALETTE.green;
          ctx.beginPath();
          ctx.arc(bx, by, 3.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }
  }

  _drawStructures(ctx, world, camX, camY) {
    for (const s of world.structures) {
      if (s.x < camX - 80 || s.x > camX + WIDTH + 80 || s.y < camY - 80 || s.y > camY + HEIGHT + 80) continue;
      ctx.save();
      ctx.translate(s.x, s.y);

      if (s.type === 'campfire') {
        // Stone ring
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          ctx.fillStyle = '#4e6375';
          ctx.strokeStyle = '#82a3bd';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 14, Math.sin(a) * 12, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        // Logs
        ctx.strokeStyle = '#754629';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-10, -5);
        ctx.lineTo(10, 5);
        ctx.moveTo(-10, 5);
        ctx.lineTo(10, -5);
        ctx.stroke();

        // Flame if fuel remains
        if (s.fuel > 0) {
          const flick = Math.sin(world.elapsed * 14 + s.flickerPhase) * 2.2;
          ctx.fillStyle = 'rgba(255, 140, 28, 0.32)';
          ctx.beginPath();
          ctx.arc(0, -3, 18 + flick * 0.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = PALETTE.amber;
          ctx.beginPath();
          ctx.moveTo(-8, 2);
          ctx.quadraticCurveTo(-9, -12, flick * 0.6, -21 - flick);
          ctx.quadraticCurveTo(9, -12, 8, 2);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = PALETTE.amberBright;
          ctx.beginPath();
          ctx.moveTo(-4, 2);
          ctx.quadraticCurveTo(-4, -7, flick * 0.3, -13 - flick * 0.6);
          ctx.quadraticCurveTo(4, -7, 4, 2);
          ctx.closePath();
          ctx.fill();
        }
      } else if (s.type === 'wall') {
        ctx.rotate(s.angle + Math.PI * 0.5);
        // Shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
        ctx.fillRect(-28, -5, 56, 16);
        // Main timber barricade
        ctx.fillStyle = '#244b5e';
        ctx.strokeStyle = PALETTE.cyan;
        ctx.lineWidth = 1.8;
        ctx.fillRect(-26, -8, 52, 16);
        ctx.strokeRect(-26, -8, 52, 16);
        // Cross braces
        ctx.fillStyle = '#8b5e3c';
        ctx.fillRect(-22, -5, 44, 10);
        ctx.fillStyle = '#00f0ff';
        ctx.fillRect(-16, -8, 4, 16);
        ctx.fillRect(12, -8, 4, 16);

        if (s.hp < s.maxHp) {
          ctx.rotate(-(s.angle + Math.PI * 0.5));
          ctx.fillStyle = 'rgba(0,0,0,0.65)';
          ctx.fillRect(-18, -24, 36, 5);
          ctx.fillStyle = PALETTE.cyan;
          ctx.fillRect(-18, -24, 36 * (s.hp / s.maxHp), 5);
        }
      }

      ctx.restore();
    }
  }

  _drawPickups(ctx, world, camX, camY) {
    for (const p of world.pickups) {
      if (p.x < camX - 30 || p.x > camX + WIDTH + 30 || p.y < camY - 30 || p.y > camY + HEIGHT + 30) continue;
      const meta = ITEMS[p.itemId];
      const bob = Math.sin(world.elapsed * 4.5 + p.bobPhase) * 2.5;
      ctx.save();
      ctx.translate(p.x, p.y + bob);

      ctx.fillStyle = `${meta.color}33`;
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();

      this._drawItemGlyph(ctx, p.itemId, 0, 0, 14);
      ctx.restore();
    }
  }

  _drawPlacementGhost(ctx, state) {
    if (state.screen !== 'play') return;
    const { player, world } = state;
    const selected = getSelected(player.inventory);
    if (!selected || (selected.id !== 'campfire' && selected.id !== 'wall')) return;

    const dist = selected.id === 'campfire' ? 50 : 48;
    const tx = player.x + Math.cos(player.angle) * dist;
    const ty = player.y + Math.sin(player.angle) * dist;
    const valid = world.isOnLand(tx, ty);

    ctx.save();
    ctx.translate(tx, ty);
    ctx.strokeStyle = valid ? PALETTE.cyan : PALETTE.red;
    ctx.fillStyle = valid ? 'rgba(0, 240, 255, 0.14)' : 'rgba(255, 52, 85, 0.16)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 4]);
    if (selected.id === 'campfire') {
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.rotate(player.angle + Math.PI * 0.5);
      ctx.fillRect(-26, -8, 52, 16);
      ctx.strokeRect(-26, -8, 52, 16);
    }
    ctx.restore();
  }

  _drawPlayer(ctx, state) {
    const { player, world } = state;
    const hasSpear = countItem(player.inventory, 'spear') > 0;
    const hasTorch = countItem(player.inventory, 'torch') > 0;
    const torchR = getPlayerTorchRadius(player, world);

    ctx.save();
    ctx.translate(player.x, player.y);

    // Swing arc slash
    if (player.swingTimer > 0) {
      const progress = 1 - player.swingTimer / 0.18;
      ctx.save();
      ctx.rotate(player.swingAngle);
      ctx.strokeStyle = hasSpear ? PALETTE.cyan : PALETTE.amberBright;
      ctx.lineWidth = hasSpear ? 5 : 3.5;
      ctx.globalAlpha = 1 - progress * 0.7;
      ctx.beginPath();
      ctx.arc(0, 0, hasSpear ? 70 : 48, -0.7, 0.7);
      ctx.stroke();
      ctx.restore();
    }

    // Soft layered ground shadow so the survivor pops against terrain
    const shadowGrad = ctx.createRadialGradient(2, 8, 4, 2, 8, 28);
    shadowGrad.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
    shadowGrad.addColorStop(0.65, 'rgba(0, 0, 0, 0.30)');
    shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = shadowGrad;
    ctx.beginPath();
    ctx.ellipse(2, 8, 28, 19, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(player.angle);

    // Main-hand held spear or wooden survival staff
    if (hasSpear) {
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#040a14';
      ctx.lineWidth = 7.2;
      ctx.beginPath();
      ctx.moveTo(-10, 17);
      ctx.lineTo(35, 11);
      ctx.stroke();

      ctx.strokeStyle = '#a87045';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-10, 17);
      ctx.lineTo(35, 11);
      ctx.stroke();

      ctx.fillStyle = PALETTE.cyan;
      ctx.strokeStyle = '#040a14';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(47, 9.5);
      ctx.lineTo(31, 4.5);
      ctx.lineTo(32.5, 16.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#040a14';
      ctx.lineWidth = 6.4;
      ctx.beginPath();
      ctx.moveTo(-6, 16);
      ctx.lineTo(29, 11);
      ctx.stroke();

      ctx.strokeStyle = '#9a6842';
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(-6, 16);
      ctx.lineTo(29, 11);
      ctx.stroke();
    }

    // Off-hand held torch (lit flame at dusk/night, glowing ember wrap by day)
    if (hasTorch) {
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#040a14';
      ctx.lineWidth = 6.2;
      ctx.beginPath();
      ctx.moveTo(2, -16);
      ctx.lineTo(22, -19);
      ctx.stroke();

      ctx.strokeStyle = '#85522d';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(2, -16);
      ctx.lineTo(22, -19);
      ctx.stroke();

      const flameR = torchR > 0 ? 7.2 : 5.2;
      ctx.fillStyle = torchR > 0 ? PALETTE.amber : '#d97b24';
      ctx.strokeStyle = '#040a14';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(24, -19, flameR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = torchR > 0 ? PALETTE.amberBright : '#ffb84d';
      ctx.beginPath();
      ctx.arc(24, -19, flameR * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cloak / shoulders body (~1.6x larger hooded survivor)
    ctx.beginPath();
    ctx.moveTo(11, -13);
    ctx.quadraticCurveTo(3, -22, -9, -19);
    ctx.lineTo(-22, -12);
    ctx.lineTo(-25, 0);
    ctx.lineTo(-22, 12);
    ctx.lineTo(-9, 19);
    ctx.quadraticCurveTo(3, 22, 11, 13);
    ctx.quadraticCurveTo(15, 0, 11, -13);
    ctx.closePath();

    // Dark outer outline for crisp contrast against terrain and firelight
    ctx.strokeStyle = '#040a14';
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.fillStyle = player.hitFlash > 0 ? PALETTE.red : '#153a4f';
    ctx.fill();
    ctx.strokeStyle = PALETTE.cyan;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Inner cloak drape shadow
    ctx.fillStyle = player.hitFlash > 0 ? '#a11b34' : '#0d2536';
    ctx.beginPath();
    ctx.moveTo(-4, -12);
    ctx.lineTo(-20, -7);
    ctx.lineTo(-22, 0);
    ctx.lineTo(-20, 7);
    ctx.lineTo(-4, 12);
    ctx.closePath();
    ctx.fill();

    // Gloved hands gripping gear
    ctx.fillStyle = '#1b475f';
    ctx.strokeStyle = '#040a14';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(10, 14.5, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (hasTorch) {
      ctx.beginPath();
      ctx.arc(10, -14.5, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Hooded head with pointed hood back and clear forward-facing visor
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.quadraticCurveTo(14, -12.5, 2, -13);
    ctx.quadraticCurveTo(-8, -11, -13, 0);
    ctx.quadraticCurveTo(-8, 11, 2, 13);
    ctx.quadraticCurveTo(14, 12.5, 15, 0);
    ctx.closePath();

    ctx.strokeStyle = '#040a14';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#0b1d2e';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Dark recessed face opening on forward side
    ctx.fillStyle = '#040b14';
    ctx.beginPath();
    ctx.ellipse(8.5, 0, 5.2, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Glowing cyan eyes / directional visor
    ctx.strokeStyle = PALETTE.cyan;
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(6.5, 0, 6.2, -0.78, 0.78);
    ctx.stroke();

    ctx.fillStyle = '#b8fcff';
    ctx.beginPath();
    ctx.arc(10.5, -3.2, 1.6, 0, Math.PI * 2);
    ctx.arc(10.5, 3.2, 1.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _traceWolfPath(ctx) {
    ctx.beginPath();
    ctx.moveTo(29, 0); // snout tip
    ctx.lineTo(26.5, -2.8);
    ctx.lineTo(19, -5.5);
    ctx.lineTo(14, -9.5);
    ctx.lineTo(6, -15.5); // left ear
    ctx.lineTo(10, -8.5);
    ctx.lineTo(17, -16.5); // left forepaw
    ctx.lineTo(12.5, -18.5);
    ctx.lineTo(5, -10.5); // left shoulder
    ctx.lineTo(-1, -7.5); // waist
    ctx.lineTo(-7, -9);
    ctx.lineTo(-14, -18.5); // left hind paw
    ctx.lineTo(-19, -17);
    ctx.lineTo(-13, -8);
    ctx.lineTo(-17, -5);
    ctx.lineTo(-32, -2.5); // bushy tail
    ctx.lineTo(-29, 2.5);
    ctx.lineTo(-17, 5);
    ctx.lineTo(-13, 8);
    ctx.lineTo(-19, 17); // right hind paw
    ctx.lineTo(-14, 18.5);
    ctx.lineTo(-7, 9);
    ctx.lineTo(-1, 7.5);
    ctx.lineTo(5, 10.5); // right shoulder
    ctx.lineTo(12.5, 18.5); // right forepaw
    ctx.lineTo(17, 16.5);
    ctx.lineTo(10, 8.5);
    ctx.lineTo(6, 15.5); // right ear
    ctx.lineTo(14, 9.5);
    ctx.lineTo(19, 5.5);
    ctx.lineTo(26.5, 2.8);
    ctx.closePath();
  }

  _drawWolves(ctx, wolves) {
    for (const w of wolves) {
      ctx.save();
      ctx.translate(w.x, w.y);

      // Soft dark shadow under wolf
      ctx.fillStyle = 'rgba(4, 3, 12, 0.5)';
      ctx.beginPath();
      ctx.ellipse(0, 5, 28, 18, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(w.angle);

      // Subtle red rim outer glow
      this._traceWolfPath(ctx);
      ctx.strokeStyle = w.hitFlash > 0 ? 'rgba(255, 255, 255, 0.5)' : 'rgba(255, 42, 74, 0.28)';
      ctx.lineWidth = 5.5;
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Dark wolf silhouette body with crisp crimson rim
      this._traceWolfPath(ctx);
      ctx.fillStyle = w.hitFlash > 0 ? '#ff8da1' : '#080a14';
      ctx.strokeStyle = w.hitFlash > 0 ? '#ffffff' : 'rgba(255, 62, 92, 0.92)';
      ctx.lineWidth = 1.9;
      ctx.fill();
      ctx.stroke();

      // Two bright red glowing eyes
      ctx.fillStyle = '#ff2a4d';
      ctx.beginPath();
      ctx.arc(17.5, -4.2, 2.6, 0, Math.PI * 2);
      ctx.arc(17.5, 4.2, 2.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffd2db';
      ctx.beginPath();
      ctx.arc(18, -4.2, 1.0, 0, Math.PI * 2);
      ctx.arc(18, 4.2, 1.0, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Health bar if damaged
      if (w.hp < w.maxHp) {
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(w.x - 18, w.y - 28, 36, 4);
        ctx.fillStyle = PALETTE.red;
        ctx.fillRect(w.x - 18, w.y - 28, 36 * Math.max(0, w.hp / w.maxHp), 4);
      }
    }
  }

  _drawParticles(ctx, world) {
    for (const pt of world.particles) {
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  _drawLighting(ctx, state, camX, camY) {
    const { world, player } = state;
    const darkness = getAmbientDarkness(world.timeOfDay);
    const lctx = this.lightCtx;

    // 1. Offscreen darkness mask
    if (darkness > 0.02) {
      lctx.globalCompositeOperation = 'source-over';
      lctx.clearRect(0, 0, WIDTH, HEIGHT);
      lctx.fillStyle = `rgba(4, 10, 22, ${darkness.toFixed(3)})`;
      lctx.fillRect(0, 0, WIDTH, HEIGHT);

      lctx.globalCompositeOperation = 'destination-out';

      // Personal player glow (shortened by fog)
      const fogScale = 1 - 0.34 * world.fogLevel;
      const pSX = player.x - camX;
      const pSY = player.y - camY;
      const personalR = 95 * fogScale;
      const pg = lctx.createRadialGradient(pSX, pSY, 10, pSX, pSY, personalR);
      pg.addColorStop(0, 'rgba(0,0,0,1)');
      pg.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = pg;
      lctx.beginPath();
      lctx.arc(pSX, pSY, personalR, 0, Math.PI * 2);
      lctx.fill();

      // Player torch light
      const torchR = getPlayerTorchRadius(player, world) * fogScale;
      if (torchR > 0) {
        const tg = lctx.createRadialGradient(pSX, pSY, 16, pSX, pSY, torchR);
        tg.addColorStop(0, 'rgba(0,0,0,1)');
        tg.addColorStop(0.55, 'rgba(0,0,0,0.82)');
        tg.addColorStop(1, 'rgba(0,0,0,0)');
        lctx.fillStyle = tg;
        lctx.beginPath();
        lctx.arc(pSX, pSY, torchR, 0, Math.PI * 2);
        lctx.fill();
      }

      // Campfires
      for (const s of world.structures) {
        if (s.type !== 'campfire' || s.fuel <= 0) continue;
        const r = world.getCampfireLightRadius(s) * fogScale;
        const sx = s.x - camX;
        const sy = s.y - camY;
        const fg = lctx.createRadialGradient(sx, sy, 22, sx, sy, r);
        fg.addColorStop(0, 'rgba(0,0,0,1)');
        fg.addColorStop(0.55, 'rgba(0,0,0,0.88)');
        fg.addColorStop(1, 'rgba(0,0,0,0)');
        lctx.fillStyle = fg;
        lctx.beginPath();
        lctx.arc(sx, sy, r, 0, Math.PI * 2);
        lctx.fill();
      }

      ctx.drawImage(this.lightCanvas, 0, 0);
    }

    // 2. Warm additive amber firelight glow
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of world.structures) {
      if (s.type !== 'campfire' || s.fuel <= 0) continue;
      const r = world.getCampfireLightRadius(s);
      const sx = s.x - camX;
      const sy = s.y - camY;
      const g = ctx.createRadialGradient(sx, sy, 6, sx, sy, r * 0.95);
      g.addColorStop(0, 'rgba(255, 168, 56, 0.30)');
      g.addColorStop(0.45, 'rgba(255, 118, 28, 0.14)');
      g.addColorStop(1, 'rgba(255, 90, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, r * 0.95, 0, Math.PI * 2);
      ctx.fill();
    }

    const torchR = getPlayerTorchRadius(player, world);
    if (torchR > 0) {
      const sx = player.x - camX;
      const sy = player.y - camY;
      const g = ctx.createRadialGradient(sx, sy, 4, sx, sy, torchR * 0.85);
      g.addColorStop(0, 'rgba(255, 185, 70, 0.22)');
      g.addColorStop(1, 'rgba(255, 120, 20, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, torchR * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 3. Sunrise / Dusk horizon wash
    const phase = getDayPhase(world.timeOfDay);
    if (phase === 'DAWN') {
      const sunG = ctx.createRadialGradient(WIDTH * 0.82, 92, 12, WIDTH * 0.82, 92, 420);
      sunG.addColorStop(0, 'rgba(255, 210, 120, 0.36)');
      sunG.addColorStop(0.35, 'rgba(255, 145, 76, 0.18)');
      sunG.addColorStop(1, 'rgba(255, 110, 140, 0)');
      ctx.fillStyle = sunG;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      const grad = ctx.createLinearGradient(0, 0, 0, HEIGHT * 0.65);
      grad.addColorStop(0, 'rgba(255, 174, 92, 0.26)');
      grad.addColorStop(0.5, 'rgba(255, 110, 140, 0.08)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    } else if (phase === 'DUSK') {
      const grad = ctx.createLinearGradient(0, 0, 0, HEIGHT * 0.6);
      grad.addColorStop(0, 'rgba(255, 108, 72, 0.14)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }
  }

  _drawWeather(ctx, world, camX, camY) {
    // Fog banks and reduced visibility vignette
    if (world.fogLevel > 0.02) {
      ctx.save();
      for (const f of world.fogBanks) {
        const sx = f.x - camX;
        const sy = f.y - camY;
        if (sx < -f.rx || sx > WIDTH + f.rx || sy < -f.ry || sy > HEIGHT + f.ry) continue;
        ctx.fillStyle = `rgba(120, 195, 215, ${(f.alpha * world.fogLevel).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(sx, sy, f.rx, f.ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      const edgeAlpha = (0.38 * world.fogLevel).toFixed(3);
      const vg = ctx.createRadialGradient(WIDTH * 0.5, HEIGHT * 0.5, 190, WIDTH * 0.5, HEIGHT * 0.5, 680);
      vg.addColorStop(0, 'rgba(12, 32, 46, 0)');
      vg.addColorStop(1, `rgba(14, 38, 52, ${edgeAlpha})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      ctx.restore();
    }

    // Rain streaks
    if (world.rainLevel > 0.03) {
      ctx.save();
      ctx.strokeStyle = `rgba(130, 235, 255, ${(0.32 * world.rainLevel).toFixed(3)})`;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      for (const d of world.raindrops) {
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - d.len * 0.24, d.y + d.len);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawWolfEyeTelegraphs(ctx, state, camX, camY) {
    const { world, player, wolves } = state;
    const phase = getDayPhase(world.timeOfDay);
    if (phase === 'DAY' && !wolves.some((w) => w.isScout)) return;

    for (const w of wolves) {
      const distP = Math.hypot(w.x - player.x, w.y - player.y);
      if (distP > WOLF_CFG.telegraphRange) continue;

      const sx = w.x - camX;
      const sy = w.y - camY;
      if (sx < -40 || sx > WIDTH + 40 || sy < -40 || sy > HEIGHT + 40) continue;

      const pulse = 0.8 + 0.2 * Math.sin(world.elapsed * 6.5 + w.eyePhase);
      const cos = Math.cos(w.angle);
      const sin = Math.sin(w.angle);
      // Eye positions matching wolf head silhouette
      const fwd = 17.5;
      const side = 4.2;
      const ex1 = sx + cos * fwd - sin * side;
      const ey1 = sy + sin * fwd + cos * side;
      const ex2 = sx + cos * fwd + sin * side;
      const ey2 = sy + sin * fwd - cos * side;

      ctx.save();
      // Subtle post-lighting red rim & dark silhouette echo so wolves read cleanly at light edge
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(w.angle);
      this._traceWolfPath(ctx);
      ctx.fillStyle = 'rgba(6, 7, 16, 0.35)';
      ctx.fill();
      ctx.strokeStyle = `rgba(255, 58, 88, ${(0.46 * pulse).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();

      // Individual subtle eye halos + sharp bright red glowing eyes
      for (const [ex, ey] of [
        [ex1, ey1],
        [ex2, ey2],
      ]) {
        const rg = ctx.createRadialGradient(ex, ey, 0.5, ex, ey, 7.5);
        rg.addColorStop(0, `rgba(255, 42, 74, ${(0.55 * pulse).toFixed(3)})`);
        rg.addColorStop(1, 'rgba(255, 42, 74, 0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(ex, ey, 7.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = '#ff2a4d';
      ctx.beginPath();
      ctx.arc(ex1, ey1, 2.6, 0, Math.PI * 2);
      ctx.arc(ex2, ey2, 2.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffd6de';
      ctx.beginPath();
      ctx.arc(ex1, ey1, 1.0, 0, Math.PI * 2);
      ctx.arc(ex2, ey2, 1.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawFloatingTexts(ctx, world) {
    ctx.font = `700 15px ${FONT_HUD}`;
    ctx.textAlign = 'center';
    for (const ft of world.floatingTexts) {
      const alpha = Math.min(1, ft.life / 0.35);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#040914';
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;
  }

  _drawItemGlyph(ctx, itemId, cx, cy, size) {
    ctx.save();
    ctx.translate(cx, cy);
    const s = size * 0.5;
    if (itemId === 'wood') {
      ctx.fillStyle = '#a86e3f';
      ctx.strokeStyle = '#e5a976';
      ctx.lineWidth = 1.5;
      ctx.fillRect(-s, -s * 0.45, s * 2, s * 0.9);
      ctx.strokeRect(-s, -s * 0.45, s * 2, s * 0.9);
    } else if (itemId === 'stone') {
      ctx.fillStyle = '#6f879d';
      ctx.strokeStyle = '#b4d0e6';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-s * 0.85, s * 0.35);
      ctx.lineTo(-s * 0.45, -s * 0.75);
      ctx.lineTo(s * 0.65, -s * 0.6);
      ctx.lineTo(s * 0.85, s * 0.45);
      ctx.lineTo(-s * 0.15, s * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (itemId === 'fiber') {
      ctx.strokeStyle = PALETTE.fiber;
      ctx.lineWidth = 2.2;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 4, s * 0.85);
        ctx.quadraticCurveTo(i * 6, 0, i * 3, -s * 0.85);
        ctx.stroke();
      }
    } else if (itemId === 'berries') {
      ctx.fillStyle = PALETTE.green;
      ctx.strokeStyle = '#9effcb';
      ctx.lineWidth = 1.2;
      const pts = [
        [-4, -2],
        [4, -3],
        [0, 4],
      ];
      for (const [bx, by] of pts) {
        ctx.beginPath();
        ctx.arc(bx, by, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (itemId === 'campfire') {
      ctx.strokeStyle = '#915733';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-s * 0.8, s * 0.6);
      ctx.lineTo(s * 0.8, s * 0.2);
      ctx.moveTo(-s * 0.8, s * 0.2);
      ctx.lineTo(s * 0.8, s * 0.6);
      ctx.stroke();
      ctx.fillStyle = PALETTE.amber;
      ctx.beginPath();
      ctx.moveTo(-s * 0.55, s * 0.25);
      ctx.lineTo(0, -s * 0.9);
      ctx.lineTo(s * 0.55, s * 0.25);
      ctx.closePath();
      ctx.fill();
    } else if (itemId === 'torch') {
      ctx.strokeStyle = '#915733';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-s * 0.4, s * 0.85);
      ctx.lineTo(s * 0.25, -s * 0.2);
      ctx.stroke();
      ctx.fillStyle = PALETTE.amberBright;
      ctx.beginPath();
      ctx.arc(s * 0.35, -s * 0.45, s * 0.48, 0, Math.PI * 2);
      ctx.fill();
    } else if (itemId === 'spear') {
      ctx.strokeStyle = '#a86e3f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-s * 0.8, s * 0.8);
      ctx.lineTo(s * 0.45, -s * 0.45);
      ctx.stroke();
      ctx.fillStyle = PALETTE.cyan;
      ctx.beginPath();
      ctx.moveTo(s * 0.9, -s * 0.9);
      ctx.lineTo(s * 0.2, -s * 0.65);
      ctx.lineTo(s * 0.65, -s * 0.2);
      ctx.closePath();
      ctx.fill();
    } else if (itemId === 'wall') {
      ctx.fillStyle = '#255269';
      ctx.strokeStyle = PALETTE.cyan;
      ctx.lineWidth = 1.6;
      ctx.fillRect(-s * 0.85, -s * 0.55, s * 1.7, s * 1.1);
      ctx.strokeRect(-s * 0.85, -s * 0.55, s * 1.7, s * 1.1);
    }
    ctx.restore();
  }

  _drawBar(ctx, x, y, w, h, ratio, color, label, valueText, warn = false) {
    ctx.fillStyle = 'rgba(10, 22, 38, 0.9)';
    ctx.strokeStyle = warn ? PALETTE.red : 'rgba(0, 240, 255, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);

    const fillW = Math.max(0, Math.min(1, ratio)) * (w - 4);
    ctx.fillStyle = color;
    ctx.fillRect(x + 2, y + 2, fillW, h - 4);

    ctx.font = `700 12px ${FONT_HUD}`;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#040a14';

    ctx.textAlign = 'left';
    ctx.strokeText(label, x + 7, y + h - 6);
    ctx.fillStyle = PALETTE.textLight;
    ctx.fillText(label, x + 7, y + h - 6);

    ctx.textAlign = 'right';
    ctx.strokeText(valueText, x + w - 7, y + h - 6);
    ctx.fillStyle = PALETTE.textLight;
    ctx.fillText(valueText, x + w - 7, y + h - 6);
  }

  _drawHUD(ctx, state) {
    const { world, player, wolves, audio } = state;
    const layout = getHudLayout();
    const phase = getDayPhase(world.timeOfDay);

    // 1. Top HUD Bar
    ctx.fillStyle = PALETTE.panelBg;
    ctx.strokeStyle = PALETTE.panelBorder;
    ctx.lineWidth = 1.5;
    ctx.fillRect(14, 10, WIDTH - 28, 56);
    ctx.strokeRect(14, 10, WIDTH - 28, 56);

    const hpColor = player.health <= 30 ? PALETTE.red : PALETTE.green;
    this._drawBar(
      ctx,
      28,
      20,
      195,
      22,
      player.health / player.maxHealth,
      hpColor,
      'HEALTH',
      `${Math.ceil(player.health)}/${player.maxHealth}`,
      player.health <= 30,
    );

    const hungerWarn = player.hunger <= 30;
    const hungerColor = hungerWarn ? PALETTE.red : player.hunger > 50 ? '#32d996' : PALETTE.amber;
    this._drawBar(
      ctx,
      235,
      20,
      195,
      22,
      player.hunger / player.maxHunger,
      hungerColor,
      'HUNGER',
      `${Math.ceil(player.hunger)}/${player.maxHunger}`,
      hungerWarn,
    );

    // Status micro-line under bars (Regen / Darkness Safety warning)
    ctx.font = `600 11px ${FONT_HUD}`;
    ctx.textAlign = 'left';
    if (phase === 'NIGHT' && !isPlayerInLight(player, world)) {
      ctx.fillStyle = PALETTE.red;
      ctx.fillText(`DARKNESS DRAINING SAFETY: ${Math.ceil(player.safety)}%`, 28, 58);
    } else if (player.hunger > 50 && player.health < player.maxHealth) {
      ctx.fillStyle = PALETTE.green;
      ctx.fillText('WELL FED — REGENERATING HEALTH', 28, 58);
    } else {
      ctx.fillStyle = PALETTE.textMuted;
      ctx.fillText(`SAFETY: ${Math.ceil(player.safety)}%  |  WOOD ${countItem(player.inventory, 'wood')}  STONE ${countItem(player.inventory, 'stone')}`, 28, 58);
    }

    // Center Day & Clock Pill
    const cx = WIDTH * 0.5;
    ctx.fillStyle = 'rgba(0, 240, 255, 0.1)';
    ctx.strokeStyle = PALETTE.cyan;
    ctx.lineWidth = 1.4;
    ctx.fillRect(cx - 125, 16, 250, 44);
    ctx.strokeRect(cx - 125, 16, 250, 44);

    // Sun or Moon icon
    const isNightish = phase === 'NIGHT' || phase === 'DUSK';
    ctx.save();
    ctx.translate(cx - 95, 38);
    if (isNightish) {
      ctx.fillStyle = PALETTE.cyan;
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#081526';
      ctx.beginPath();
      ctx.arc(4, -3, 8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = PALETTE.amberBright;
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = PALETTE.amber;
      ctx.lineWidth = 1.8;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 10, Math.sin(a) * 10);
        ctx.lineTo(Math.cos(a) * 13, Math.sin(a) * 13);
        ctx.stroke();
      }
    }
    ctx.restore();

    ctx.font = `400 20px ${FONT_TITLE}`;
    ctx.fillStyle = PALETTE.textLight;
    ctx.textAlign = 'center';
    ctx.fillText(`DAY ${world.day}`, cx - 10, 40);

    ctx.font = `700 12px ${FONT_HUD}`;
    ctx.fillStyle = phase === 'NIGHT' ? PALETTE.red : phase === 'DAWN' ? PALETTE.amberBright : PALETTE.cyan;
    ctx.fillText(`${phase}  ${getClockString(world.timeOfDay)}`, cx - 10, 55);

    // Clock cycle ring on right of clock pill
    ctx.save();
    ctx.translate(cx + 96, 38);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = isNightish ? PALETTE.red : PALETTE.amberBright;
    ctx.beginPath();
    ctx.arc(0, 0, 13, -Math.PI * 0.5, -Math.PI * 0.5 + world.timeOfDay * Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Right side: Weather + Wolves + Mute
    ctx.font = `700 13px ${FONT_HUD}`;
    ctx.textAlign = 'center';

    // Weather badge
    ctx.fillStyle = 'rgba(0, 240, 255, 0.08)';
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.35)';
    ctx.fillRect(WIDTH - 344, 18, 128, 36);
    ctx.strokeRect(WIDTH - 344, 18, 128, 36);
    ctx.fillStyle = world.rainLevel > 0.2 || world.fogLevel > 0.2 ? PALETTE.cyan : PALETTE.textLight;
    ctx.fillText(world.weatherLabel, WIDTH - 280, 41);

    // Wolf Threat badge
    const wolfCount = wolves.length;
    ctx.fillStyle = wolfCount > 0 && phase === 'NIGHT' ? 'rgba(255, 52, 85, 0.2)' : 'rgba(255, 52, 85, 0.08)';
    ctx.strokeStyle = wolfCount > 0 ? PALETTE.red : 'rgba(136, 178, 200, 0.35)';
    ctx.fillRect(WIDTH - 204, 18, 128, 36);
    ctx.strokeRect(WIDTH - 204, 18, 128, 36);
    ctx.fillStyle = wolfCount > 0 ? PALETTE.red : PALETTE.textMuted;
    ctx.fillText(wolfCount > 0 ? `WOLVES: ${wolfCount}` : 'WOLVES: 0', WIDTH - 140, 41);

    // Mute button
    const mBtn = layout.muteBtn;
    ctx.fillStyle = audio && audio.muted ? 'rgba(255, 52, 85, 0.2)' : 'rgba(0, 240, 255, 0.1)';
    ctx.strokeStyle = audio && audio.muted ? PALETTE.red : PALETTE.cyan;
    ctx.fillRect(mBtn.x, mBtn.y, mBtn.w, mBtn.h);
    ctx.strokeRect(mBtn.x, mBtn.y, mBtn.w, mBtn.h);
    ctx.fillStyle = PALETTE.textLight;
    ctx.font = `700 12px ${FONT_HUD}`;
    ctx.fillText(audio && audio.muted ? 'MUTE' : 'SFX', mBtn.x + mBtn.w * 0.5, mBtn.y + 22);

    // 2. Objective Line under Top Bar
    const objective = this._getObjectiveText(state);
    ctx.fillStyle = 'rgba(7, 15, 29, 0.84)';
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.fillRect(cx - 260, 72, 520, 26);
    ctx.strokeRect(cx - 260, 72, 520, 26);
    ctx.font = `700 13px ${FONT_HUD}`;
    ctx.fillStyle = phase === 'NIGHT' ? PALETTE.amberBright : PALETTE.cyan;
    ctx.textAlign = 'center';
    ctx.fillText(`OBJECTIVE: ${objective}`, cx, 89);

    // 3. Left Crafting Panel
    if (state.craftingOpen) {
      const cp = layout.craftPanel;
      ctx.fillStyle = PALETTE.panelBg;
      ctx.strokeStyle = PALETTE.panelBorder;
      ctx.lineWidth = 1.5;
      ctx.fillRect(cp.x, cp.y, cp.w, cp.h);
      ctx.strokeRect(cp.x, cp.y, cp.w, cp.h);

      ctx.font = `700 14px ${FONT_HUD}`;
      ctx.fillStyle = PALETTE.cyan;
      ctx.textAlign = 'left';
      ctx.fillText('CRAFTING', cp.x + 12, cp.y + 25);
      ctx.textAlign = 'right';
      ctx.fillStyle = PALETTE.textMuted;
      ctx.font = `600 11px ${FONT_HUD}`;
      ctx.fillText('[Q / TAB]', cp.x + cp.w - 12, cp.y + 24);

      for (const rect of layout.recipeRects) {
        const recipe = RECIPES[rect.index];
        const ready = canCraft(player.inventory, recipe);

        ctx.fillStyle = ready ? 'rgba(0, 240, 255, 0.13)' : 'rgba(12, 24, 42, 0.72)';
        ctx.strokeStyle = ready ? PALETTE.cyan : 'rgba(136, 178, 200, 0.25)';
        ctx.lineWidth = ready ? 1.6 : 1;
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
        ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);

        // Key badge
        ctx.fillStyle = ready ? PALETTE.cyan : '#274057';
        ctx.fillRect(rect.x + 6, rect.y + 8, 22, 22);
        ctx.font = `700 13px ${FONT_HUD}`;
        ctx.fillStyle = ready ? '#04101d' : PALETTE.textMuted;
        ctx.textAlign = 'center';
        ctx.fillText(recipe.key, rect.x + 17, rect.y + 24);

        // Recipe title
        ctx.textAlign = 'left';
        ctx.fillStyle = ready ? PALETTE.textLight : PALETTE.textMuted;
        ctx.font = `700 13px ${FONT_HUD}`;
        ctx.fillText(recipe.name, rect.x + 36, rect.y + 22);

        // Costs line
        let costX = rect.x + 36;
        ctx.font = `600 11px ${FONT_HUD}`;
        for (const [id, req] of Object.entries(recipe.costs)) {
          const have = countItem(player.inventory, id);
          ctx.fillStyle = have >= req ? PALETTE.green : PALETTE.red;
          const txt = `${req} ${ITEMS[id].short}`;
          ctx.fillText(txt, costX, rect.y + 42);
          costX += ctx.measureText(txt).width + 12;
        }
      }
    } else {
      const btn = layout.craftToggleBtn;
      ctx.fillStyle = PALETTE.panelBg;
      ctx.strokeStyle = PALETTE.panelBorder;
      ctx.fillRect(btn.x, btn.y, btn.w, btn.h);
      ctx.strokeRect(btn.x, btn.y, btn.w, btn.h);
      ctx.font = `700 12px ${FONT_HUD}`;
      ctx.fillStyle = PALETTE.cyan;
      ctx.textAlign = 'center';
      ctx.fillText('[Q] CRAFTING', btn.x + btn.w * 0.5, btn.y + 21);
    }

    // 4. Bottom 8-slot Inventory Bar
    const ib = layout.invBox;
    ctx.fillStyle = PALETTE.panelBg;
    ctx.strokeStyle = PALETTE.panelBorder;
    ctx.lineWidth = 1.5;
    ctx.fillRect(ib.x, ib.y, ib.w, ib.h);
    ctx.strokeRect(ib.x, ib.y, ib.w, ib.h);

    for (const sRect of layout.slots) {
      const slot = player.inventory.slots[sRect.index];
      const isSelected = player.inventory.selected === sRect.index;

      ctx.fillStyle = isSelected ? 'rgba(0, 240, 255, 0.16)' : 'rgba(8, 18, 34, 0.9)';
      ctx.strokeStyle = isSelected ? PALETTE.cyan : 'rgba(136, 178, 200, 0.3)';
      ctx.lineWidth = isSelected ? 2.2 : 1;
      ctx.fillRect(sRect.x, sRect.y, sRect.w, sRect.h);
      ctx.strokeRect(sRect.x, sRect.y, sRect.w, sRect.h);

      // Slot index tag
      ctx.font = `600 10px ${FONT_HUD}`;
      ctx.fillStyle = isSelected ? PALETTE.cyan : PALETTE.textMuted;
      ctx.textAlign = 'left';
      ctx.fillText(String(sRect.index + 1), sRect.x + 5, sRect.y + 12);

      if (slot) {
        this._drawItemGlyph(ctx, slot.id, sRect.x + sRect.w * 0.5, sRect.y + sRect.h * 0.44, 24);
        ctx.font = `400 13px ${FONT_TITLE}`;
        ctx.fillStyle = PALETTE.textLight;
        ctx.textAlign = 'right';
        ctx.fillText(String(slot.count), sRect.x + sRect.w - 5, sRect.y + sRect.h - 14);

        ctx.font = `700 9px ${FONT_HUD}`;
        ctx.fillStyle = ITEMS[slot.id].color;
        ctx.textAlign = 'center';
        ctx.fillText(ITEMS[slot.id].short, sRect.x + sRect.w * 0.5, sRect.y + sRect.h - 4);
      }
    }

    // Bottom control legend (with generous margin above viewport edge)
    const legendText =
      'WASD MOVE  |  SPACE / CLICK GATHER & ATTACK  |  E PICK UP  |  F EAT BERRY  |  1-4 CRAFT  |  Q CRAFT PANEL  |  P PAUSE  |  M MUTE';
    ctx.font = `600 11px ${FONT_HUD}`;
    const legendW = ctx.measureText(legendText).width + 24;
    const legendY = HEIGHT - 16;
    ctx.fillStyle = 'rgba(5, 11, 22, 0.74)';
    ctx.fillRect(WIDTH * 0.5 - legendW * 0.5, legendY - 13, legendW, 19);
    ctx.fillStyle = PALETTE.textLight;
    ctx.textAlign = 'center';
    ctx.fillText(legendText, WIDTH * 0.5, legendY);
  }

  _getObjectiveText(state) {
    const { world, player, wolves } = state;
    const phase = getDayPhase(world.timeOfDay);
    if (state.screen === 'victory') return 'DAWN SURVIVED — CONTINUE ENDLESS SURVIVAL';
    if (phase === 'NIGHT') {
      const hasFire = world.structures.some((s) => s.type === 'campfire' && s.fuel > 0);
      if (!hasFire && countItem(player.inventory, 'torch') <= 0) {
        return 'CRAFT & LIGHT A CAMPFIRE [1] OR TORCH [2] NOW';
      }
      return wolves.length > 0
        ? 'HOLD FIRELIGHT & REPEL SHADOW WOLVES UNTIL DAWN'
        : 'STAY NEAR FIRELIGHT UNTIL DAWN';
    }
    const hasFire = world.structures.some((s) => s.type === 'campfire' && s.fuel > 0);
    const hasWall = world.structures.some((s) => s.type === 'wall');
    if (!hasFire) return 'GATHER WOOD & STONE BEFORE NIGHTFALL';
    if (!hasWall) return 'CRAFT A SHELTER WALL [4] & WOODEN SPEAR [3]';
    return 'PREPARE CAMP & STOCK BERRIES BEFORE DUSK';
  }

  _drawOverlays(ctx, state) {
    const layout = getHudLayout();
    const { screen, player, world } = state;

    if (screen === 'title') {
      const boxW = 460;
      const boxH = 152;
      const bx = WIDTH * 0.5 - boxW * 0.5;
      const by = 102;

      ctx.fillStyle = 'rgba(5, 11, 22, 0.84)';
      ctx.strokeStyle = PALETTE.cyan;
      ctx.lineWidth = 2;
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeRect(bx, by, boxW, boxH);

      ctx.textAlign = 'center';
      ctx.font = `400 36px ${FONT_TITLE}`;
      ctx.fillStyle = PALETTE.cyan;
      ctx.fillText('NEON WILDS', WIDTH * 0.5, by + 44);

      ctx.font = `700 14px ${FONT_HUD}`;
      ctx.fillStyle = PALETTE.amberBright;
      ctx.fillText('SURVIVE THE GLOWING DARK', WIDTH * 0.5, by + 69);

      ctx.font = `600 12px ${FONT_HUD}`;
      ctx.fillStyle = PALETTE.textLight;
      ctx.fillText('GATHER BY DAY  •  BUILD FIRE & SHELTER  •  HOLD SHADOW WOLVES', WIDTH * 0.5, by + 94);

      const sb = layout.startBtn;
      ctx.fillStyle = 'rgba(0, 240, 255, 0.2)';
      ctx.strokeStyle = PALETTE.cyan;
      ctx.lineWidth = 2;
      ctx.fillRect(sb.x, sb.y, sb.w, sb.h);
      ctx.strokeRect(sb.x, sb.y, sb.w, sb.h);

      ctx.font = `700 14px ${FONT_HUD}`;
      ctx.fillStyle = PALETTE.textLight;
      ctx.fillText('PRESS SPACE TO START', WIDTH * 0.5, sb.y + 22);
      return;
    }

    if (screen === 'paused') {
      ctx.fillStyle = 'rgba(4, 10, 20, 0.68)';
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      const bx = WIDTH * 0.5 - 190;
      const by = 240;
      ctx.fillStyle = PALETTE.panelBg;
      ctx.strokeStyle = PALETTE.cyan;
      ctx.lineWidth = 2;
      ctx.fillRect(bx, by, 380, 230);
      ctx.strokeRect(bx, by, 380, 230);

      ctx.textAlign = 'center';
      ctx.font = `400 34px ${FONT_TITLE}`;
      ctx.fillStyle = PALETTE.cyan;
      ctx.fillText('PAUSED', WIDTH * 0.5, by + 62);

      for (const [btn, label] of [
        [layout.resumeBtn, 'RESUME [P / ESC]'],
        [layout.restartBtn, 'NEW ISLAND'],
      ]) {
        ctx.fillStyle = 'rgba(0, 240, 255, 0.16)';
        ctx.strokeStyle = PALETTE.cyan;
        ctx.fillRect(btn.x, btn.y, btn.w, btn.h);
        ctx.strokeRect(btn.x, btn.y, btn.w, btn.h);
        ctx.font = `700 15px ${FONT_HUD}`;
        ctx.fillStyle = PALETTE.textLight;
        ctx.fillText(label, WIDTH * 0.5, btn.y + 28);
      }
      return;
    }

    if (screen === 'gameover') {
      ctx.fillStyle = 'rgba(18, 4, 10, 0.72)';
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      const bx = WIDTH * 0.5 - 230;
      const by = 215;
      ctx.fillStyle = PALETTE.panelBg;
      ctx.strokeStyle = PALETTE.red;
      ctx.lineWidth = 2;
      ctx.fillRect(bx, by, 460, 255);
      ctx.strokeRect(bx, by, 460, 255);

      ctx.textAlign = 'center';
      ctx.font = `400 34px ${FONT_TITLE}`;
      ctx.fillStyle = PALETTE.red;
      ctx.fillText('FALLEN IN THE DARK', WIDTH * 0.5, by + 58);

      ctx.font = `700 15px ${FONT_HUD}`;
      ctx.fillStyle = PALETTE.textLight;
      ctx.fillText(
        `DAYS: ${world.day}   •   WOLVES SLAIN: ${player.wolvesSlain}   •   GATHERED: ${player.gatheredTotal}`,
        WIDTH * 0.5,
        by + 106,
      );

      const btn = layout.restartBtn;
      ctx.fillStyle = 'rgba(255, 52, 85, 0.22)';
      ctx.strokeStyle = PALETTE.red;
      ctx.fillRect(btn.x, btn.y, btn.w, btn.h);
      ctx.strokeRect(btn.x, btn.y, btn.w, btn.h);
      ctx.font = `700 16px ${FONT_HUD}`;
      ctx.fillStyle = PALETTE.textLight;
      ctx.fillText('PRESS SPACE TO RETRY', WIDTH * 0.5, btn.y + 28);
      return;
    }

    if (screen === 'victory') {
      const boxW = 580;
      const boxH = 194;
      const bx = WIDTH * 0.5 - boxW * 0.5;
      const by = 104;

      ctx.fillStyle = 'rgba(7, 15, 29, 0.86)';
      ctx.strokeStyle = PALETTE.amberBright;
      ctx.lineWidth = 2;
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeRect(bx, by, boxW, boxH);

      ctx.textAlign = 'center';
      ctx.font = `400 34px ${FONT_TITLE}`;
      ctx.fillStyle = PALETTE.amberBright;
      ctx.fillText('DAWN VICTORY', WIDTH * 0.5, by + 48);

      ctx.font = `700 15px ${FONT_HUD}`;
      ctx.fillStyle = PALETTE.cyan;
      ctx.fillText('NIGHT 1 SURVIVED — ENDLESS SURVIVAL UNLOCKED', WIDTH * 0.5, by + 78);

      ctx.font = `600 14px ${FONT_HUD}`;
      ctx.fillStyle = PALETTE.textLight;
      ctx.fillText(
        `GATHERED: ${player.gatheredTotal}   •   BUILT: ${player.builtCount}   •   WOLVES SLAIN: ${player.wolvesSlain}`,
        WIDTH * 0.5,
        by + 110,
      );

      for (const [btn, label, col] of [
        [layout.victoryContinueBtn, 'CONTINUE ENDLESS [SPACE]', PALETTE.green],
        [layout.victoryRestartBtn, 'NEW ISLAND', PALETTE.cyan],
      ]) {
        ctx.fillStyle = `${col}26`;
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.8;
        ctx.fillRect(btn.x, btn.y, btn.w, btn.h);
        ctx.strokeRect(btn.x, btn.y, btn.w, btn.h);
        ctx.font = `700 14px ${FONT_HUD}`;
        ctx.fillStyle = PALETTE.textLight;
        ctx.fillText(label, btn.x + btn.w * 0.5, btn.y + 25);
      }
    }
  }
}
