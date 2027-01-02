# src/game

Main-thread shell. It owns the worker client (`simClient.ts`, `workerTransport.ts`, message contract `protocol.ts`) and turns snapshots into render and UI calls through presenters and controls.

- Logic that reads snapshots and decides what render or the HUD shows: here (for example `selectionView.ts` builds the selection panel view).
- DOM widgets, key bindings and the view types they display: `src/ui` (for example `selectionPanel.ts`, `selectionStore.ts`).
- The split is by role. Imports go both ways (for example `ui/placement.ts` imports `game/slabStroke`). `game` may import `sim` but never `ai` or `worker`; see `guardrails.cjs`.
