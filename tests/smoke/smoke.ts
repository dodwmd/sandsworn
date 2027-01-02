import { resolve } from "node:path";
import { closeAll, launch } from "./browser.ts";
import { connect, type Cdp } from "./cdp.ts";
import { runCapturingFailure, saveScreenshot, type PageHolder } from "./failureShot.ts";
import { economyProblems } from "./economy.ts";
import { fireProblems } from "./fire.ts";
import { loopBackProblems } from "./loopBack.ts";
import { startMiningProblems } from "./startMining.ts";
import { helpProblems } from "./help.ts";
import { glintMinedProblems } from "./glintMined.ts";
import { glintTipProblems } from "./glintTip.ts";
import { helpLayoutProblems } from "./helpLayout.ts";
import { groupsProblems } from "./groups.ts";
import { playJourney } from "./journey.ts";
import { hudProblems } from "./hud.ts";
import { orderKeyProblems } from "./orderKeys.ts";
import { outcomeProblems } from "./outcome.ts";
import { layoutProblems } from "./layout.ts";
import { objectiveLayoutProblems } from "./objectiveLayout.ts";
import { stormStripLayoutProblems } from "./stormStripLayout.ts";
import { placementProblems } from "./placement.ts";
import { producerProblems } from "./producer.ts";
import { cameraProblems } from "./input.ts";
import { ghostReasonProblems } from "./ghostReason.ts";
import { slabPaintProblems } from "./slabPaint.ts";
import { slabReachProblems } from "./slabReach.ts";
import { readabilityProblems } from "./readability.ts";
import { speedProblems } from "./speed.ts";
import { selectionProblems } from "./selection.ts";
import { rallyProblems } from "./rally.ts";
import { sellProblems } from "./sell.ts";
import { slabProblems } from "./slabs.ts";
import { serve } from "./staticServer.ts";
import { navigateWithProbe, readWorkerReport, workerProblems } from "./workerProbe.ts";

const SETTLE_MS = 3000;
const EXIT_SIGINT = 130;
const EXIT_SIGTERM = 143;

