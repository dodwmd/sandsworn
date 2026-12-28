import type { Cdp } from "./cdp.ts";

const READ_PANEL = `(() => {
  const panel = document.querySelector('#ui section[aria-label="Battle status"]');
  return panel ? panel.textContent : null;
})()`;
const EXPECTED_PANEL = /^Glint \d+Available \d+Power \d+ \/ \d+/;

export async function hudProblems(page: Cdp): Promise<string[]> {
  const reply = await page.send("Runtime.evaluate", {
    expression: READ_PANEL,
    returnByValue: true,
  });
  const text = (reply.result as { value?: string | null } | undefined)?.value;
  if (typeof text !== "string") return ["the battle mounted no HUD status panel"];
  return EXPECTED_PANEL.test(text) ? [] : [`the HUD panel reads "${text}" at battle start`];
}
