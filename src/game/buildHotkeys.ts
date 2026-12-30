import { BUILD_MENU_KEY, PLACE_READY_KEY, SLAB_KEY, UNIT_MENU_KEY } from "../ui/bindings";
import type { Dispose } from "../ui/dom";
import { bindHotkeys } from "../ui/hotkeys";

export interface BuildKeyActions {
  focusList(): void;
  focusUnits(): void;
  placeReady(): void;
  placeSlab(): void;
}

function unlessBlocked(blocked: () => boolean, action: () => void): () => void {
  return () => {
    if (!blocked()) action();
  };
}

export function bindBuildHotkeys(actions: BuildKeyActions, blocked: () => boolean): Dispose {
  return bindHotkeys(
    window,
    new Map([
      [
        BUILD_MENU_KEY,
        unlessBlocked(blocked, () => {
          actions.focusList();
        }),
      ],
      [
        UNIT_MENU_KEY,
        unlessBlocked(blocked, () => {
          actions.focusUnits();
        }),
      ],
      [
        PLACE_READY_KEY,
        unlessBlocked(blocked, () => {
          actions.placeReady();
        }),
      ],
      [
        SLAB_KEY,
        unlessBlocked(blocked, () => {
          actions.placeSlab();
        }),
      ],
    ]),
  );
}
