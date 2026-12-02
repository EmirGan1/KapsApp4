# KapsCraft 2

Independent voxel sandbox fork of KapsApp's existing game engine. The original
`kapscraft` directories and server manager remain unchanged. This is not a
feature-complete Minecraft implementation or a compatible Minecraft client.

The new game owns its engine/UI copies, `kapscraft2:*` Socket.IO events,
`kapscraft2:` rooms, `kapscraft2_worlds`/`kapscraft2_block_edits` SQLite tables,
and `kapscraft2_*` browser storage. It uses procedural textures.

Implemented: local saved worlds, seed and five world-generation modes, creative,
survival/adventure/hardcore modes, difficulty, block breaking/placement, collision,
crafting, furnace, chests, TNT, mobs, weather/day cycle, multiplayer rooms and
shared block edits. Multiplayer room persistence requires the existing database.

Keyboard: WASD, Space jump, Shift sprint, C sneak, E inventory, Escape pause,
T chat, F3 information and F5 camera. Ctrl/Cmd are not movement modifiers.
Browser/OS reserved shortcuts cannot universally be disabled by a web page.

Not implemented as full Minecraft equivalents: Nether/End dimensions, full
redstone simulation, complete enchantment/potion systems, the complete Minecraft
block/mob/item catalog, Minecraft protocols, or mod compatibility. Multiplayer
is a lightweight shared world, not an authoritative Minecraft survival server.

Checks:
- npm run test:kapscraft2
- npm run test:kapscraft2:browser
- npm run lint
- npm run build

The browser test uses isolated local worlds. It checks rendering, inventory,
Shift+W, pause, save/reload and storage separation. Server lifecycle is covered
by unit tests, not a real production multiplayer load test.
