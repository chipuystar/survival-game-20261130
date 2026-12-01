# NEON WILDS — Survive the Glowing Dark

A top-down 2D survival game built on plain HTML5 Canvas 2D and ES modules with deterministic `mulberry32` world generation, dynamic firelight, shifting rain/fog weather, and synthesized WebAudio effects.

## Controls

- **Move**: `WASD` or Arrow Keys
- **Aim**: Mouse pointer (or movement direction)
- **Gather / Attack / Place Structure**: `Left Click` or `Space`
- **Pick Up Nearby Drops**: `E` (also auto-collects on contact)
- **Eat Berries**: `F` (or click a berry slot in the inventory bar)
- **Craft Recipes**: `1`, `2`, `3`, `4` (or click a recipe in the crafting panel)
- **Toggle Crafting Panel**: `Q` or `Tab`
- **Select Inventory Slot**: Click slot, Mouse Wheel, or `[` / `]`
- **Pause**: `P` or `Escape`
- **Mute Audio**: `M` (or click `SFX`/`MUTE` button in the HUD)

## Crafting Recipes

1. **Campfire** (`1`) — `5 Wood` + `3 Stone`: Casts warm firelight that restores safety and holds shadow wolves back.
2. **Torch** (`2`) — `2 Wood` + `1 Fiber`: Portable flame that illuminates darkness and keeps wolves at bay.
3. **Wooden Spear** (`3`) — `4 Wood` + `2 Fiber`: Extends reach and deals heavy damage + knockback to wolves.
4. **Shelter Wall** (`4`) — `4 Wood`: Solid defensive barrier that blocks shadow wolves.

## Day & Night Loop

- **Dawn & Day**: Harvest wood from trees, stone from rocks, fiber from bushes, and berries from berry shrubs. Manage hunger (health slowly regenerates only when hunger is above 50%) and build your camp before dusk.
- **Dusk & Night**: Darkness falls and drains safety outside firelight. Shadow wolves spawn at the dark edges, telegraphed by glowing red eyes before entering the light. Rain slightly dims firelight, and fog shortens view distance. Survive until Day 2 dawn to unlock the Dawn Victory and continue endless survival with harder nights.
