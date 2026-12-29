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
`queueFull`, `notProducer`, `notReady` and `unknownItem`, and `blocksRefineryDock` (a `placeStructure` that would leave a refinery's dock ring without a free way out; a ring already shut in is exempt), and from slab placement `notRock`, `alreadySlab` and `notAdjacent` (`invalidTile` for a tile off the map), and from the lifter system `overCapacity` and `notCarrying`, and from the replacement-harvester courier guard `courierDuty` (any command naming a lifter that is flying a replacement harvester in or out), and from `returnCargo` `notHarvester` and `noRefinery`. `tooManyCommands` is reported by the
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
| `harvest` | `unitIds[], x, y` | Harvesters only (a unit whose def has `harvest`); any other named unit rejects the whole command as `unknownUnit`. Nothing changes on rejection. `move`, `attackMove`, `attack`, `stop` and `holdPosition` cancel the harvest loop of the units they name. A harvester with a full load heads home; otherwise it searches for glint from the commanded point. A harvest command given to a harvester in the unloading state leaves it unloading, so it finishes the load (it heads home when it is no longer at its dock). A harvester that a lifter carries is not advanced; when it is set down it walks on to the target it had, without counting a failed walk. After unloading, after a failed walk, after a poll and when its target cell is found empty on the way, the next glint search starts at the harvester (after unloading that is the dock), so it goes to the glint nearest the refinery, not necessarily the commanded field; when the cell it is mining is emptied the search starts at that cell. Every choice of target, a ring tile for a loaded harvester or a glint cell for an empty one, is made by one routine that sees the blockers the mover sees: structures, and PARKED units, that is units that are standing, idle and without a move order. A waiting harvester has stopped where it stands, so it is parked like any idle unit and blocks the choice, the reach test and the mover. A ring tile is a tile touching the refinery footprint (corners included), not under a structure, not under any other unit (moving or parked, by the tile it stands on), not the dock target of another harvester heading home and not excluded. A target counts only if the harvester can reach it through tiles free of those blockers. The routine returns one of three outcomes. Go: the nearest candidate by squared distance from the search origin (ties by row then column) that is not excluded and is reachable now. Wait: no such candidate, but some candidate would be reachable if only structures were considered. Give up: no candidate is reachable even with structures alone (for glint, also when no glint is left). A loaded harvester that has no own refinery goes idle. On go the harvester walks. On give up it goes idle keeping its cargo and stays where it stands. On wait it stops where it stands: a loaded harvester in the waiting-for-dock state and an empty one in the waiting-for-cell state. In a glint search a harvester that carries cargo goes home instead of giving up or waiting (a new trip). A waiting harvester looks again at every 10-tick poll and walks as soon as a candidate is reachable. Every failure (a walk whose order ends short of its target) adds the failed target to the exclusion set of the trip, a dock tile or the cell and with it its whole glint field (the cells connected to it, diagonals included), and the routine runs again at once; a trip excludes up to three targets, and while they are spent that immediate re-choice treats go as wait (give up still idles it), but the next poll chooses normally and the harvester walks again to its choice. When a poll of an excluding trip gets the wait outcome (whatever the reason: all candidates excluded, held by parked units, or out of reach now) the exclusions are cleared and the trip restarts. Known limitation: this command has no traffic model of its own. The mover is the one in `blocking.ts` and `deadlock.ts`, and which waiting harvester gets a free dock or cell depends on poll timing. A large crowd at a chokepoint, or a refinery in a sealed pocket, can starve individual harvesters. Per-harvester delivery is tested for 1, 2 and 4 harvesters on level-01 (`economy-level01.test.ts`). `economy-crowd.test.ts` runs 4 to 16 harvesters in open layouts and through one- and two-tile gaps and checks only that the total income rises in every 500-tick window, not that every harvester delivers; a bound per harvester is a follow-up. A blocked walk that cannot be served is given up by the mover (1200 ticks behind a stalled chain, or four re-paths behind a parked unit), the economy counts it as a failed walk, excludes the target and its whole glint field from the trip, and the next choice goes elsewhere or waits one poll before starting afresh. A loaded harvester that waits never walks back to a field. A new trip begins when the harvest command is given, when it leaves the field with a full load or after losing its refinery, when it finishes unloading, when its target glint cell is depleted, when it has to walk back to its cell, and when it turns for home with partial cargo |
| `returnCargo` | `unitIds[]` | Unload now. Every named unit must be a harvester (else the whole command rejects as `notHarvester`) and its seat must own a refinery (else `noRefinery`); nothing changes on rejection. Carried units reject as `invalidTarget` and couriers as `courierDuty`, as for any `units` field. The checks run in that order, so a non-harvester reports `notHarvester` even for a seat with no refinery. Every named harvester in one command is sent, not only the first. Each harvester starts a new trip home to the nearest own refinery whatever it is doing and however much it carries, unloads there (a harvester that is already unloading is left to finish), and then follows the normal after-unloading rules: the next glint search starts at the dock. A harvester with no cargo docks, finds nothing to unload and at once looks for glint again. A full set of docks makes it wait like any loaded harvester. Deterministic and logged like `harvest` |
| `queueStructure` | `player, structureId` | Requires prerequisites; deducts supplies progressively |
| `placeStructure` | `player, structureId, x, y` | Footprint fully on slab, free |
| `placeSlab` | `player, x, y` | One tile per command, paid at once with `rules.slabCost` (the player's supplies minus what queued items still owe must cover it, else `notEnoughSupplies`). The tile must be bare rock (`notRock` for sand or glint), not already slab (`alreadySlab`) and share an edge with a slab tile (`notAdjacent`), so the base grows outward. It is laid in the same tick and announced as `slabPlaced{player,x,y}`; slabs are permanent. There is no queue item and no build time (orchestrator decision, owner to confirm) |
| `queueUnit` | `player, producerId, unitId` | Producer must list unit |
| `cancelQueue` | `player, itemId` | Refunds spent amount |
| `liftPickup` | `lifterId, targetId` | Own lifter (`lift` capacity above 0, else `notAllowed`) and own target vehicle or harvester not already carried (else `invalidTarget`), with the lifter below its capacity in carried units (else `overCapacity`). The lifter flies straight to the target at its speed (ignoring terrain) and lifts it once within one tile (`unitLifted`); a newer order or a vanished target cancels the mission. The target is bound by entity id and generation: if its slot is freed and reused, or it changes owner or class, the mission ends without lifting. On lifting, the lifter snaps to the target's tile |
| `liftDrop` | `lifterId, x, y` | The lifter must carry something (else `notCarrying`). It flies to the cell and sets every carried unit down on that cell, or the nearest free cell, on rock, slab or sand alike (`unitDropped`) |
| `setRally` | `producerId, x, y` | Rally point |
| `sell` | `structureId` | Optional, refund fraction |
