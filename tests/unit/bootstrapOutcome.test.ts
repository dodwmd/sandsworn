// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadGameData } from "../../src/data/loader";
import { bootstrap, type Bootstrap } from "../../src/game/bootstrap";
import { rawGameContent } from "../../src/data/content";
import { loadProgress } from "../../src/game/progress";
import type { SnapshotMessage } from "../../src/game/protocol";
import { stubCanvasContext } from "./support/controlsHooks";
import { engineHarness, type EngineHarness } from "./support/engineHarness";
import { transportFactory } from "./support/fakeWorkerTransport";
import { snapshotOfRows } from "./support/snapshotFixtures";

let root: HTMLElement;
let harness: EngineHarness;
let started: Bootstrap;
let workers: ReturnType<typeof transportFactory>;

function click(label: string): void {
  const match = [...root.querySelectorAll("button")].find((b) => b.textContent === label);
  if (!match) throw new Error(`no button ${label}`);
  match.click();
}

function winTitle(): string {
  const beat = [...loadGameData(rawGameContent).story.values()].find(
    (b) => b.kind === "debrief-win" && b.levelId === "level-01" && b.factionId === "meridian",
  );
  if (!beat) throw new Error("no win beat");
  return beat.title;
}

function outcomeSnapshot(type: "victory" | "defeat"): SnapshotMessage {
  return { ...snapshotOfRows(1, []), events: [{ type, player: 0 }] };
}

function enterBattle(): void {
  for (const label of ["Start", "Play The Meridian Combine", "Continue"]) click(label);
}

beforeEach(() => {
  stubCanvasContext();
  document.body.replaceChildren();
  root = document.createElement("div");
  const canvas = document.createElement("canvas");
  document.body.append(canvas, root);
  harness = engineHarness();
  workers = transportFactory();
  localStorage.clear();
  started = bootstrap({
    canvas,
    root,
    raw: rawGameContent,
    createEngine: () => harness.engine,
    createTransport: workers.create,
  });
  enterBattle();
});

afterEach(() => {
  started.dispose();
});

describe("battle outcome from the sim", () => {
  it("shows the defeat screen and frees the old battle", () => {
    workers.created[0].deliver(outcomeSnapshot("defeat"));
    expect(root.textContent).toContain("Defeat");
    expect(root.querySelectorAll(".ui-hud")).toHaveLength(0);
    expect(harness.engine.scenes).toHaveLength(0);
    expect(workers.created[0].closed).toBe(1);
    click("Retry");
    expect(workers.created).toHaveLength(2);
    expect(harness.engine.scenes).toHaveLength(1);
  });

  it("shows the victory screen, saves progress and plays again on a fresh worker", () => {
    workers.created[0].deliver(outcomeSnapshot("victory"));
    expect(root.textContent).toContain(winTitle());
    expect(loadProgress().completedLevels["level-01"]).toEqual(["meridian"]);
    click("Play again");
    expect(workers.created.map((w) => w.closed)).toEqual([1, 0]);
    expect(workers.created[1].posted).toEqual(workers.created[0].posted);
    expect(harness.engine.scenes).toHaveLength(1);
  });

  it("shows the result once and ignores a second outcome from the same battle", () => {
    workers.created[0].deliver(outcomeSnapshot("defeat"));
    workers.created[0].deliver(outcomeSnapshot("victory"));
    workers.created[0].deliver(outcomeSnapshot("defeat"));
    expect(root.textContent).toContain("Defeat");
    expect(root.querySelectorAll("button")).toHaveLength(2);
    expect(loadProgress().completedLevels).toEqual({});
    expect(workers.created).toHaveLength(1);
  });

  it("retries a lost battle with the same level, houses and seed", () => {
    workers.created[0].deliver(outcomeSnapshot("defeat"));
    click("Retry");
    expect(workers.created[1].posted).toEqual(workers.created[0].posted);
    expect(JSON.stringify(workers.created[1].posted)).toContain('"seed":1');
  });

  it("quits a lost battle to the title", () => {
    workers.created[0].deliver(outcomeSnapshot("defeat"));
    click("Quit to title");
    expect(root.textContent).toContain("Sandsworn");
    expect(workers.created[0].closed).toBe(1);
  });
});
