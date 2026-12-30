import { TICKS_PER_SECOND } from "../shared/tickRate";
import type { SnapshotMessage } from "./protocol";

export const NOTICE_TICKS = 3 * TICKS_PER_SECOND;

export interface HeldNotice {
  observe(snapshot: SnapshotMessage): string;
}

export function createHeldNotice(
  textFor: (snapshot: SnapshotMessage) => string | undefined,
): HeldNotice {
  let text = "";
  let shownAt = 0;
  return {
    observe(snapshot) {
      const fresh = textFor(snapshot);
      if (fresh !== undefined) {
        text = fresh;
        shownAt = snapshot.tick;
      } else if (snapshot.tick - shownAt >= NOTICE_TICKS) {
        text = "";
      }
      return text;
    },
  };
}
