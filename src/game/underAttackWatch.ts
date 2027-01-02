import { advancePings, type MinimapPing } from "../ui/minimapPing";
import { NOTICE_TICKS } from "./heldNotice";
import type { SnapshotMessage } from "./protocol";

export interface UnderAttack {
  readonly text: string;
  readonly target: { readonly x: number; readonly y: number } | null;
  readonly pings: readonly MinimapPing[];
}

export interface UnderAttackWatch {
  observe(snapshot: SnapshotMessage): UnderAttack;
}

interface Strike {
  readonly x: number;
  readonly y: number;
  readonly structure: boolean;
}

const isTile = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

function strikesOn(snapshot: SnapshotMessage, player: number): Strike[] {
  return snapshot.events.flatMap((event) => {
    const { x, y } = event;
    const own = event.type === "assetAttacked" && event.owner === player;
    return own && isTile(x) && isTile(y) ? [{ x, y, structure: event.structure === true }] : [];
  });
}

const textOf = (strike: Strike): string =>
  strike.structure ? "Base under attack" : "Unit under attack";

export function createUnderAttackWatch(player: number, pingTicks: number): UnderAttackWatch {
  let held: { strike: Strike; shownAt: number } | undefined;
  let pings: MinimapPing[] = [];
  return {
    observe(snapshot) {
      const strikes = strikesOn(snapshot, player);
      const latest = strikes.at(-1);
      if (latest) held = { strike: latest, shownAt: snapshot.tick };
      else if (held && snapshot.tick - held.shownAt >= NOTICE_TICKS) held = undefined;
      pings = advancePings(pings, strikes, pingTicks, snapshot.tick);
      const strike = held?.strike;
      return {
        text: strike ? textOf(strike) : "",
        target: strike ? { x: strike.x, y: strike.y } : null,
        pings,
      };
    },
  };
}
