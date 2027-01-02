import type { CueId } from "./audio";

type WyrmSeverity = "sighted" | "hunting";

export interface WyrmAlert {
  readonly kind: "wyrm";
  readonly severity: WyrmSeverity;
  readonly x: number | null;
  readonly y: number | null;
  readonly alertedCount: number;
  readonly cue: CueId;
}

export interface WyrmEvent {
  readonly type: string;
  readonly x?: number;
  readonly y?: number;
}

export interface WyrmBanner {
  readonly severity: WyrmSeverity;
  readonly x: number | null;
  readonly y: number | null;
  readonly expiresAtTick: number;
}

const SEVERITY_FOR_EVENT: Readonly<Record<string, WyrmSeverity>> = {
  wyrmSign: "sighted",
  wyrmWarning: "hunting",
};

const WYRM_CUE: CueId = "wyrm-warning";

const severityOf = (event: WyrmEvent): WyrmSeverity | undefined =>
  Object.hasOwn(SEVERITY_FOR_EVENT, event.type) ? SEVERITY_FOR_EVENT[event.type] : undefined;

const coordinate = (value: number | undefined): number | null =>
  value !== undefined && Number.isFinite(value) ? value : null;

function bannerFor(event: WyrmEvent, severity: WyrmSeverity, expiresAtTick: number): WyrmBanner {
  return { severity, x: coordinate(event.x), y: coordinate(event.y), expiresAtTick };
}

function keepsHunting(current: WyrmBanner | null, next: WyrmBanner): boolean {
  return current?.severity === "hunting" && next.severity === "sighted";
}

function pickBanner(events: readonly WyrmEvent[], expiresAtTick: number): WyrmBanner | null {
  let picked: WyrmBanner | null = null;
  for (const event of events) {
    const severity = severityOf(event);
    if (severity === undefined) continue;
    const next = bannerFor(event, severity, expiresAtTick);
    picked = keepsHunting(picked, next) ? picked : next;
  }
  return picked;
}

export function refreshWyrmBanner(
  banner: WyrmBanner | null,
  events: readonly WyrmEvent[],
  bannerTicks: number,
  tick: number,
): WyrmBanner | null {
  const live = banner !== null && tick < banner.expiresAtTick ? banner : null;
  return pickBanner(events, tick + bannerTicks) ?? live;
}

export function wyrmAlertFor(banner: WyrmBanner, alertedCount: number): WyrmAlert {
  const { severity, x, y } = banner;
  return { kind: "wyrm", severity, x, y, alertedCount, cue: WYRM_CUE };
}

export function jumpTarget(alert: WyrmAlert): { x: number; y: number } | null {
  return alert.x === null || alert.y === null ? null : { x: alert.x, y: alert.y };
}
