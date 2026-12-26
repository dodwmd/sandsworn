// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadGameData } from "../../src/data/loader";
import { createBattleHost } from "../../src/game/battleHost";
import { rawGameContent } from "../../src/data/content";
import { engineHarness } from "./support/engineHarness";

const data = loadGameData(rawGameContent);
const harness = engineHarness();

afterEach(() => {
  harness.engine.dispose();
});

describe("createBattleHost", () => {
  it("replaces the running battle when another starts", () => {
    const host = createBattleHost(harness.engine, document.createElement("canvas"), data, vi.fn());
    host.start("level-01");
    host.start("level-01");
    expect(harness.engine.scenes).toHaveLength(1);
    expect(harness.stopLoop).toHaveBeenCalledTimes(1);
  });

  it("ends the battle and tolerates ending twice", () => {
    const host = createBattleHost(harness.engine, document.createElement("canvas"), data, vi.fn());
    host.start("level-01");
    host.end();
    host.end();
    expect(harness.engine.scenes).toHaveLength(0);
    expect(harness.stopLoop).toHaveBeenCalledTimes(1);
  });

  it("rejects an unknown level without leaving a scene", () => {
    const host = createBattleHost(harness.engine, document.createElement("canvas"), data, vi.fn());
    expect(() => {
      host.start("missing");
    }).toThrow(/unknown level missing/);
    expect(harness.engine.scenes).toHaveLength(0);
  });
});
