import { describe, expect, it, vi } from "vitest";
import { DEFAULT_HOME_RADIUS, createBattleState } from "../../src/sim/battle";
import { noteEngagement } from "../../src/sim/engagement";
import { combatRig } from "./support/combatFixture";

const PLAYER = 0;
const AI = 1;
const NEUTRAL = -1;
const HOME = 5;
const RIFLE_REACH = 3;
const INFANTRY_HP = 80;

type Spot = readonly [number, number];

interface Row {
  readonly name: string;
  readonly attacker: number;
  readonly victim: number;
  readonly victimDef?: string;
  readonly at: Spot;
  readonly engaged: readonly [number, number];
}

const PLAYER_YARD: Spot = [3, 3];
const AI_YARD: Spot = [28, 28];

const ROWS: readonly Row[] = [
  {
    name: "player hits an AI unit far from both bases",
    attacker: PLAYER,
    victim: AI,
    at: [15, 15],
    engaged: [0, 1],
  },
  {
    name: "player hits an AI unit at the AI base",
    attacker: PLAYER,
    victim: AI,
    at: [26, 26],
    engaged: [0, 1],
  },
  {
    name: "player hits an AI structure",
    attacker: PLAYER,
    victim: AI,
    victimDef: "yard",
    at: [24, 24],
    engaged: [0, 1],
  },
  {
    name: "AI hits a player unit at the player base, which only latches the player seat",
    attacker: AI,
    victim: PLAYER,
    at: [4, 4],
    engaged: [1, 0],
  },
  {
    name: "player hits an AI harvester at the player base, as for the probe",
    attacker: PLAYER,
    victim: AI,
    at: [4, 4],
    engaged: [0, 0],
  },
  {
    name: "AI turrets hit a player scout at the AI base",
    attacker: AI,
    victim: PLAYER,
    at: [26, 26],
    engaged: [0, 0],
  },
  { name: "a neutral victim", attacker: PLAYER, victim: NEUTRAL, at: [15, 15], engaged: [0, 0] },
  {
    name: "a neutral victim beside the attacker's rival base",
    attacker: PLAYER,
    victim: NEUTRAL,
    at: [26, 26],
    engaged: [0, 0],
  },
  { name: "a neutral attacker", attacker: NEUTRAL, victim: AI, at: [26, 26], engaged: [0, 0] },
  {
    name: "a neutral attacker far from both bases",
    attacker: NEUTRAL,
    victim: AI,
    at: [15, 15],
    engaged: [0, 0],
  },
  { name: "a seat hitting itself", attacker: AI, victim: AI, at: [15, 15], engaged: [0, 0] },
  {
    name: "player hits at the edge of its home on the x axis",
    attacker: PLAYER,
    victim: AI,
    at: [3 + HOME, 3],
    engaged: [0, 0],
  },
  {
    name: "player hits at the edge of its home on the y axis",
    attacker: PLAYER,
    victim: AI,
    at: [3, 3 + HOME],
    engaged: [0, 0],
  },
  {
    name: "player hits at the corner of its home",
    attacker: PLAYER,
    victim: AI,
    at: [3 + HOME, 3 + HOME],
    engaged: [0, 0],
  },
  {
    name: "player hits one tile beyond its home on the x axis",
    attacker: PLAYER,
    victim: AI,
    at: [4 + HOME, 3],
    engaged: [0, 1],
  },
  {
    name: "player hits one tile beyond its home on the y axis",
    attacker: PLAYER,
    victim: AI,
    at: [3, 4 + HOME],
    engaged: [0, 1],
  },
  {
    name: "player hits one tile beyond its home on both axes",
    attacker: PLAYER,
    victim: AI,
    at: [4 + HOME, 4 + HOME],
    engaged: [0, 1],
  },
];

function engagedAfter(row: Row): number[] {
  const rig = combatRig();
  rig.sim.world.battle.homeRadius = HOME;
  rig.spawn("yard", PLAYER, ...PLAYER_YARD);
  rig.spawn("yard", AI, ...AI_YARD);
  const attacker = rig.spawn("infantry", row.attacker, 12, 20);
  const victim = rig.spawn(row.victimDef ?? "infantry", row.victim, ...row.at);
  noteEngagement(rig.sim.world, attacker, victim);
  return [...rig.sim.world.battle.engaged];
}

describe("noteEngagement", () => {
  it.each(ROWS)("$name", (row) => {
    expect(engagedAfter(row)).toEqual(row.engaged);
  });
});

describe("noteEngagement cost", () => {
  it("scans no entities once the victim seat is latched", () => {
    const rig = combatRig();
    rig.sim.world.battle.homeRadius = HOME;
    rig.spawn("yard", PLAYER, ...PLAYER_YARD);
    const attacker = rig.spawn("infantry", PLAYER, 12, 20);
    const victim = rig.spawn("infantry", AI, 15, 15);
    noteEngagement(rig.sim.world, attacker, victim);
    expect(rig.sim.world.battle.engaged[AI]).toBe(1);
    const scan = vi.spyOn(rig.sim.world.store, "alive");
    noteEngagement(rig.sim.world, attacker, victim);
    expect(scan).not.toHaveBeenCalled();
  });
});

describe("the home radius", () => {
  it("defaults to 12 tiles until a level sets it", () => {
    expect(DEFAULT_HOME_RADIUS).toBe(12);
    expect(createBattleState(2).homeRadius).toBe(12);
  });
});

describe("engagement from real combat hits", () => {
  it("latches the AI seat when a player unit hits an AI unit away from both bases", () => {
    const rig = combatRig();
    rig.sim.world.battle.homeRadius = HOME;
    rig.spawn("yard", PLAYER, ...PLAYER_YARD);
    rig.spawn("yard", AI, ...AI_YARD);
    const victim = rig.spawn("infantry", AI, 15, 15);
    rig.spawn("infantry", PLAYER, 15 - RIFLE_REACH, 15);
    rig.run(1);
    expect(rig.hp(victim)).toBeLessThan(INFANTRY_HP);
    expect(rig.sim.world.battle.engaged[AI]).toBe(1);
  });

  it("does not latch the AI seat when a player unit hits an AI unit at the player base", () => {
    const rig = combatRig();
    rig.sim.world.battle.homeRadius = HOME;
    rig.spawn("yard", PLAYER, ...PLAYER_YARD);
    rig.spawn("yard", AI, ...AI_YARD);
    const victim = rig.spawn("infantry", AI, 5, 3);
    rig.spawn("infantry", PLAYER, 5 - RIFLE_REACH + 1, 3);
    rig.run(1);
    expect(rig.hp(victim)).toBeLessThan(INFANTRY_HP);
    expect(rig.sim.world.battle.engaged[AI]).toBe(0);
  });
});
