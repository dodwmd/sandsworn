import type { CueId } from "./audio";

const TICKS_PER_SECOND = 20;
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

export interface Point {
  readonly id: number;
  readonly x: number;
  readonly y: number;
}

export type StormAlert =
  | {
      readonly phase: "warning";
      readonly secondsLeft: number;
      readonly direction: CompassLabel;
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

/** Compass label of the storm's travel heading; x grows east, y grows south. */
function compassLabel(direction: StormTiming["unitDirection"]): CompassLabel {
  const sector = Math.round(Math.atan2(direction.x, -direction.y) / (Math.PI / 4));
  return COMPASS[(sector + SECTOR_COUNT) % SECTOR_COUNT] ?? "N";
}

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
    direction: compassLabel(schedule.unitDirection),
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
  return wyrms.flatMap((wyrm) => units.map((unit) => pairBetween(wyrm, unit)));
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
  const inRange = nearest !== null && nearest.distanceSquared < warnDistance ** 2;
  return inRange ? toAlert(nearest) : null;
}

function nearestPerWyrm(input: AlertInput): Pair[] {
  const nearest = input.wyrms.map((wyrm) => nearestPair(pairsFor([wyrm], input.ownUnits)));
  return nearest.filter((pair) => pair !== null);
}

function remainsSilenced(state: AlertState, pair: Pair, config: AlertConfig): boolean {
  const { warnDistance } = config;
  const rearmed = pair.distanceSquared > (warnDistance + REARM_MARGIN) ** 2;
  const inRange = pair.distanceSquared < warnDistance ** 2;
  return inRange || (state.silencedWyrms.has(pair.wyrm.id) && !rearmed);
}

function freshApproach(
  state: AlertState,
  pairs: readonly Pair[],
  config: AlertConfig,
): Pair | null {
  const entering = pairs.filter(
    (pair) =>
      pair.distanceSquared < config.warnDistance ** 2 && !state.silencedWyrms.has(pair.wyrm.id),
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
