import type { Dispose } from "./dom";
import { isTyping } from "./hotkeys";

export interface GroupKeyHandlers {
  assign(slot: number): void;
  recall(slot: number, doubleTap: boolean): void;
}

const DOUBLE_TAP_MS = 400;
const DIGIT_CODE = /^Digit([1-9])$/;

function slotOf(event: KeyboardEvent): number | undefined {
  const digit = DIGIT_CODE.exec(event.code)?.[1];
  return digit === undefined ? undefined : Number(digit);
}

export function bindGroupKeys(
  target: Window,
  handlers: GroupKeyHandlers,
  now: () => number = () => performance.now(),
): Dispose {
  const lifetime = new AbortController();
  let lastRecall = { slot: 0, at: Number.NEGATIVE_INFINITY };
  const recall = (slot: number): void => {
    const at = now();
    const doubleTap = lastRecall.slot === slot && at - lastRecall.at <= DOUBLE_TAP_MS;
    lastRecall = { slot, at };
    handlers.recall(slot, doubleTap);
  };
  target.addEventListener(
    "keydown",
    (event) => {
      const slot = slotOf(event);
      if (slot === undefined || event.repeat || isTyping(event.target)) return;
      if (event.ctrlKey && !event.shiftKey) {
        event.preventDefault();
        handlers.assign(slot);
      } else if (event.shiftKey && !event.ctrlKey) recall(slot);
    },
    { signal: lifetime.signal },
  );
  return () => {
    lifetime.abort();
  };
}
