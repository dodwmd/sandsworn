# src/ui

DOM screens, HUD widgets, input handling and audio. Widgets take plain view types and callbacks; they do not talk to the sim.

- Add or restyle a widget, key binding or screen: here (`ui.css` for styles).
- Deciding what a widget shows from a snapshot, or sending orders to the worker: `src/game`.
- Layer bans are in `guardrails.cjs` (`render-ui-dont-mutate-sim`).
