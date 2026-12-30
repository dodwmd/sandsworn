import type { Cdp } from "./cdp.ts";
import { evaluate, sendControl } from "./page.ts";

const STRUCTURES_PANEL = `document.querySelector('#ui section[aria-label="Structures"]') !== null`;

export class BattleEndedError extends Error {
  constructor() {
    super("the battle HUD was gone during the slab stroke search (Defeat or an error screen)");
  }
}

export async function requireBattle(page: Cdp): Promise<void> {
  if ((await evaluate(page, STRUCTURES_PANEL)) !== true) throw new BattleEndedError();
}

export async function problemsOf(work: () => Promise<string[]>): Promise<string[]> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof BattleEndedError) return [error.message];
    throw error;
  }
}

export async function whilePaused<T>(page: Cdp, work: () => Promise<T>): Promise<T> {
  await sendControl(page, { type: "control", action: "pause" });
  try {
    return await work();
  } finally {
    await sendControl(page, { type: "control", action: "resume" });
  }
}
