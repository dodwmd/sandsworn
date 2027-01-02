import type { CueId } from "./audio";
import type { AudioEvent } from "./audioEvents";

type WyrmSeverity = "sighted" | "hunting";

export interface WyrmSignal {
  readonly severity: WyrmSeverity;
  readonly x: number | null;
  readonly y: number | null;
}

export interface WyrmAlert extends WyrmSignal {
  readonly kind: "wyrm";
  readonly alertedCount: number;
  readonly cue: CueId;
}

export interface WyrmBanner extends WyrmSignal {
  readonly expiresAtTick: number;
}

const SEVERITY_FOR_EVENT: ReadonlyMap<string, WyrmSeverity> = new Map([
  ["wyrmSign", "sighted"],
  ["wyrmWarning", "hunting"],
]);

const WYRM_CUE: CueId = "wyrm-warning";

const coordinate = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

function signalOf(event: AudioEvent): WyrmSignal | null {
  const severity = SEVERITY_FOR_EVENT.get(event.type);
  return severity === undefined
    ? null
    : { severity, x: coordinate(event.x), y: coordinate(event.y) };
}

export function wyrmSignals(events: readonly AudioEvent[]): WyrmSignal[] {
  return events.flatMap((event) => signalOf(event) ?? []);
}

const holdsHunt = (picked: WyrmSignal | null, next: WyrmSignal): boolean =>
  picked?.severity === "hunting" && next.severity === "sighted";

function strongest(signals: readonly WyrmSignal[]): WyrmSignal | null {
  return signals.reduce<WyrmSignal | null>(
    (picked, next) => (holdsHunt(picked, next) ? picked : next),
    null,
  );
}

function merged(live: WyrmBanner | null, signal: WyrmSignal, expiresAtTick: number): WyrmBanner {
  const severity = live?.severity === "hunting" ? "hunting" : signal.severity;
  return { ...signal, severity, expiresAtTick };
}

export function refreshWyrmBanner(
  banner: WyrmBanner | null,
  signals: readonly WyrmSignal[],
  bannerTicks: number,
  tick: number,
): WyrmBanner | null {
  const live = banner !== null && tick < banner.expiresAtTick ? banner : null;
  const signal = strongest(signals);
  return signal === null ? live : merged(live, signal, tick + bannerTicks);
}

export function wyrmAlertFor(banner: WyrmBanner, alertedCount: number): WyrmAlert {
  const { severity, x, y } = banner;
  return { kind: "wyrm", severity, x, y, alertedCount, cue: WYRM_CUE };
}

export function jumpTarget(alert: WyrmAlert): { x: number; y: number } | null {
  return alert.x === null || alert.y === null ? null : { x: alert.x, y: alert.y };
}
