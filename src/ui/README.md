# src/ui

DOM screens, HUD widgets, input handling and audio. It never imports `sim`, `ai` or `worker` (`guardrails.cjs`).

- Add or restyle a widget, key binding or screen: here (`ui.css` for styles).
- Deciding what a widget shows from a snapshot: `src/game`. Some snapshot-driven pieces already sit here (`audioEvents.ts`).
- Add a command: `ui/commands.ts` (and `orderKeys.ts` for keys), `game/battleControls.ts`, `sim/command-schema.ts`, `sim/commands.ts`, and the contract `specs/001-first-level-vertical-slice/contracts/commands.md`.
