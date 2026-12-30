import type { Cdp } from "./cdp.ts";
import { pressKey } from "./keys.ts";
import { evaluate } from "./page.ts";

const KEY_B = 66;
const KEY_R = 82;
const READY_CLASS = "ui-production-ready";

const READ_CUE = `(() => {
  const panel = document.querySelector('#ui section[aria-label="Structures"]');
  const power = [...panel.querySelectorAll("button")].find((b) => b.textContent.startsWith("Power Plant"));
  const notice = document.querySelector("#ui .ui-toast");
  return {
    marked: power.classList.contains(${JSON.stringify(READY_CLASS)}),
    animation: getComputedStyle(power).animationName,
    notice: notice && !notice.hidden ? notice.textContent : null,
    focusedPower: document.activeElement === power,
  };
})()`;

interface CueState {
  marked: boolean;
  animation: string;
  notice: string | null;
  focusedPower: boolean;
}

export const pressPlaceReadyKey = (page: Cdp): Promise<void> => pressKey(page, "r", "KeyR", KEY_R);

function markProblems(state: CueState | undefined): string[] {
  const problems: string[] = [];
  if (!state?.marked) problems.push("the ready Power Plant is not marked in the build list");
  if (state?.animation !== "ui-ready-pulse") {
    problems.push(`the ready Power Plant does not pulse (animation ${String(state?.animation)})`);
  }
  return problems;
}

function noticeProblems(state: CueState | undefined): string[] {
  const named = state?.notice === "Power Plant ready: click to place";
  return named ? [] : [`no ready notice named the Power Plant (saw ${String(state?.notice)})`];
}

export async function readyCueProblems(page: Cdp): Promise<string[]> {
  const before = (await evaluate(page, READ_CUE)) as CueState | undefined;
  await evaluate(page, "document.activeElement?.blur()");
  await pressKey(page, "b", "KeyB", KEY_B);
  const after = (await evaluate(page, READ_CUE)) as CueState | undefined;
  const focus = after?.focusedPower ? [] : ["B did not focus the ready Power Plant"];
  return [...markProblems(before), ...noticeProblems(before), ...focus];
}
