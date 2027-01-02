import type { SnapshotMessage } from "../../src/game/protocol.ts";
import type { Cdp } from "./cdp.ts";

const SETTLE_MS = 500;
function defeatSnapshot(): SnapshotMessage {
  return {
    type: "snapshot",
    tick: 2147483647,
    entities: {
      id: new Uint32Array(0),
      x: new Float32Array(0),
      y: new Float32Array(0),
      hp: new Int32Array(0),
      owner: new Uint8Array(0),
      def: new Uint16Array(0),
      kind: new Uint8Array(0),
      order: new Uint8Array(0),
      state: new Uint8Array(0),
      cargo: new Int32Array(0),
      carriedBy: new Int32Array(0),
    },
    events: [{ type: "defeat", player: 0 }],
    vis: new Uint8Array(0),
    glint: new Int32Array(0),
    disturbance: { x: new Uint16Array(0), y: new Uint16Array(0), remaining: new Uint16Array(0) },
    slabs: new Int32Array(0),
    hud: {
      supplies: 0,
      committed: 0,
      powerProduced: 0,
      powerUsed: 0,
      queue: [],
      rallies: [],
      repairs: [],
      queuedLegs: {
        unit: new Int32Array(0),
        x: new Int32Array(0),
        y: new Int32Array(0),
        target: new Int32Array(0),
      },
    },
  };
}

function deliver(scope: { __simWorkers?: EventTarget[] }, snapshot: SnapshotMessage): boolean {
  const worker = scope.__simWorkers?.[0];
  if (!worker) return false;
  worker.dispatchEvent(new MessageEvent("message", { data: snapshot }));
  return true;
}

const INJECT_DEFEAT = `(${deliver.toString()})(window, (${defeatSnapshot.toString()})())`;
const READ_SCREEN = `(() => {
  const last = [...document.querySelectorAll("#ui button")].at(-1);
  last?.scrollIntoView();
  const box = last?.getBoundingClientRect();
  return {
  reachable: box !== undefined && box.top >= 0 && box.bottom <= window.innerHeight,
  labels: [...document.querySelectorAll("#ui button")].map((b) => b.textContent),
  outcome: document.querySelector("#ui .ui-outcome")?.textContent ?? null,
  hud: document.querySelector("#ui .ui-hud") !== null,
  };
})()`;

interface ScreenState {
  reachable: boolean;
  labels: string[];
  outcome: string | null;
  hud: boolean;
}

const sleep = (ms: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

async function evaluate<T>(page: Cdp, expression: string): Promise<T | undefined> {
  const reply = await page.send("Runtime.evaluate", { expression, returnByValue: true });
  return (reply.result as { value?: T } | undefined)?.value;
}

export async function outcomeProblems(page: Cdp): Promise<string[]> {
  if ((await evaluate<boolean>(page, INJECT_DEFEAT)) !== true) {
    return ["no sim worker to deliver a defeat snapshot from"];
  }
  await sleep(SETTLE_MS);
  const screen = await evaluate<ScreenState>(page, READ_SCREEN);
  if (screen?.outcome !== "Defeat") return ["a defeat snapshot did not show the Defeat screen"];
  if (screen.hud) return ["the battle HUD stayed mounted behind the Defeat screen"];
  if (!screen.reachable) return ["the last Defeat screen button is outside the viewport"];
  const offered = screen.labels.join(", ");
  return offered === "Retry, Quit to title" ? [] : [`the Defeat screen offered: ${offered}`];
}
