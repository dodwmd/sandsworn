export const Order = {
  Idle: 0,
  Move: 1,
  Attack: 2,
  AttackMove: 3,
  Hold: 4,
  Pickup: 5,
  Drop: 6,
} as const;

export const Stepping = { Idle: 0, Moving: 1, ThenReplan: 2 } as const;

export function isMovingOrder(order: number): boolean {
  return order === Order.Move || order === Order.AttackMove;
}
