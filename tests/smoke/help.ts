import type { Cdp } from "./cdp.ts";

const SETTLE_MS = 300;
const KEY_F1 = 112;
const READ_DIALOG = `(() => {
  const dialog = document.querySelector('#ui [role="dialog"]');
  if (!dialog) return null;
  const box = dialog.getBoundingClientRect();
  return { hidden: dialog.hidden, visible: box.width > 0 && box.height > 0, text: dialog.textContent };
})()`;

interface DialogState {
  hidden: boolean;
  visible: boolean;
  text: string;
}

const sleep = (ms: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

async function readDialog(page: Cdp): Promise<DialogState | null> {
  const reply = await page.send("Runtime.evaluate", {
    expression: READ_DIALOG,
    returnByValue: true,
  });
  return (reply.result as { value?: DialogState | null } | undefined)?.value ?? null;
}

async function pressHelpKey(page: Cdp): Promise<void> {
  const base = { code: "F1", key: "F1", windowsVirtualKeyCode: KEY_F1 };
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...base });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
  await sleep(SETTLE_MS);
}

export async function helpProblems(page: Cdp): Promise<string[]> {
  const closed = await readDialog(page);
  if (!closed) return ["the battle mounted no how-to-play overlay"];
  if (!closed.hidden) return ["the how-to-play overlay starts open"];
  await pressHelpKey(page);
  const open = await readDialog(page);
  if (!open?.visible) return ["F1 did not show the how-to-play overlay"];
  return open.text.includes("Box select") ? [] : ["the how-to-play overlay lists no controls"];
}
