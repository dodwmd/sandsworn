# src/game

Main-thread shell. It owns the worker client (`simClient.ts`, `workerTransport.ts`, message contract `protocol.ts`) and turns snapshots into render and UI calls through presenters and controls.

- Logic that reads snapshots or decides what the HUD or render layer should show: here (for example `game/unitChanges.ts` computes the changes, `game/selectionView.ts` builds the panel view).
- DOM widgets, key bindings and the view types they display: `src/ui` (for example `ui/selectionPanel.ts`, `ui/selectionStore.ts`, `ui/placementInput.ts`).
- The split is by role, not enforced by a rule: a `game` file feeds a `ui` widget through a port or view type that the widget exports.
