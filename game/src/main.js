/**
 * NEON WILDS — Bootstrapping, fixed-timestep simulation loop, UI dispatch, and shot runner.
 */

import { AudioEngine } from './audio.js';
import { FIXED_DT, HEIGHT, INVENTORY_SIZE, PALETTE, WIDTH } from './config.js';
import { craftRecipe } from './crafting.js';
import { createWolf, updateWolves } from './creatures.js';
import { InputManager } from './input.js';
import { createInventory, selectSlot } from './inventory.js';
import { collectPickups, createPlayer, eatBerries, performAction, updatePlayer } from './player.js';
import { Renderer, getHudLayout } from './render.js';
import { getShotParams, stageShot } from './shots.js';
import { World } from './world.js';

function pointInRect(px, py, r) {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

/**
 * Create a complete deterministic game state for `seed`.
 */
export function createGameState(seed = 1) {
  const world = new World(seed);
  const player = createPlayer(world.centerX, world.centerY);
  player.inventory = createInventory();

  // Spawn one forest-edge scout wolf at the far dark woods edge to telegraph island danger
  const wolves = [
    createWolf(world.nextId++, world.centerX + 365, world.centerY - 140, 1, true),
  ];

  return {
    seed,
    screen: 'title', // 'title' | 'play' | 'paused' | 'gameover' | 'victory'
    craftingOpen: true,
    world,
    player,
    wolves,
    wolfSpawnTimer: 1.5,
    audio: null,
  };
}

/**
 * Advance simulation by one fixed step `dt`.
 */
export function stepSimulation(state, moveX, moveY, aimAngle, dt, audio) {
  state.world.update(dt);
  updatePlayer(state, moveX, moveY, aimAngle, dt, audio);
  updateWolves(state, dt, audio);

  if (state.player.health <= 0) {
    state.player.health = 0;
    state.screen = 'gameover';
  } else if (state.world.dawnReachedEvent && !state.world.dawnVictoryShown) {
    state.world.dawnReachedEvent = false;
    state.world.dawnVictoryShown = true;
    state.screen = 'victory';
  }
}

function handlePlayInput(state, input, audio) {
  const layout = getHudLayout();

  // Handle mouse clicks on HUD first, then world action
  for (const click of input.clicks) {
    if (pointInRect(click.x, click.y, layout.muteBtn)) {
      audio.toggleMute();
      continue;
    }

    if (!state.craftingOpen && pointInRect(click.x, click.y, layout.craftToggleBtn)) {
      state.craftingOpen = true;
      continue;
    }

    let handledUi = false;
    if (state.craftingOpen) {
      for (const rr of layout.recipeRects) {
        if (pointInRect(click.x, click.y, rr)) {
          craftRecipe(state, rr.index, audio);
          handledUi = true;
          break;
        }
      }
    }
    if (handledUi) continue;

    for (const sr of layout.slots) {
      if (pointInRect(click.x, click.y, sr)) {
        selectSlot(state.player.inventory, sr.index);
        const slot = state.player.inventory.slots[sr.index];
        if (slot && slot.id === 'berries') {
          eatBerries(state, audio);
        }
        handledUi = true;
        break;
      }
    }
    if (handledUi) continue;

    // World click: aim at pointer and perform gather/attack/place
    const camX = Math.max(0, Math.min(2400 - WIDTH, state.player.x - WIDTH * 0.5));
    const camY = Math.max(0, Math.min(1800 - HEIGHT, state.player.y - HEIGHT * 0.5));
    const worldX = click.x + camX;
    const worldY = click.y + camY;
    state.player.angle = Math.atan2(worldY - state.player.y, worldX - state.player.x);
    performAction(state, audio);
  }

  // Crafting panel toggle
  if (input.consumePress('KeyQ') || input.consumePress('Tab')) {
    state.craftingOpen = !state.craftingOpen;
  }

  // Craft hotkeys 1-4
  if (input.consumePress('Digit1')) craftRecipe(state, 0, audio);
  if (input.consumePress('Digit2')) craftRecipe(state, 1, audio);
  if (input.consumePress('Digit3')) craftRecipe(state, 2, audio);
  if (input.consumePress('Digit4')) craftRecipe(state, 3, audio);

  // Slot cycle with wheel or [ / ]
  if (input.wheelDelta !== 0) {
    const next = (state.player.inventory.selected + Math.sign(input.wheelDelta) + INVENTORY_SIZE) % INVENTORY_SIZE;
    selectSlot(state.player.inventory, next);
  }
  if (input.consumePress('BracketLeft')) {
    selectSlot(state.player.inventory, (state.player.inventory.selected + INVENTORY_SIZE - 1) % INVENTORY_SIZE);
  }
  if (input.consumePress('BracketRight')) {
    selectSlot(state.player.inventory, (state.player.inventory.selected + 1) % INVENTORY_SIZE);
  }

  // Pickup with E (falls back to eat berry if nothing nearby and berry available)
  if (input.consumePress('KeyE')) {
    const picked = collectPickups(state, 115, audio);
    if (!picked) {
      const sel = state.player.inventory.slots[state.player.inventory.selected];
      if (sel && sel.id === 'berries') {
        eatBerries(state, audio);
      } else {
        state.world.addFloatingText(state.player.x, state.player.y - 28, 'NOTHING NEAR', PALETTE.textMuted);
      }
    }
  }

  // Eat berry with F
  if (input.consumePress('KeyF')) {
    eatBerries(state, audio);
  }

  // Primary attack / gather / place with Space
  if (input.consumePress('Space')) {
    performAction(state, audio);
  }
}

function boot() {
  const canvas = document.getElementById('game');
  if (!canvas) return;
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  const renderer = new Renderer();
  const audio = new AudioEngine();

  // Check staged screenshot mode (?shot=...&seed=...)
  const shotParams = getShotParams();
  if (shotParams) {
    const stagedState = stageShot(shotParams.shot, shotParams.seed, { createGameState, stepSimulation });
    stagedState.audio = audio;

    const finalizeShot = () => {
      renderer.render(ctx, stagedState);
      requestAnimationFrame(() => {
        renderer.render(ctx, stagedState);
        window.shotReady = true;
      });
    };

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(finalizeShot);
    } else {
      finalizeShot();
    }
    return;
  }

  const input = new InputManager(canvas);
  let state = createGameState(1);
  state.audio = audio;

  const restartRun = () => {
    const nextSeed = (state.seed % 9999) + 1;
    state = createGameState(nextSeed);
    state.audio = audio;
    state.screen = 'play';
  };

  let lastTime = performance.now();
  let accumulator = 0;

  function frame(now) {
    const elapsed = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    if (input.clicks.length > 0 || input.justPressed.size > 0) {
      audio.unlock();
    }

    if (input.consumePress('KeyM')) {
      audio.toggleMute();
    }

    const layout = getHudLayout();

    if (state.screen === 'title') {
      const startClicked = input.clicks.some((c) => pointInRect(c.x, c.y, layout.startBtn));
      if (input.consumePress('Space') || input.consumePress('Enter') || startClicked) {
        state.screen = 'play';
      }
    } else if (state.screen === 'paused') {
      const resumeClicked = input.clicks.some((c) => pointInRect(c.x, c.y, layout.resumeBtn));
      const restartClicked = input.clicks.some((c) => pointInRect(c.x, c.y, layout.restartBtn));
      if (input.consumePress('KeyP') || input.consumePress('Escape') || resumeClicked) {
        state.screen = 'play';
      } else if (restartClicked) {
        restartRun();
      }
    } else if (state.screen === 'gameover') {
      const retryClicked = input.clicks.some((c) => pointInRect(c.x, c.y, layout.restartBtn));
      if (input.consumePress('Space') || input.consumePress('Enter') || retryClicked) {
        restartRun();
      }
    } else if (state.screen === 'victory') {
      const contClicked = input.clicks.some((c) => pointInRect(c.x, c.y, layout.victoryContinueBtn));
      const newClicked = input.clicks.some((c) => pointInRect(c.x, c.y, layout.victoryRestartBtn));
      if (input.consumePress('Space') || input.consumePress('Enter') || contClicked) {
        state.screen = 'play';
      } else if (newClicked) {
        restartRun();
      }
    } else if (state.screen === 'play') {
      if (input.consumePress('KeyP') || input.consumePress('Escape')) {
        state.screen = 'paused';
      } else {
        handlePlayInput(state, input, audio);

        accumulator += elapsed;
        const move = input.getMoveVector();
        let aimAngle = null;
        if (input.mouseActive) {
          const camX = Math.max(0, Math.min(2400 - WIDTH, state.player.x - WIDTH * 0.5));
          const camY = Math.max(0, Math.min(1800 - HEIGHT, state.player.y - HEIGHT * 0.5));
          aimAngle = Math.atan2(input.mouseY + camY - state.player.y, input.mouseX + camX - state.player.x);
        }

        while (accumulator >= FIXED_DT && state.screen === 'play') {
          stepSimulation(state, move.x, move.y, aimAngle, FIXED_DT, audio);
          accumulator -= FIXED_DT;
        }
      }
    }

    input.endFrame();
    renderer.render(ctx, state);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

boot();
