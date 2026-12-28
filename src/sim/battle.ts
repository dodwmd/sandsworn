export const Outcome = { Running: 0, Victory: 1, Defeat: 2 } as const;

export interface BattleState {
  outcome: number;
  readonly seen: Uint8Array;
}

export function createBattleState(playerCount: number): BattleState {
  return { outcome: Outcome.Running, seen: new Uint8Array(playerCount) };
}

export function noteStructureOwner(battle: BattleState, owner: number): void {
  if (owner >= 0 && owner < battle.seen.length) battle.seen[owner] = 1;
}
