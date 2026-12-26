# RTS controls smoke steps

Manual and Playwright MCP steps for the control scheme (spec US6, quickstart scenario 5, task T053). Bindings are taken from the code on main. A step whose binding is not implemented yet is marked `PENDING: <issue>` and is skipped until it lands.

## Preamble

1. Run `make run`. The dev server listens on `http://127.0.0.1:5173/` (override with `HOST` and `PORT`).
2. Open that URL, choose a house, and start the battle from the briefing.
3. Pausing on the first frame: no pause binding exists. `PENDING: none`. Until one exists, take the Playwright snapshot and screenshot immediately after the battle screen appears and compare later frames against it.
4. Play as one fixed house for the whole run so unit positions are comparable.
5. Record each result in the table at the end. A step passes only if its expected result is observed exactly.

## Steps

Camera defaults: zoom 34 (range 8 to 60), rotation 0, target at the map centre.

| #   | Action           | Binding                                                                                      | Expected result                                                                                                                                            | Source                                                                    |
| --- | ---------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 1   | Box select       | Left-button drag over own units on the canvas. `PENDING: #83`                                | Own units whose screen position is inside the box are selected. A box under 4 px in both axes acts as a click.                                             | `src/render/picking.ts` `boxSelect` (input wiring not found)              |
| 2   | Click select     | Left click on a unit. `PENDING: #83`                                                         | The nearest unit within 12 px is selected, replacing the selection. Ties go to the lower id. Empty ground clears.                                          | `src/render/picking.ts` `clickSelect`, `selection.ts`                     |
| 3   | Shift add        | Shift + click or Shift + box. `PENDING: #67`                                                 | Picked units are added to the selection (union, sorted by id) instead of replacing it.                                                                     | `src/ui/selection.ts` `applySelection` mode `add`                         |
| 3b  | Toggle selection | Modifier not defined. `PENDING: #67`                                                         | Clicking a selected unit removes it, clicking an unselected unit adds it.                                                                                  | `src/ui/selection.ts` `toggleSelection`                                   |
| 4   | Move             | Right click on ground. `PENDING: #67`                                                        | Selected units path to the clicked cell (ground ray resolves to a cell inside the map, otherwise ignored).                                                 | `src/render/picking.ts` `rayGroundCell`; order keys not set               |
| 5   | Attack           | Right click on an enemy. `PENDING: #67`                                                      | Selected units move into range and attack the target.                                                                                                      | No binding in code                                                        |
| 6   | Attack-move      | Not defined. `PENDING: #67`                                                                  | Selected units advance and engage anything met on the way.                                                                                                 | No binding in code                                                        |
| 7   | Stop             | Not defined. `PENDING: #67`                                                                  | Selected units cancel their orders and stand still.                                                                                                        | No binding in code                                                        |
| 8   | Hold position    | Not defined. `PENDING: #67`                                                                  | Selected units stay put and only fire at targets in range.                                                                                                 | No binding in code                                                        |
| 9   | Minimap click    | Left click on the minimap. `PENDING: none`                                                   | The camera centres on the clicked map point. See spec question 3 on the north axis (#94).                                                                  | `src/ui/minimap.ts` `minimapToWorld` (no click wiring found)              |
| 10  | Camera pan, keys | Hold `W` or `ArrowUp` (forward), `S` or `ArrowDown`, `A` or `ArrowLeft`, `D` or `ArrowRight` | The view scrolls in that direction at 0.8 x zoom world units per second. Opposite keys cancel. Diagonals are not faster. The target stops at the map edge. | `src/render/camera.ts` `PAN_KEYS`, `cameraMath.ts` `applyPan`             |
| 11  | Camera pan, edge | Move the mouse within 8 px of a canvas edge (top is forward)                                 | The view scrolls toward that edge. It stops when the pointer leaves the band, leaves the canvas, or a middle drag begins.                                  | `src/render/cameraMath.ts` `edgePanInput`, `cameraTrackers.ts`            |
| 12  | Camera pan, drag | Hold the middle mouse button and drag                                                        | The map follows the drag (drag right moves the view left). Edge pan is suspended while dragging.                                                           | `src/render/cameraTrackers.ts` `createDragTracker`, `camera.ts` `dragPan` |
| 13  | Zoom             | Mouse wheel over the canvas                                                                  | Wheel down zooms out and wheel up zooms in, clamped to 8 to 60. The page does not scroll.                                                                  | `src/render/camera.ts` `bindCameraInput`, `cameraMath.ts` `applyZoom`     |
| 14  | Rotate           | Hold `Q` (negative) or `E` (positive)                                                        | The view turns about the target at a quarter turn per second and wraps at a full turn. `Q` and `E` together cancel.                                        | `src/render/camera.ts` `ROTATE_KEYS`, `cameraMath.ts` `applyRotate`       |
| 15  | Focus loss       | Hold `W`, then blur the window                                                               | Panning stops. No key stays stuck after refocus.                                                                                                           | `src/render/camera.ts` `bindCameraInput` blur handler                     |

## Result table

| #   | Pass | Fail | Pending | Notes |
| --- | ---- | ---- | ------- | ----- |
| 1   |      |      |         |       |
| 2   |      |      |         |       |
| 3   |      |      |         |       |
| 3b  |      |      |         |       |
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
