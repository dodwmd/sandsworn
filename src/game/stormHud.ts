import type { StormSchedule } from "../sim/storm";
import type { Dispose } from "../ui/dom";
import { mountToast } from "../ui/toast";
import type { SnapshotMessage } from "./protocol";
import { createStormNotice } from "./stormNotice";

export interface StormHud {
  observe(snapshot: SnapshotMessage): void;
  stormed(): ReadonlySet<number>;
  dispose: Dispose;
}

export function mountStormHud(
  root: HTMLElement,
  schedules: readonly StormSchedule[],
  player: number,
): StormHud {
  const toast = mountToast(root, "ui-toast-storm");
  const notice = createStormNotice(schedules, player);
  let hit: ReadonlySet<number> = new Set();
  return {
    observe(snapshot) {
      const reading = notice.observe(snapshot);
      hit = reading.stormed;
      toast.show(reading.strip);
    },
    stormed: () => hit,
    dispose: toast.dispose,
  };
}
