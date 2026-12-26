# Command Contract

Player UI and AI both submit commands to the sim; the sim applies them at the start of a tick,
in submission order. Commands are plain serializable objects (replay logs are arrays of
`{tick, player, command}`; rejected commands are not logged). Commands are submitted as
`sim.submit(command, player)`; only the known fields of each command type are kept. Invalid commands, including unknown types and malformed payloads, are
rejected with a `commandRejected{reason, player}` event, never thrown. Reasons: `unknownUnit`,
`wrongOwner`, `invalidTarget`, `invalidTile`, `unknownCommand`, `malformedCommand`.
`unitIds` must be non-empty, and every x,y must be an integer tile inside the grid.

| Command | Fields | Rule |
|---------|--------|------|
| `move` | `unitIds[], x, y` | Owner check; pathfind; units on sand may be targeted by wyrms |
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
| `liftPickup` | `lifterId, targetId` | Own lifter and own target vehicle, not already carried |
| `liftDrop` | `lifterId, x, y` | Drop on rock/slab or sand |
| `setRally` | `producerId, x, y` | Rally point |
| `sell` | `structureId` | Optional, refund fraction |
