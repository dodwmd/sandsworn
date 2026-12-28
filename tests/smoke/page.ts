import type { Cdp } from "./cdp.ts";

export const sleep = (ms: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

export async function evaluate(
  page: Cdp,
  expression: string,
  awaitPromise = false,
): Promise<unknown> {
  const reply = await page.send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise,
  });
  return (reply.result as { value?: unknown } | undefined)?.value;
}

function broadcast(
  scope: { __simWorkers?: { postMessage(m: unknown): void }[] },
  message: unknown,
): void {
  for (const worker of scope.__simWorkers ?? []) worker.postMessage(message);
}

export async function sendControl(page: Cdp, message: object): Promise<void> {
  await evaluate(page, `(${broadcast.toString()})(window, ${JSON.stringify(message)})`);
}
