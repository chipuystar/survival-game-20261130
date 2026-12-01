/**
 * NEON WILDS — Crafting recipes, ingredient checks, and crafting execution.
 */

import { PALETTE, STRUCTURE_CFG } from './config.js';
import { addItem, canFitItem, countItem, hasItems, removeItem, selectSlot } from './inventory.js';

export const RECIPES = [
  {
    key: '1',
    id: 'campfire',
    name: 'CAMPFIRE',
    hint: 'Warm light holds wolves back',
    costs: { wood: 5, stone: 3 },
  },
  {
    key: '2',
    id: 'torch',
    name: 'TORCH',
    hint: 'Portable flame in the dark',
    costs: { wood: 2, fiber: 1 },
  },
  {
    key: '3',
    id: 'spear',
    name: 'WOODEN SPEAR',
    hint: 'High damage + knockback',
    costs: { wood: 4, fiber: 2 },
  },
  {
    key: '4',
    id: 'wall',
    name: 'SHELTER WALL',
    hint: 'Solid barrier blocks wolves',
    costs: { wood: 4 },
  },
];

/**
 * Return whether the player can craft the given recipe.
 */
export function canCraft(inventory, recipe) {
  if (!recipe) return false;
  if (recipe.id === 'spear' && countItem(inventory, 'spear') >= 1) return false;
  if (!hasItems(inventory, recipe.costs)) return false;
  return canFitItem(inventory, recipe.id);
}

/**
 * Attempt to craft recipe at `recipeIndex` (0..3).
 * Returns true if crafted.
 */
export function craftRecipe(state, recipeIndex, audio = null) {
  const recipe = RECIPES[recipeIndex];
  if (!recipe) return false;

  const { player, world } = state;
  if (!hasItems(player.inventory, recipe.costs)) {
    world.addFloatingText(player.x, player.y - 30, 'NEED MATERIALS', PALETTE.red);
    return false;
  }

  if (recipe.id === 'spear' && countItem(player.inventory, 'spear') >= 1) {
    world.addFloatingText(player.x, player.y - 30, 'ALREADY HAVE SPEAR', PALETTE.amber);
    return false;
  }

  if (!canFitItem(player.inventory, recipe.id)) {
    world.addFloatingText(player.x, player.y - 30, 'INVENTORY FULL', PALETTE.red);
    return false;
  }

  for (const [itemId, count] of Object.entries(recipe.costs)) {
    removeItem(player.inventory, itemId, count);
  }

  const res = addItem(player.inventory, recipe.id, 1);
  if (res.slotIndex >= 0 && (recipe.id === 'campfire' || recipe.id === 'wall' || recipe.id === 'spear')) {
    selectSlot(player.inventory, res.slotIndex);
  }

  if (recipe.id === 'torch') {
    player.torchFuel = Math.min(STRUCTURE_CFG.torchMaxFuel * 1.5, player.torchFuel + STRUCTURE_CFG.torchMaxFuel);
  }

  player.craftedCount += 1;
  world.addFloatingText(player.x, player.y - 34, `+1 ${recipe.name}`, PALETTE.cyan);
  world.spawnBurst(player.x, player.y - 8, PALETTE.cyan, 12, 95);
  if (audio) audio.playCraft();

  return true;
}