const sleep = (ms: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

async function evaluate(page: Cdp, expression: string): Promise<unknown> {
  const reply = await page.send("Runtime.evaluate", { expression, returnByValue: true });
  return (reply.result as { value?: unknown } | undefined)?.value;
}

async function findPage(port: number): Promise<string> {
  const targets = (await (await fetch(`http://127.0.0.1:${String(port)}/json/list`)).json()) as {
    type: string;
    webSocketDebuggerUrl: string;
  }[];
  const target = targets.find((t) => t.type === "page");
  if (!target) throw new Error("browser has no page target");
  return target.webSocketDebuggerUrl;
}

function collectProblems(page: Cdp): string[] {
  const problems: string[] = [];
  page.onEvent((method, params) => {
    if (method === "Runtime.exceptionThrown") {
      const details = params.exceptionDetails as {
        text: string;
        exception?: { description?: string };
      };
      problems.push(`page error: ${details.exception?.description ?? details.text}`);
    }
    if (method === "Runtime.consoleAPICalled" && params.type === "error") {
      problems.push("console.error was called");
    }
  });
  return problems;
}

async function playThrough(page: Cdp, url: string): Promise<string | undefined> {
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await navigateWithProbe(page, url);
  await playJourney(page);
  await sleep(SETTLE_MS);
  const alert = await evaluate(
    page,
    `document.querySelector('#ui [role="alert"]')?.textContent ?? null`,
  );
  return typeof alert === "string" ? `error screen: ${alert}` : undefined;
}

const sites: { close(): void }[] = [];

let releasing: Promise<void> | undefined;
let interruptedWith: number | undefined;

async function release(): Promise<void> {
  await closeAll();
  for (const site of sites.splice(0)) site.close();
}

function releaseEverything(): Promise<void> {
  releasing ??= release();
  return releasing;
}

function releaseThenExit(code: number): void {
  interruptedWith ??= code;
  void releaseEverything().finally(() => {
    process.exit(interruptedWith);
  });
}

function releaseOnInterrupt(): void {
  process.on("SIGINT", () => {
    releaseThenExit(EXIT_SIGINT);
  });
  process.on("SIGTERM", () => {
    releaseThenExit(EXIT_SIGTERM);
  });
  for (const event of ["uncaughtException", "unhandledRejection"] as const) {
    process.on(event, (reason: unknown) => {
      process.stderr.write(`smoke aborted: ${String(reason)}\n`);
      releaseThenExit(1);
    });
  }
}

async function inspect(holder: PageHolder, url: string): Promise<string[]> {
  const browser = await launch(process.env.CHROMIUM ?? "chromium");
  const page = await connect(await findPage(browser.port));
  holder.page = page;
  const problems = collectProblems(page);
  const shotPath = process.env.SMOKE_SCREENSHOT;
  const screen = await playThrough(page, url);
  if (screen) {
    problems.push(screen);
    if (shotPath) await saveScreenshot(page, shotPath);
  } else {
    problems.push(...workerProblems(await readWorkerReport(page)));
    problems.push(...(await readabilityProblems(page)));
    problems.push(...(await speedProblems(page)));
    problems.push(...(await hudProblems(page)));
    problems.push(...(await startMiningProblems(page)));
    problems.push(...(await loopBackProblems(page)));
    problems.push(
      ...(await economyProblems(page, { screenshotPath: process.env.SMOKE_ECONOMY_SCREENSHOT })),
    );
    problems.push(...(await placementProblems(page)));
    problems.push(...(await selectionProblems(page)));
    problems.push(...(await slabProblems(page)));
    problems.push(...(await slabReachProblems(page)));
    problems.push(...(await slabPaintProblems(page)));
    problems.push(...(await ghostReasonProblems(page)));
    problems.push(...(await sellProblems(page)));
    problems.push(...(await rallyProblems(page)));
    problems.push(...(await fireProblems(page)));
    problems.push(...(await groupsProblems(page)));
    problems.push(...(await orderKeyProblems(page)));
    problems.push(...(await cameraProblems(page)));
    problems.push(...(await producerProblems(page)));
    problems.push(...(await layoutProblems(page)));
    problems.push(...(await glintTipProblems(page)));
    problems.push(...(await helpProblems(page)));
    problems.push(...(await helpLayoutProblems(page)));
    problems.push(...(await objectiveLayoutProblems(page)));
    problems.push(...(await stormStripLayoutProblems(page)));
    problems.push(...(await outcomeProblems(page)));
    if (shotPath && problems.length > 0) await saveScreenshot(page, shotPath);
    const earlier = problems.length;
    problems.push(...(await glintMinedProblems(page)));
    if (shotPath && earlier === 0) await saveScreenshot(page, shotPath);
  }
  page.close();
  return problems;
}

const note = (line: string): void => {
  process.stderr.write(`${line}\n`);
};

async function run(): Promise<string[]> {
  const root = process.env.SMOKE_SITE_DIR ?? resolve(import.meta.dirname, "../../dist");
  const site = await serve(root);
  sites.push(site);
  const url = `${site.url}${process.env.SMOKE_SITE_PATH ?? ""}`;
  try {
    return await runCapturingFailure((holder) => inspect(holder, url), {
      path: process.env.SMOKE_SCREENSHOT,
      log: note,
      interrupted: () => interruptedWith !== undefined,
    });
  } finally {
    await releaseEverything();
  }
}

releaseOnInterrupt();
const problems = await run().catch((error: unknown) => [
  `smoke could not run: ${error instanceof Error ? error.message : String(error)}`,
]);
if (interruptedWith === undefined) {
  if (problems.length > 0) {
    process.stderr.write(`smoke FAILED\n${problems.join("\n")}\n`);
    process.exit(1);
  }
  process.stdout.write(
    "smoke passed: title -> house -> briefing -> battle rendered, the starting harvesters stayed idle with no order and the HUD hinted to right-click glint, a real box select and right click on glint made them mine, unload and head back to the field and the HUD supplies rose, the canvas was drawn, the player's base was framed in the player colour with no enemy colour and the minimap showed terrain, markers and the camera outline, the Pause, 1x and 2x buttons stopped, ran and doubled the sim ticks, pan key, wheel zoom, drag box and minimap click moved the view, the HUD panel read its starting glint and kept every cancel button clickable beside the production menu, a Power Plant was built from the structure list, its list item turned green and pulsed and a toast named it, B focused it from outside the list and R started placing it so a click on the ghost placed it, C started concrete and slabs were laid beside the base and a second Power Plant was placed on a block of the new slabs, a 12 px grid of real clicks at 1920x1080 selected a Power Plant, a real click selected each Power Plant, the Sell button and then two quick Delete presses each sold one so a single structureSold event arrived whose refund equals the refund shown in the panel and the spot could no longer be selected, a Barracks was built and selected and a real right click on ground sent a setRally and no unit move so the panel read its rally cell and a rally flag was drawn, another structure drew no flag and the Clear rally button sent clearRally and removed the flag, at 1280x434 with a structure selected the Battle status, the queued item's cancel button and the structure panel stayed reachable, a press-drag-release planned over free rock sent placeSlab commands for several tiles with a cost readout beside the cursor, a press and one fast move planned the same way sent them for several tiles from the pressed one, an unbuildable slab tile named its reason there, a stroke over the sidebar sent placeSlab only for what was under the cursor on the map, the label stayed clear of the HUD, the Power Plant ghost named why a tile was refused (needs concrete, blocked by a structure) and Escape kept the Ready plant, F1 opened the how-to-play overlay and every help key and action cell was wide enough and unclipped at 1280x577, 1280x720 and 1920x1080, a real box select drew selection rings and the selection panel, a real right click on glint put a harvest order for exactly the selected harvesters on a glint cell onto the worker wire, a real right click on the refinery put returnCargo for exactly those harvesters there, a real right click on ground moved the harvesters and left them idle where they stopped, real H held the selected units, a held harvester was found with the period key and its panel read Holding position, F then a left click sent attackMove for those units once, a right click and X raised no error screen, Ctrl+1 assigned and Shift+1 recalled a control group, Shift+2 twice centred the view and left the speed at 1x, a selected unit that died and whose id was reused left the selection, a double click selected more units of only the clicked unit type and L with nothing built did nothing, a Barracks was built and placed, selecting it listed only the Rifle Squad with a Queue full reason once five were queued, three panel clicks queued three squads that showed progress, a cancel click removed one, the others were built and appeared, U then Enter queued by keyboard and a shift click filled the queue, the producer panel stayed reachable by scrolling inside it at 1280x434, 1280x450, 1280x510, 1280x577, 1280x720 and 1920x1080 while the top region of the side column never scrolled and kept its Battle status and at least one (two at 520 px and taller) Structures list rows under the pointer, also with a structure queued, a structure that trains nothing listed no units and selling the Barracks with a real click at 1280x434 sent exactly one sell, closed its panel and a second click at the Sell place sent nothing else, a real hover over glint showed its tip with that tile's amount, a glint tile the sim reported at 0 was drawn as sand on the ground and the minimap, and the tip stayed hidden over the HUD, fogged ground and a drag and clear of the HUD boxes at a few probes beside each, a unitFired event drew a tracer and an impact flash on the canvas that then faded, the objective line read its text and took no pointer hits at 520, 800 and 1280 px wide without covering the side column or a toast, the top-left lane held the forced ready toast, under-attack banner, glass storm strip and the objective box with no two overlapping and none over the side column, minimap, speed buttons or help button at 500x434, 520x577, 800x600, 1280x434, 1280x577, 1280x720 and 1920x1080, and a defeat snapshot from the sim worker showed the Defeat screen with Retry and Quit to title\n",
  );
}
