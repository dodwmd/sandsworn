import { TICKS_PER_SECOND } from "../shared/tickRate";
import type { CueId } from "./audio";
import type { AudioEvent } from "./audioEvents";
import {
  refreshWyrmBanner,
  wyrmAlertFor,
  wyrmSignals,
  type WyrmAlert,
  type WyrmBanner,
} from "./wyrmAlerts";

const SECTOR_COUNT = 8;
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;

type CompassLabel = (typeof COMPASS)[number];

export interface StormTiming {
  readonly startTick: number;
  readonly warningTicks: number;
  readonly durationTicks: number;
  readonly unitDirection: { readonly x: number; readonly y: number };
}

export type StormAlert =
  | {
      readonly phase: "warning";
      readonly secondsLeft: number;
      readonly from: CompassLabel | null;
      readonly cue: CueId;
    }
  | { readonly phase: "active"; readonly cue: CueId };

export type Alert = StormAlert | WyrmAlert;

export interface WyrmAlertRules {
  readonly bannerTicks: number;
  readonly minimapPingTicks: number;
}

export interface AlertConfig {
  readonly wyrmBannerTicks: number;
  readonly minimapPingTicks: number;
}

export function alertConfigFrom(rules: WyrmAlertRules): AlertConfig {
  return { wyrmBannerTicks: rules.bannerTicks, minimapPingTicks: rules.minimapPingTicks };
}

export interface AlertInput {
  readonly storm: StormTiming | null;
  readonly events: readonly AudioEvent[];
  readonly alertedCount: number;
}

export interface AlertState {
  readonly banner: WyrmBanner | null;
}

export const INITIAL_ALERT_STATE: AlertState = { banner: null };

const STORM_CUE: CueId = "storm-warning";
const ACTIVE_ALERT: StormAlert = { phase: "active", cue: STORM_CUE };

/** Side the front approaches from (opposite its travel heading); x grows east, y grows south. Null without a usable heading. */
function compassLabel(direction: StormTiming["unitDirection"]): CompassLabel | null {
  const { x, y } = direction;
  if (!Number.isFinite(x) || !Number.isFinite(y) || (x === 0 && y === 0)) return null;
  const sector = Math.round(Math.atan2(-x, y) / (Math.PI / 4));
  return COMPASS[(sector + SECTOR_COUNT) % SECTOR_COUNT] ?? null;
}

/** Mirrors StormPhase and stormPhase in src/sim/storm.ts, which is the source of truth (layer rules block importing it). */
type StormPhase = "idle" | "warning" | "active" | "done";

function phaseAt(schedule: StormTiming, tick: number): StormPhase {
  if (tick < schedule.startTick - schedule.warningTicks) return "idle";
  if (tick < schedule.startTick) return "warning";
  if (tick < schedule.startTick + schedule.durationTicks) return "active";
  return "done";
}

function activeAlertOrNone(phase: StormPhase): StormAlert | null {
  return phase === "active" ? ACTIVE_ALERT : null;
}

function warningAlert(schedule: StormTiming, tick: number): StormAlert {
  return {
    phase: "warning",
    secondsLeft: Math.ceil((schedule.startTick - tick) / TICKS_PER_SECOND),
    from: compassLabel(schedule.unitDirection),
    cue: STORM_CUE,
  };
}

export function stormAlert(schedule: StormTiming, tick: number): StormAlert | null {
  const phase = phaseAt(schedule, tick);
  return phase === "warning" ? warningAlert(schedule, tick) : activeAlertOrNone(phase);
}

function visibleAlerts(storm: StormAlert | null, wyrm: WyrmAlert | null): Alert[] {
  const alerts: Alert[] = [];
  if (storm !== null) alerts.push(storm);
  if (wyrm !== null) alerts.push(wyrm);
  return alerts;
}

export function advanceAlerts(
  state: AlertState,
  input: AlertInput,
  config: AlertConfig,
  tick: number,
): { state: AlertState; alerts: Alert[] } {
  const banner = refreshWyrmBanner(
    state.banner,
    wyrmSignals(input.events),
    config.wyrmBannerTicks,
    tick,
  );
  const storm = input.storm === null ? null : stormAlert(input.storm, tick);
  const wyrm = banner === null ? null : wyrmAlertFor(banner, input.alertedCount);
  return { state: { banner }, alerts: visibleAlerts(storm, wyrm) };
}
