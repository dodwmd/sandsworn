import type { Cdp } from "./cdp.ts";
import { evaluate } from "./page.ts";

const STRUCTURES_PANEL = `document.querySelector('#ui section[aria-label="Structures"]') !== null`;

class BattleEndedError extends Error {
  constructor() {
    super("the battle HUD was gone during the slab stroke search (Defeat or an error screen)");
  }
}

export async function requireBattle(page: Cdp): Promise<void> {
  if ((await evaluate(page, STRUCTURES_PANEL)) !== true) throw new BattleEndedError();
}

export async function keepingProblems(
  found: string[],
  work: () => Promise<void>,
): Promise<string[]> {
  try {
    await work();
  } catch (error) {
    if (!(error instanceof BattleEndedError)) throw error;
    found.push(error.message);
  }
  return found;
}
