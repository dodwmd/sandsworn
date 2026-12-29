import { BUILD_MENU_KEY, PLACE_READY_KEY, SLAB_KEY } from "../ui/bindings";
import type { Dispose } from "../ui/dom";
import { bindHotkeys } from "../ui/hotkeys";

export interface BuildKeyActions {
  focusList(): void;
  placeReady(): void;
  placeSlab(): void;
}

export function bindBuildHotkeys(actions: BuildKeyActions): Dispose {
  return bindHotkeys(
    window,
    new Map([
      [
        BUILD_MENU_KEY,
        () => {
          actions.focusList();
        },
      ],
      [
        PLACE_READY_KEY,
        () => {
          actions.placeReady();
        },
      ],
      [
        SLAB_KEY,
        () => {
          actions.placeSlab();
        },
      ],
    ]),
  );
}
