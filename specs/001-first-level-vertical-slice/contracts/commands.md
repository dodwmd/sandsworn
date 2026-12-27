# Command Contract

Player UI and AI both submit commands to the sim; the sim applies them at the start of a tick,
in submission order. Commands are plain serializable objects (replay logs are arrays of
`{tick, player, command}`; rejected commands are not logged). Commands are submitted as
`sim.submit(command, player)`. Each command type declares one field schema; only its own
(non-inherited) fields are kept, each read once, and arrays are copied as plain arrays. Each field
is checked by kind: `units` (non-empty list of own entities), `own` (own entity), `enemy`
(non-owned entity), `id` (non-negative integer, otherwise `malformedCommand`), `defId` (string naming a data
definition: 1 to 64 characters of `a-z`, `0-9` and `-`, starting with a letter, otherwise
`malformedCommand`), `player` (must be
the issuer) and `x`/`y` (integer tile inside the grid: x against width, y against height).
Fields that name a data definition (`structureId` in `queueStructure` and `placeStructure`,
`unitId` in `queueUnit`) are `defId` strings matching the ids in `factions.json`; numeric ids are
rejected. Fields that name runtime entities (`unitIds`, `targetId`, `producerId`, `lifterId`,
`sell.structureId`) are numeric entity ids, and `cancelQueue.itemId` is a numeric queue item id.
The sim holds no definition data at command time, so a well-formed but unknown `defId` is not
rejected by validation; prerequisite and producer checks in the later production systems reject
it. Arrays longer than 4096 elements (the entity capacity) are rejected as `malformedCommand`
before copying, and arrays are copied by index, never through their iterator.
Invalid commands, including unknown types and malformed payloads, are rejected with a
`commandRejected{reason, player}` event, never thrown. Reasons: `unknownUnit`, `wrongOwner`,
`invalidTarget`, `invalidTile`, `unknownCommand`, `malformedCommand`, and from the production
systems `unknownDefinition`, `notAllowed` (not on the faction roster, or `factionOnly` of another
house), `requirementsUnmet`, `notEnoughSupplies` (supplies minus what already queued items of the player still owe are below the full cost when queueing),
`queueFull`, `notProducer`, `notReady` and `unknownItem`, and from the lifter system `overCapacity` and `notCarrying`. `tooManyCommands` is reported by the
sim itself: at most 1024 commands wait for the next tick; later ones are dropped and each
player that overflowed gets one `commandRejected{reason:'tooManyCommands'}` after the kept commands
on the next step.

Production: structures queue per player and units per producer, at most `queueLimit` items each
(`src/data/rules.json`). The first unfinished item of a queue builds; supplies are charged each
tick in proportion to progress and progress pauses while they run short. Progress per tick is the
faction `buildSpeed` per-mille, multiplied by `lowPowerBuildSpeed` (progress is at least 1 per tick) while a player uses more power
than it produces. A finished structure waits as ready (`buildComplete` carries the queue item id)
until `placeStructure` puts it on a free slab footprint; a finished unit spawns at the producer's
rally point, or the cell below it, moved to the nearest free cell (`buildComplete` carries the
unit id). `cancelQueue` refunds the amount already spent. When the entity store is full a finished unit waits and `placeStructure` is rejected as `invalidTile`. Items and rally points of a producer that died or whose id was reused are dropped by the next tick with a refund; commands never do this.

A unit that is carried cannot be named in `unitIds`: the command is rejected with `invalidTarget` (nothing is logged) until the unit is set down.

When several fields are wrong, the first failing field in schema order (the order of the Fields
column below) sets the reason. `liftPickup` checks `lifterId`, then `targetId`, then rejects a
lifter picking itself up as `invalidTarget`.

| Command | Fields | Rule |
|---------|--------|------|
| `move` | `unitIds[], x, y` | Owner check; pathfind; units on sand may be targeted by wyrms. Units of class `air` (lifters) are fliers: they are never pathed, never block or are blocked by ground units, are left out of per-unit goal assignment (every flier hovers exactly on the ordered cell, even a structure tile) and fly straight there, each axis moving up to their speed per tick; `attackMove` flies the same way |
| `attack` | `unitIds[], targetId` | Target must be enemy |
| `attackMove` | `unitIds[], x, y` | Move, engaging enemies en route |
| `holdPosition` | `unitIds[]` | Fire only at targets in range |
| `stop` | `unitIds[]` | Clears order |
| `harvest` | `unitIds[], x, y` | Harvesters only |
| `queueStructure` | `player, structureId` | Requires prerequisites; deducts supplies progressively |
| `placeStructure` | `player, structureId, x, y` | Footprint fully on slab, free |
| `placeSlab` | `player, x, y` | Rock only, not already slab; cost |
| `queueUnit` | `player, producerId, unitId` | Producer must list unit |
| `cancelQueue` | `player, itemId` | Refunds spent amount |
| `liftPickup` | `lifterId, targetId` | Own lifter (`lift` capacity above 0, else `notAllowed`) and own target vehicle or harvester not already carried (else `invalidTarget`), with the lifter below its capacity in carried units (else `overCapacity`). The lifter flies straight to the target at its speed (ignoring terrain) and lifts it once within one tile (`unitLifted`); a newer order or a vanished target cancels the mission. The target is bound by entity id and generation: if its slot is freed and reused, or it changes owner or class, the mission ends without lifting. On lifting, the lifter snaps to the target's tile |
| `liftDrop` | `lifterId, x, y` | The lifter must carry something (else `notCarrying`). It flies to the cell and sets every carried unit down on that cell, or the nearest free cell, on rock, slab or sand alike (`unitDropped`) |
| `setRally` | `producerId, x, y` | Rally point |
| `sell` | `structureId` | Optional, refund fraction |
