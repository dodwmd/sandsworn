# RTS controls smoke steps

Manual and Playwright MCP steps for the control scheme (spec US6, quickstart scenario 5, task T053). Bindings are taken from the code on main (verified against main @ 95bb22a). A step whose binding is not implemented yet is marked `PENDING: <issue>` and is skipped until it lands.

## Preamble

The app is not mounted on main yet: `src/main.ts` is a stub with no screens, engine, scene or render loop, so every step is currently blocked until #116 lands. Camera input is attached by `createGameScene` in `src/render/scene.ts` via `bindCameraInput`.

1. Run `make run`. The dev server listens on `http://127.0.0.1:5173/` (override with `HOST` and `PORT`).
2. Open that URL, choose a house, and start the battle from the briefing. `PENDING: #116`
3. Pausing on the first frame: no pause binding exists. `PENDING: none`. Until one exists, take the Playwright snapshot and screenshot immediately after the battle screen appears and compare later frames against it.
4. Play as one fixed house for the whole run so unit positions are comparable.
5. Record each result in the table at the end. A step passes only if its expected result is observed exactly.

## Steps

Camera defaults: zoom 34 (range 8 to 60), rotation 0, target at the map centre.

| #   | Action           | Binding                                                                                                       | Expected result                                                                                                                                                 | Source                                                                                                                                                                      |
| --- | ---------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Box select       | Left-button drag over own units on the canvas. `PENDING: #117`                                                | Own units whose screen position is inside the box are selected. A box under 4 px in both axes acts as a click.                                                  | `src/render/picking.ts` `boxSelect` (merged in #46, issue #34; screen-to-cell glue `src/render/scenePicking.ts` is pending in #83 / PR #115; canvas pointer wiring is #117) |
| 2   | Click select     | Left click on a unit. `PENDING: #117`                                                                         | The nearest unit within 12 px is selected, replacing the selection. Ties go to the lower id. Empty ground clears.                                               | `src/render/picking.ts` `clickSelect` (merged in #46, issue #34; glue `src/render/scenePicking.ts` pending in #83 / PR #115), `src/ui/selection.ts`                         |
| 3   | Shift add        | Shift + click or Shift + box. `PENDING: #117`                                                                 | Picked units are added to the selection (union, sorted by id) instead of replacing it.                                                                          | `src/ui/selection.ts` `applySelection` mode `add`                                                                                                                           |
| 4   | Toggle selection | Modifier undecided: proposed ctrl-click (#117). `PENDING: #117`                                               | Clicking a selected unit removes it, clicking an unselected unit adds it.                                                                                       | `src/ui/selection.ts` `toggleSelection`                                                                                                                                     |
| 5   | Move             | Right click on ground. `PENDING: #117`                                                                        | Selected units path to the clicked cell (ground ray resolves to a cell inside the map, otherwise ignored).                                                      | `src/render/picking.ts` `rayGroundCell`; order keys not set                                                                                                                 |
| 6   | Attack           | Right click on an enemy. `PENDING: #117`                                                                      | Selected units move into range and attack the target.                                                                                                           | No binding in code                                                                                                                                                          |
| 7   | Attack-move      | Planned in #67: `A` + click. `PENDING: #117`                                                                  | Selected units advance and engage anything met on the way.                                                                                                      | No binding in code                                                                                                                                                          |
| 8   | Stop             | Planned in #67: `S`. `PENDING: #117`. Clashes with `KeyS` camera pan (spec question 6)                        | Selected units cancel their orders and stand still.                                                                                                             | No binding in code                                                                                                                                                          |
| 9   | Hold position    | Planned in #67: `H`. `PENDING: #117`                                                                          | Selected units stay put and only fire at targets in range.                                                                                                      | No binding in code                                                                                                                                                          |
| 10  | Minimap click    | Left click on the minimap. `PENDING: #117`                                                                    | The camera centres on the clicked map point. See spec question 3 on the north axis (#94).                                                                       | `src/ui/minimap.ts` `minimapToWorld` (no click wiring found)                                                                                                                |
| 11  | Camera pan, keys | Hold `W` or `ArrowUp` (forward), `S` or `ArrowDown`, `A` or `ArrowLeft`, `D` or `ArrowRight`. `PENDING: #116` | The view scrolls in that direction at 0.8 x zoom world units per second. Opposite keys cancel. Diagonals are not faster. The target stops at the map edge.      | `src/render/camera.ts` `PAN_KEYS`, `cameraMath.ts` `applyPan`                                                                                                               |
| 12  | Camera pan, edge | Move the mouse within 8 px of a canvas edge (top is forward). `PENDING: #116`                                 | The view scrolls toward that edge. It stops when the pointer leaves the band, leaves the canvas, or a middle drag begins.                                       | `src/render/cameraMath.ts` `edgePanInput`, `cameraTrackers.ts`                                                                                                              |
| 13  | Camera pan, drag | Hold the middle mouse button and drag. `PENDING: #116`                                                        | The map follows the drag (drag right moves the view left). Edge pan is suspended while dragging.                                                                | `src/render/cameraTrackers.ts` `createDragTracker`, `camera.ts` `dragPan`                                                                                                   |
| 14  | Zoom             | Mouse wheel over the canvas. `PENDING: #116`                                                                  | Wheel down zooms out and wheel up zooms in, clamped to 8 to 60. The page does not scroll.                                                                       | `src/render/camera.ts` `bindCameraInput`, `cameraMath.ts` `applyZoom`                                                                                                       |
| 15  | Rotate           | Hold `Q` (negative) or `E` (positive). `PENDING: #116`                                                        | The view turns about the target at a quarter turn per second and wraps at a full turn. `Q` and `E` together cancel. On-screen turn direction unconfirmed (#94). | `src/render/camera.ts` `ROTATE_KEYS`, `cameraMath.ts` `applyRotate`                                                                                                         |
| 16  | Focus loss       | Hold `W`, then blur the window. `PENDING: #116`                                                               | Panning stops. No key stays stuck after refocus.                                                                                                                | `src/render/camera.ts` `bindCameraInput` blur handler                                                                                                                       |

## Result table

| #   | Pass | Fail | Pending | Notes |
| --- | ---- | ---- | ------- | ----- |
| 1   |      |      |         |       |
| 2   |      |      |         |       |
| 3   |      |      |         |       |
| 4   |      |      |         |       |
| 5   |      |      |         |       |
| 6   |      |      |         |       |
| 7   |      |      |         |       |
| 8   |      |      |         |       |
| 9   |      |      |         |       |
| 10  |      |      |         |       |
| 11  |      |      |         |       |
| 12  |      |      |         |       |
| 13  |      |      |         |       |
| 14  |      |      |         |       |
| 15  |      |      |         |       |
| 16  |      |      |         |       |
