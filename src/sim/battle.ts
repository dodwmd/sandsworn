export const Outcome = { Running: 0, Victory: 1, Defeat: 2 } as const;

export const DEFAULT_HOME_RADIUS = 12;

export interface BattleState {
  outcome: number;
  readonly seen: Uint8Array;
  /** Per seat, latched when another seat damages its structure or a unit near its structures. */
  readonly engaged: Uint8Array;
  /** Tiles, Chebyshev, around a seat's structures that count as its home; level data sets it. */
  homeRadius: number;
}

export function createBattleState(
  playerCount: number,
  homeRadius = DEFAULT_HOME_RADIUS,
): BattleState {
  return {
    outcome: Outcome.Running,
    seen: new Uint8Array(playerCount),
    engaged: new Uint8Array(playerCount),
    homeRadius,
  };
}

export function noteStructureOwner(battle: BattleState, owner: number): void {
  if (owner >= 0 && owner < battle.seen.length) battle.seen[owner] = 1;
}
