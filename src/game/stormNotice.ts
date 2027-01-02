import type { StormSchedule } from "../sim/storm";
import { stormAlert, type StormAlert } from "../ui/alerts";
import type { SnapshotMessage } from "./protocol";

interface StormReading {
  readonly strip: string;
  readonly stormed: ReadonlySet<number>;
}

export interface StormNotice {
  observe(snapshot: SnapshotMessage): StormReading;
}

const SECONDS_PER_MINUTE = 60;
const STORM_TEXT = "Glass storm";

function clock(seconds: number): string {
  const rest = String(seconds % SECONDS_PER_MINUTE).padStart(2, "0");
  return `${String(Math.floor(seconds / SECONDS_PER_MINUTE))}:${rest}`;
}

function stripText(alert: StormAlert | undefined): string {
  if (alert === undefined) return "";
  if (alert.phase === "active") return STORM_TEXT;
  const side = alert.from === null ? "" : ` from the ${alert.from}`;
  return `${STORM_TEXT} in ${clock(alert.secondsLeft)}${side}`;
}

function liveAlert(schedules: readonly StormSchedule[], tick: number): StormAlert | undefined {
  const alerts = schedules.flatMap((schedule) => stormAlert(schedule, tick) ?? []);
  return alerts.find((alert) => alert.phase === "active") ?? alerts[0];
}

function stormedIds(snapshot: SnapshotMessage, player: number): Set<number> {
  const ids = new Set<number>();
  for (const event of snapshot.events) {
    if (event.type === "unitStormed" && event.owner === player && typeof event.id === "number") {
      ids.add(event.id);
    }
  }
  return ids;
}

export function createStormNotice(
  schedules: readonly StormSchedule[],
  player: number,
): StormNotice {
  return {
    observe(snapshot) {
      return {
        strip: stripText(liveAlert(schedules, snapshot.tick)),
        stormed: stormedIds(snapshot, player),
      };
    },
  };
}
