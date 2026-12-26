export const HIDDEN = 0 as const;
export const EXPLORED = 1 as const;
export const VISIBLE = 2 as const;

export type FogState = typeof HIDDEN | typeof EXPLORED | typeof VISIBLE;
