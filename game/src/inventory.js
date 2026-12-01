/**
 * NEON WILDS — 8-slot inventory with counts and active slot selection.
 */

import { INVENTORY_SIZE, ITEMS } from './config.js';

/**
 * Create a fresh 8-slot inventory state.
 */
export function createInventory() {
  return {
    slots: new Array(INVENTORY_SIZE).fill(null),
    selected: 0,
  };
}

/**
 * Count total quantity of an item ID across all slots.
 */
export function countItem(inv, itemId) {
  let total = 0;
  for (let i = 0; i < inv.slots.length; i++) {
    const slot = inv.slots[i];
    if (slot && slot.id === itemId) total += slot.count;
  }
  return total;
}

/**
 * Check whether inventory contains at least all required ingredient counts.
 * @param {object} inv
 * @param {Record<string, number>} costs
 */
export function hasItems(inv, costs) {
  for (const [id, needed] of Object.entries(costs)) {
    if (countItem(inv, id) < needed) return false;
  }
  return true;
}

/**
 * Add items to existing stacks or empty slots.
 * Returns { added, slotIndex }.
 */
export function addItem(inv, itemId, amount = 1) {
  const meta = ITEMS[itemId];
  if (!meta || amount <= 0) return { added: 0, slotIndex: -1 };

  let remaining = amount;
  let lastSlot = -1;

  for (let i = 0; i < inv.slots.length && remaining > 0; i++) {
    const slot = inv.slots[i];
    if (slot && slot.id === itemId && slot.count < meta.maxStack) {
      const space = meta.maxStack - slot.count;
      const give = Math.min(space, remaining);
      slot.count += give;
      remaining -= give;
      lastSlot = i;
    }
  }

  for (let i = 0; i < inv.slots.length && remaining > 0; i++) {
    if (!inv.slots[i]) {
      const give = Math.min(meta.maxStack, remaining);
      inv.slots[i] = { id: itemId, count: give };
      remaining -= give;
      lastSlot = i;
    }
  }

  return { added: amount - remaining, slotIndex: lastSlot };
}

/**
 * Remove up to `amount` of `itemId` from inventory. Returns true if full amount removed.
 */
export function removeItem(inv, itemId, amount = 1) {
  if (countItem(inv, itemId) < amount) return false;
  let remaining = amount;
  for (let i = 0; i < inv.slots.length && remaining > 0; i++) {
    const slot = inv.slots[i];
    if (slot && slot.id === itemId) {
      const take = Math.min(slot.count, remaining);
      slot.count -= take;
      remaining -= take;
      if (slot.count <= 0) inv.slots[i] = null;
    }
  }
  return true;
}

/**
 * Check if `itemId` can be added (at least 1 unit).
 */
export function canFitItem(inv, itemId) {
  const meta = ITEMS[itemId];
  if (!meta) return false;
  for (let i = 0; i < inv.slots.length; i++) {
    const slot = inv.slots[i];
    if (!slot) return true;
    if (slot.id === itemId && slot.count < meta.maxStack) return true;
  }
  return false;
}

/**
 * Select slot index (0..7).
 */
export function selectSlot(inv, index) {
  if (index >= 0 && index < inv.slots.length) {
    inv.selected = index;
  }
}

/**
 * Return currently selected slot object or null.
 */
export function getSelected(inv) {
  return inv.slots[inv.selected] || null;
}

/**
 * Find first slot index holding `itemId`, or -1.
 */
export function findSlotIndex(inv, itemId) {
  for (let i = 0; i < inv.slots.length; i++) {
    if (inv.slots[i] && inv.slots[i].id === itemId) return i;
  }
  return -1;
}

/**
 * Consume `amount` from a specific slot index.
 */
export function consumeFromSlot(inv, slotIndex, amount = 1) {
  const slot = inv.slots[slotIndex];
  if (!slot || slot.count < amount) return false;
  slot.count -= amount;
  if (slot.count <= 0) inv.slots[slotIndex] = null;
  return true;
}
