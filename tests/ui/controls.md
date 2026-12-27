# RTS controls smoke steps

Manual and Playwright MCP steps for the control scheme (spec US6, quickstart scenario 5, task T053). Bindings are taken from the code on main (verified against main @ 95bb22a). A step whose binding is not implemented yet is marked `PENDING: <issue>` and is skipped until it lands.

## Preamble

`src/main.ts` mounts the screens, engine, scene and render loop through `src/game/bootstrap.ts`. Camera input is attached by `createGameScene` in `src/render/scene.ts` via `bindCameraInput`. Selection, orders, stop and minimap click are mounted by `mountBattleControls` in `src/game/battleControls.ts`, started from `startBattleView`; orders reach the worker through `SimClient.submit` and `flush`.

1. Run `make run`. The dev server listens on `http://127.0.0.1:5173/` (override with `HOST` and `PORT`).
2. Open that URL, choose a house, and start the battle from the briefing.
3. Pausing on the first frame: no pause binding exists. `PENDING: none`. Until one exists, take the Playwright snapshot and screenshot immediately after the battle screen appears and compare later frames against it.
4. Play as one fixed house for the whole run so unit positions are comparable.
5. Record each result in the table at the end. A step passes only if its expected result is observed exactly.

## Steps

Camera defaults: zoom 34 (range 8 to 60), rotation 0, target at the map centre.

| #   | Action           | Binding                                                                                                        | Expected result                                                                                                                                                                                                                                                                        | Source                                                                                  |
| --- | ---------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 1   | Box select       | Left-button drag over own units on the canvas.                                                                 | Own units whose screen position is inside the box are selected. A box under 4 px in both axes acts as a click.                                                                                                                                                                         | `src/ui/canvasPointer.ts`, `src/ui/battleInput.ts`, `src/render/picking.ts` `boxSelect` |
| 2   | Click select     | Left click on a unit.                                                                                          | The nearest unit within 12 px is selected, replacing the selection. Ties go to the lower id. Empty ground clears.                                                                                                                                                                      | `src/ui/battleInput.ts`, `src/render/picking.ts` `clickSelect`, `src/ui/selection.ts`   |
| 3   | Shift add        | Shift + click or Shift + box.                                                                                  | Picked units are added to the selection (union, sorted by id) instead of replacing it.                                                                                                                                                                                                 | `src/ui/selection.ts` `applyPick`                                                       |
| 4   | Toggle selection | Ctrl + click (or Ctrl + box, each picked unit toggles). Modifier proposed in #117, owner to confirm.           | Clicking a selected unit removes it, clicking an unselected unit adds it.                                                                                                                                                                                                              | `src/ui/selection.ts` `applyPick`, `toggleSelection`                                    |
| 5   | Move             | Right click on ground.                                                                                         | Selected units path to the clicked cell (ground ray resolves to a cell inside the map, otherwise ignored). Right click on an own unit or own structure also moves the selected units to that cell, except a lone lifter right-clicking an own vehicle or harvester, which picks it up. | `src/render/scenePicking.ts` `cellAtScreen`, `src/ui/commands.ts` `contextOrder`        |
| 6   | Attack           | Right click on an enemy.                                                                                       | Armed selected units move into range and attack the target. If none of the selected units is armed (flag from the unit definition `weapon`), they move to the target's cell instead.                                                                                                   | `src/ui/commands.ts` `contextOrder`                                                     |
| 7   | Attack-move      | Planned in #67: `A` + click. `PENDING: #117` (`KeyA` is camera pan left; needs an owner decision)              | Selected units advance and engage anything met on the way.                                                                                                                                                                                                                             | No binding in code                                                                      |
| 8   | Stop             | `X` (owner decision on #117; `KeyS` stays camera pan back).                                                    | Selected units cancel their orders and stand still. `S` still pans the camera back.                                                                                                                                                                                                    | `src/ui/battleInput.ts` `STOP_KEY`, `src/ui/commands.ts` `stopOrder`                    |
| 9   | Hold position    | Planned in #67: `H`. `PENDING: #117` (key not bound yet)                                                       | Selected units stay put and only fire at targets in range.                                                                                                                                                                                                                             | No binding in code                                                                      |
| 10  | Minimap click    | Left click on the minimap. The minimap is the bottom-left `.ui-minimap` canvas, redrawn on each snapshot tick. | The camera centres on the clicked map point. North is up in both views (#94).                                                                                                                                                                                                          | `src/ui/minimapClick.ts`, `src/ui/minimap.ts` `minimapToWorld`                          |
| 11  | Camera pan, keys | Hold `W` or `ArrowUp` (forward), `S` or `ArrowDown`, `A` or `ArrowLeft`, `D` or `ArrowRight`.                  | The view scrolls in that direction at 0.8 x zoom world units per second. Opposite keys cancel. Diagonals are not faster. The target stops at the map edge.                                                                                                                             | `src/render/camera.ts` `PAN_KEYS`, `cameraMath.ts` `applyPan`                           |
| 12  | Camera pan, edge | Move the mouse within 8 px of a canvas edge (top is forward).                                                  | The view scrolls toward that edge. It stops when the pointer leaves the band, leaves the canvas, or a middle drag begins.                                                                                                                                                              | `src/render/cameraMath.ts` `edgePanInput`, `cameraTrackers.ts`                          |
| 13  | Camera pan, drag | Hold the middle mouse button and drag.                                                                         | The map follows the drag (drag right moves the view left). Edge pan is suspended while dragging.                                                                                                                                                                                       | `src/render/cameraTrackers.ts` `createDragTracker`, `camera.ts` `dragPan`               |
| 14  | Zoom             | Mouse wheel over the canvas.                                                                                   | Wheel down zooms out and wheel up zooms in, clamped to 8 to 60. The page does not scroll.                                                                                                                                                                                              | `src/render/camera.ts` `bindCameraInput`, `cameraMath.ts` `applyZoom`                   |
| 15  | Rotate           | Hold `Q` (negative) or `E` (positive).                                                                         | The view turns about the target at a quarter turn per second and wraps at a full turn. `Q` and `E` together cancel. `E` turns the map clockwise on screen and `Q` counter-clockwise (#94).                                                                                             | `src/render/camera.ts` `ROTATE_KEYS`, `cameraMath.ts` `applyRotate`                     |
| 16  | Focus loss       | Hold `W`, then blur the window.                                                                                | Panning stops. No key stays stuck after refocus.                                                                                                                                                                                                                                       | `src/render/camera.ts` `bindCameraInput` blur handler                                   |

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
