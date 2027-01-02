import type { Dispose } from "./dom";

export interface SlotReserve {
  show(units: number, queueRows: number): void;
  close(): void;
  dispose: Dispose;
}

const UNITS = "--slot-units";
const QUEUE = "--slot-queue";
const HOLD = "data-hold";

function trackHover(
  panel: HTMLElement,
  signal: AbortSignal,
): { over: () => boolean; reset(): void } {
  let hovering = false;
  panel.addEventListener(
    "pointerenter",
    () => {
      hovering = true;
    },
    { signal },
  );
  panel.addEventListener(
    "pointerleave",
    () => {
      hovering = false;
    },
    { signal },
  );
  return {
    over: () => hovering,
    reset() {
      hovering = false;
    },
  };
}

export function createSlotReserve(slot: HTMLElement, panel: HTMLElement): SlotReserve {
  let holding: AbortController | undefined;
  const lifetime = new AbortController();
  const hover = trackHover(panel, lifetime.signal);
  const release = (): void => {
    holding?.abort();
    holding = undefined;
    hover.reset();
    slot.removeAttribute(HOLD);
    slot.style.removeProperty(UNITS);
    slot.style.removeProperty(QUEUE);
  };
  const holdWhilePointerStaysInside = (): void => {
    slot.setAttribute(HOLD, "");
    holding = new AbortController();
    window.addEventListener(
      "pointermove",
      (event) => {
        const box = slot.getBoundingClientRect();
        const inside =
          event.clientX >= box.left &&
          event.clientX <= box.right &&
          event.clientY >= box.top &&
          event.clientY <= box.bottom;
        if (!inside) release();
      },
      { signal: holding.signal },
    );
  };
  return {
    show(units, queueRows) {
      holding?.abort();
      holding = undefined;
      slot.removeAttribute(HOLD);
      slot.style.setProperty(UNITS, String(units));
      slot.style.setProperty(QUEUE, String(queueRows));
    },
    close() {
      if (holding) return;
      if (hover.over()) holdWhilePointerStaysInside();
      else release();
    },
    dispose() {
      lifetime.abort();
      release();
    },
  };
}
