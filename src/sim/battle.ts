export const Outcome = { Running: 0, Victory: 1, Defeat: 2 } as const;

export const HOME_RADIUS = 12;

export interface BattleState {
  outcome: number;
  readonly seen: Uint8Array;
  /** Per seat, latched by a hit at its home: on its structure, or on or by a unit near its structures. Not hashed. */
  readonly engaged: Uint8Array;
}

export function createBattleState(playerCount: number): BattleState {
  return {
    outcome: Outcome.Running,
    seen: new Uint8Array(playerCount),
    engaged: new Uint8Array(playerCount),
  };
}

export function noteStructureOwner(battle: BattleState, owner: number): void {
  if (owner >= 0 && owner < battle.seen.length) battle.seen[owner] = 1;
}
