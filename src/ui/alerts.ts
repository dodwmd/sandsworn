import type { CueId } from "./audio";
import { SIM_STEPS_PER_SECOND } from "../shared/simStep";

const REARM_MARGIN = 2;
const SECTOR_COUNT = 8;
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;

type CompassLabel = (typeof COMPASS)[number];

export interface StormTiming {
  readonly startTick: number;
  readonly warningTicks: number;
  readonly durationTicks: number;
  readonly unitDirection: { readonly x: number; readonly y: number };
}

/** Coordinates are in cells (not 16.16 fixed point). */
export interface Point {
  readonly id: number;
  readonly x: number;
  readonly y: number;
}

export type StormAlert =
  | {
      readonly phase: "warning";
      readonly secondsLeft: number;
      readonly from: CompassLabel | null;
      readonly cue: CueId;
    }
  | { readonly phase: "active"; readonly cue: CueId };

export interface WyrmAlert {
  readonly wyrmId: number;
  readonly unitId: number;
  readonly distance: number;
  readonly cue: CueId;
}

export type Alert = StormAlert | WyrmAlert;

export interface AlertConfig {
  /** In cells; a value that is not positive and finite disables wyrm warnings. */
  readonly warnDistance: number;
  readonly wyrmBannerTicks: number;
}

/** Product decision pending: the spec gives no wyrm warning distance or banner lifetime. */
export const DEFAULT_ALERT_CONFIG: AlertConfig = { warnDistance: 12, wyrmBannerTicks: 100 };

export interface AlertInput {
  readonly storm: StormTiming | null;
  readonly wyrms: readonly Point[];
  readonly ownUnits: readonly Point[];
}

interface Banner {
  readonly alert: WyrmAlert;
  readonly expiresAtTick: number;
}

export interface AlertState {
  readonly silencedWyrms: ReadonlySet<number>;
  readonly banner: Banner | null;
}

export const INITIAL_ALERT_STATE: AlertState = { silencedWyrms: new Set(), banner: null };

interface Pair {
  readonly wyrm: Point;
  readonly unit: Point;
  readonly distanceSquared: number;
}

const STORM_CUE: CueId = "storm-warning";
const WYRM_CUE: CueId = "wyrm-warning";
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
    secondsLeft: Math.ceil((schedule.startTick - tick) / SIM_STEPS_PER_SECOND),
    from: compassLabel(schedule.unitDirection),
    cue: STORM_CUE,
  };
}

export function stormAlert(schedule: StormTiming, tick: number): StormAlert | null {
  const phase = phaseAt(schedule, tick);
  return phase === "warning" ? warningAlert(schedule, tick) : activeAlertOrNone(phase);
}

function pairBetween(wyrm: Point, unit: Point): Pair {
  const dx = wyrm.x - unit.x;
  const dy = wyrm.y - unit.y;
  return { wyrm, unit, distanceSquared: dx * dx + dy * dy };
}

function comparePairs(a: Pair, b: Pair): number {
  return a.distanceSquared - b.distanceSquared || a.wyrm.id - b.wyrm.id || a.unit.id - b.unit.id;
}

function nearestPair(pairs: readonly Pair[]): Pair | null {
  return pairs.reduce<Pair | null>(
    (best, pair) => (best === null || comparePairs(pair, best) < 0 ? pair : best),
    null,
  );
}

function pairsFor(wyrms: readonly Point[], units: readonly Point[]): Pair[] {
  return wyrms
    .flatMap((wyrm) => units.map((unit) => pairBetween(wyrm, unit)))
    .filter((pair) => Number.isFinite(pair.distanceSquared));
}

function withinWarn(pair: Pair, warnDistance: number): boolean {
  const valid = Number.isFinite(warnDistance) && warnDistance > 0;
  return valid && pair.distanceSquared < warnDistance ** 2;
}

function toAlert(pair: Pair): WyrmAlert {
  return {
    wyrmId: pair.wyrm.id,
    unitId: pair.unit.id,
    distance: Math.sqrt(pair.distanceSquared),
    cue: WYRM_CUE,
  };
}

export function wyrmAlert(
  wyrms: readonly Point[],
  ownUnits: readonly Point[],
  warnDistance: number,
): WyrmAlert | null {
  const nearest = nearestPair(pairsFor(wyrms, ownUnits));
  const inRange = nearest !== null && withinWarn(nearest, warnDistance);
  return inRange ? toAlert(nearest) : null;
}

function nearestPerWyrm(input: AlertInput): Pair[] {
  const nearest = input.wyrms.map((wyrm) => nearestPair(pairsFor([wyrm], input.ownUnits)));
  return nearest.filter((pair) => pair !== null);
}

function remainsSilenced(state: AlertState, pair: Pair, config: AlertConfig): boolean {
  const { warnDistance } = config;
  const rearmed = pair.distanceSquared > (warnDistance + REARM_MARGIN) ** 2;
  const inRange = withinWarn(pair, warnDistance);
  return inRange || (state.silencedWyrms.has(pair.wyrm.id) && !rearmed);
}

function freshApproach(
  state: AlertState,
  pairs: readonly Pair[],
  config: AlertConfig,
): Pair | null {
  const entering = pairs.filter(
    (pair) => withinWarn(pair, config.warnDistance) && !state.silencedWyrms.has(pair.wyrm.id),
  );
  return nearestPair(entering);
}

function liveBanner(banner: Banner | null, tick: number): Banner | null {
  return banner !== null && tick < banner.expiresAtTick ? banner : null;
}

function newBanner(fresh: Pair, config: AlertConfig, tick: number): Banner {
  return { alert: toAlert(fresh), expiresAtTick: tick + config.wyrmBannerTicks };
}

function nextBanner(
  state: AlertState,
  fresh: Pair | null,
  config: AlertConfig,
  tick: number,
): Banner | null {
  return fresh === null ? liveBanner(state.banner, tick) : newBanner(fresh, config, tick);
}

function visibleAlerts(storm: StormAlert | null, banner: Banner | null): Alert[] {
  const alerts: Alert[] = [];
  if (storm !== null) alerts.push(storm);
  if (banner !== null) alerts.push(banner.alert);
  return alerts;
}

export function advanceAlerts(
  state: AlertState,
  input: AlertInput,
  config: AlertConfig,
  tick: number,
): { state: AlertState; alerts: Alert[] } {
  const pairs = nearestPerWyrm(input);
  const banner = nextBanner(state, freshApproach(state, pairs, config), config, tick);
  const silencedWyrms = new Set(
    pairs.filter((pair) => remainsSilenced(state, pair, config)).map((pair) => pair.wyrm.id),
  );
  const storm = input.storm === null ? null : stormAlert(input.storm, tick);
  return { state: { silencedWyrms, banner }, alerts: visibleAlerts(storm, banner) };
}
