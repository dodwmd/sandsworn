export interface PingSite {
  readonly x: number | null;
  readonly y: number | null;
}

export interface MinimapPing {
  readonly x: number;
  readonly y: number;
  readonly expiresAtTick: number;
}

const sameCell = (a: MinimapPing, b: MinimapPing): boolean =>
  Math.floor(a.x) === Math.floor(b.x) && Math.floor(a.y) === Math.floor(b.y);

function pingFor(site: PingSite, expiresAtTick: number): MinimapPing | null {
  const { x, y } = site;
  return x === null || y === null ? null : { x, y, expiresAtTick };
}

function latestPerCell(pings: readonly MinimapPing[]): MinimapPing[] {
  return pings.filter((ping, i) => !pings.slice(i + 1).some((later) => sameCell(later, ping)));
}

export function advancePings(
  pings: readonly MinimapPing[],
  sites: readonly PingSite[],
  pingTicks: number,
  tick: number,
): MinimapPing[] {
  const fresh = latestPerCell(sites.flatMap((site) => pingFor(site, tick + pingTicks) ?? []));
  const live = pings.filter(
    (ping) => tick < ping.expiresAtTick && !fresh.some((next) => sameCell(next, ping)),
  );
  return [...live, ...fresh];
}
