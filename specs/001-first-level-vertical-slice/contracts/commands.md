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
`queueFull`, `notProducer`, `notReady` and `unknownItem`. `tooManyCommands` is reported by the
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

When several fields are wrong, the first failing field in schema order (the order of the Fields
column below) sets the reason. `liftPickup` checks `lifterId`, then `targetId`, then rejects a
lifter picking itself up as `invalidTarget`.

| Command | Fields | Rule |
|---------|--------|------|
| `move` | `unitIds[], x, y` | Owner check; pathfind; units on sand may be targeted by wyrms |
| `attack` | `unitIds[], targetId` | Target must be enemy |
| `attackMove` | `unitIds[], x, y` | Move, engaging enemies en route |
| `holdPosition` | `unitIds[]` | Fire only at targets in range |
| `stop` | `unitIds[]` | Clears order |
| `harvest` | `unitIds[], x, y` | Harvesters only (a unit whose def has `harvest`); any other named unit rejects the whole command as `unknownUnit`. Nothing changes on rejection. `move`, `attackMove`, `attack`, `stop` and `holdPosition` cancel the harvest loop of the units they name. A harvester with a full load heads home; otherwise it searches for glint from the commanded point. After unloading, after a failed walk, after a poll and when its target cell is found empty on the way, the next glint search starts at the harvester (after unloading that is the dock), so it goes to the glint nearest the refinery, not necessarily the commanded field; when the cell it is mining is emptied the search starts at that cell. Every choice of target, a ring tile for a loaded harvester or a glint cell for an empty one, is made by one routine that sees the blockers the mover sees: structures, and PARKED units (a unit that is idle and has no move order); a moving unit does not hold a tile. A ring tile is a tile touching the refinery footprint (corners included), not under a structure, not under a parked unit, not the dock target of another harvester heading home and not excluded. A target counts only if the harvester can reach it through tiles free of those blockers. The routine returns one of three outcomes. Go: the nearest candidate by squared distance from the search origin (ties by row then column) that is not excluded and is reachable now. Wait: no such candidate, but some candidate would be reachable if only structures were considered. Give up: no candidate is reachable even with structures alone (for glint, also when no glint is left). A loaded harvester that has no own refinery goes idle. On go the harvester walks. On give up it goes idle keeping its cargo. On wait a loaded harvester stops in the waiting-for-dock state and an empty one stops in the waiting-for-cell state. In a glint search a harvester that carries cargo goes home instead of giving up or waiting (a new trip). A waiting harvester looks again at the next 10-tick poll, so it is served at the first poll after a way opens. Every failure (a walk whose order ends short of its target) adds the failed target to the exclusion set of the trip, a dock tile or the cell and with it its whole glint field (the cells connected to it, diagonals included), and the routine runs again at once; a trip excludes up to three targets, and once they are spent the harvester no longer walks to a choice: go is treated as wait, and give up still idles it. When a poll of an excluding trip gets the wait outcome (whatever the reason: all candidates excluded, held by parked units, or out of reach now) the exclusions are cleared and the trip restarts. A harvester that waits does not stay where it stands. If it stands in a lane it walks to the nearest holding tile it can reach now and parks there; a holding tile is off every lane: it does not touch a refinery footprint, it is not within one tile of a glint cell, its eight neighbours are inside the map and free of structures, and no unit is on it. If there is none within eight tiles, or it already stands on one, it stops where it is. Traffic invariant: no unit in a waiting state may wait without a bound on another waiting unit. Argument: a waiter parks on a holding tile, so it never stands on a ring tile or a glint approach tile, which are the only tiles a wait is about, and a single waiter cannot cut a passage because its neighbours are open; so a wait is caused by non-waiting parked units (the player's idle units, mining or unloading harvesters, harvesters idle for lack of glint) or by structures, never by a cycle of waiters; moving harvesters that block each other head-on are resolved by the mover (it rotates blocked rings of up to 32 units, and gives up after 1200 blocked ticks, which the economy treats as a failed walk). This is an argument for isolated waiters, and it is tested on open ground, one- and two-tile gaps and a one-tile corridor; it is not a proof for a crowd of waiters large enough to fill a whole passage. A loaded harvester that waits never walks back to a field. A new trip begins when the harvest command is given, when it leaves the field with a full load or after losing its refinery, when it finishes unloading, when its target glint cell is depleted, when it has to walk back to its cell, and when it turns for home with partial cargo |
| `queueStructure` | `player, structureId` | Requires prerequisites; deducts supplies progressively |
| `placeStructure` | `player, structureId, x, y` | Footprint fully on slab, free |
| `placeSlab` | `player, x, y` | Rock only, not already slab; cost |
| `queueUnit` | `player, producerId, unitId` | Producer must list unit |
| `cancelQueue` | `player, itemId` | Refunds spent amount |
| `liftPickup` | `lifterId, targetId` | Own lifter and own target vehicle or harvester, not already carried |
| `liftDrop` | `lifterId, x, y` | Drop on rock/slab or sand |
| `setRally` | `producerId, x, y` | Rally point |
| `sell` | `structureId` | Optional, refund fraction |
