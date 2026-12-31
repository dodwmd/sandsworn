import type { Cdp } from "./cdp.ts";
import { waitFor } from "./commandWire.ts";
import { evaluate } from "./page.ts";

const VISIBLE = 2;
const FIRST_SNAPSHOT_MS = 5000;

interface Scope {
  __simWorkers?: EventTarget[];
  __glintLast?: unknown;
  __glintLastWired?: boolean;
}

function install(scope: Scope): boolean {
  const worker = scope.__simWorkers?.[0];
  if (!worker) return false;
  if (scope.__glintLastWired) return true;
  scope.__glintLastWired = true;
  worker.addEventListener("message", (event) => {
    const data = (event as MessageEvent<{ type?: string }>).data;
    if (data.type === "snapshot") scope.__glintLast = data;
  });
  return true;
}

export async function recordLastSnapshot(page: Cdp): Promise<boolean> {
  if ((await evaluate(page, `(${install.toString()})(window)`)) !== true) return false;
  return waitFor(
    async () => (await evaluate(page, "window.__glintLast !== undefined")) === true,
    FIRST_SNAPSHOT_MS,
  );
}

export async function visibleTiles(page: Cdp): Promise<Set<number> | undefined> {
  const script = `(() => {
    const last = window.__glintLast;
    if (!last) return null;
    if (last.vis.length === 0) return "all";
    return Array.from(last.vis, (v, tile) => (v === ${String(VISIBLE)} ? tile : -1)).filter((t) => t >= 0);
  })()`;
  const seen = (await evaluate(page, script)) as number[] | string | null | undefined;
  return Array.isArray(seen) ? new Set(seen) : undefined;
}
