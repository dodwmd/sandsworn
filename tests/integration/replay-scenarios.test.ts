import { describe, expect, it } from "vitest";
import { expectGolden, probeHashes } from "../golden/golden";
import { BATTLE_SEED, BATTLE_TICKS, runBattle } from "./support/battleReplayScenario";
import {
  buildGameSim,
  GAME_SEED,
  GAME_TICKS,
  gameScript,
  runGame,
} from "./support/gameReplayScenario";
import { buildSim, REPLAY_SEED, run, script, TICKS } from "./support/replayScenario";
import { runStorm, STORM_SEED, STORM_TICKS } from "./support/stormReplayScenario";

interface ReplayScenario {
  name: string;
  goldenId: string;
  probes: number[];
  hashes: () => string[];
}

const SCENARIOS: ReplayScenario[] = [
  {
    name: "scripted moves",
    goldenId: "replay.scripted",
    probes: [0, 9, 19, TICKS - 1],
    hashes: () => run(buildSim(REPLAY_SEED), script),
  },
  {
    name: "battle",
    goldenId: "battle.replay",
    probes: [0, 30, 60, 100, 150, 200, 300, BATTLE_TICKS - 1],
    hashes: () => runBattle(BATTLE_SEED).hashes,
  },
  {
    name: "vibration and wyrm",
    goldenId: "game.replay",
    probes: [0, 9, 19, 29, GAME_TICKS - 1],
    hashes: () => runGame(buildGameSim(GAME_SEED), gameScript).hashes,
  },
  {
    name: "storm",
    goldenId: "storm.replay",
    probes: [0, 15, 17, 31, STORM_TICKS - 1],
    hashes: () => runStorm(STORM_SEED).hashes,
  },
];

describe.each(SCENARIOS)("replay of $name", ({ goldenId, probes, hashes }) => {
  it("produces identical per-tick hashes for the same seed and commands", () => {
    expect(hashes()).toEqual(hashes());
  });

  it("matches the pinned golden hashes", () => {
    expectGolden(goldenId, probeHashes(hashes(), probes));
  });
});
