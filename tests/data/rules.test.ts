import { describe, expect, it } from "vitest";
import rulesJson from "../../src/data/rules.json";
import structures from "../../src/data/structures.json";
import units from "../../src/data/units.json";
import {
  MAX_ALERT_TICKS,
  MAX_COST,
  MAX_DISTURBANCE_CELL_SIZE,
  MAX_DISTURBANCE_RANGE,
  MAX_DISTURBANCE_TICKS,
  MIN_DISTURBANCE_CELL_SIZE,
  MIN_DISTURBANCE_RANGE,
  MAX_MOVE_VIBRATION,
  MAX_REPAIR_HP_PER_SECOND,
  MAX_IDLE_RESPONSE_RANGE,
  MAX_IDLE_SCAN_TICKS,
  MAX_REPLACEMENT_INTERVAL_TICKS,
  MIN_IDLE_RESPONSE_RANGE,
} from "../../src/data/limits";
import { loadRules } from "../../src/data/rules";
import { MAX_VIBRATION } from "../../src/sim/vibration";

const replacementHarvester = { intervalTicks: 1200, harvester: "harvester", lifter: "lifter" };
const wyrmAlert = { bannerTicks: 100, minimapPingTicks: 200 };
const assetAlert = { cooldownTicks: 40, minimapPingTicks: 240 };
const idleResponse = { range: 16000, scanTicks: 10 };
const valid = {
  lowPowerBuildSpeed: 500,
  queueLimit: 5,
  orderQueueLimit: 8,
  moveVibration: 4,
  disturbanceTicks: 400,
  disturbanceCellSize: 4,
  disturbanceRange: 16000,
  slabCost: 20,
  sellRefundPercent: 50,
  repairCostPercent: 25,
  repairHpPerSecond: 20,
  replacementHarvester,
  wyrmAlert,
  assetAlert,
  idleResponse,
};

describe("loadRules", () => {
  it("loads the shipped rules as positive integers", () => {
    const rules = loadRules(rulesJson);
    expect(Number.isInteger(rules.lowPowerBuildSpeed)).toBe(true);
    expect(rules.lowPowerBuildSpeed).toBeGreaterThan(0);
    expect(rules.lowPowerBuildSpeed).toBeLessThan(1000);
    expect(Number.isInteger(rules.queueLimit)).toBe(true);
    expect(rules.queueLimit).toBeGreaterThan(0);
    expect(Number.isInteger(rules.moveVibration)).toBe(true);
    expect(rules.moveVibration).toBeGreaterThan(0);
    expect(rules.moveVibration).toBeLessThanOrEqual(255);
  });

  it.each([
    ["a fractional factor", { ...valid, lowPowerBuildSpeed: 500.5 }],
    ["a zero factor", { ...valid, lowPowerBuildSpeed: 0 }],
    ["a factor above baseline", { ...valid, lowPowerBuildSpeed: 1001 }],
    ["a zero queue limit", { ...valid, queueLimit: 0 }],
    ["a zero order queue limit", { ...valid, orderQueueLimit: 0 }],
    ["an order queue limit above the cap", { ...valid, orderQueueLimit: 65 }],
    ["a fractional order queue limit", { ...valid, orderQueueLimit: 2.5 }],
    ["a missing order queue limit", { ...valid, orderQueueLimit: undefined }],
    [
      "a missing field",
      {
        queueLimit: 5,
        orderQueueLimit: 8,
        moveVibration: 4,
        disturbanceTicks: 400,
        disturbanceCellSize: 4,
        disturbanceRange: 16000,
        slabCost: 20,
        sellRefundPercent: 50,
        replacementHarvester,
        wyrmAlert,
        assetAlert,
      },
    ],
    ["a missing sellRefundPercent", { ...valid, sellRefundPercent: undefined }],
    ["a negative sellRefundPercent", { ...valid, sellRefundPercent: -1 }],
    ["a sellRefundPercent above 100", { ...valid, sellRefundPercent: 101 }],
    ["a fractional sellRefundPercent", { ...valid, sellRefundPercent: 12.5 }],
    ["a missing repairCostPercent", { ...valid, repairCostPercent: undefined }],
    ["a zero repairCostPercent", { ...valid, repairCostPercent: 0 }],
    ["a repairCostPercent above 100", { ...valid, repairCostPercent: 101 }],
    ["a fractional repairCostPercent", { ...valid, repairCostPercent: 12.5 }],
    ["a missing repairHpPerSecond", { ...valid, repairHpPerSecond: undefined }],
    ["a zero repairHpPerSecond", { ...valid, repairHpPerSecond: 0 }],
    ["a fractional repairHpPerSecond", { ...valid, repairHpPerSecond: 1.5 }],
    [
      "a repairHpPerSecond above the limit",
      { ...valid, repairHpPerSecond: MAX_REPAIR_HP_PER_SECOND + 1 },
    ],
    ["a missing moveVibration", { ...valid, moveVibration: undefined }],
    ["a missing slabCost", { ...valid, slabCost: undefined }],
    ["a zero slabCost", { ...valid, slabCost: 0 }],
    ["a fractional slabCost", { ...valid, slabCost: 1.5 }],
    ["a slabCost above the cost limit", { ...valid, slabCost: MAX_COST + 1 }],
    [
      "a missing replacementHarvester",
      {
        lowPowerBuildSpeed: 500,
        queueLimit: 5,
        orderQueueLimit: 8,
        moveVibration: 4,
        disturbanceTicks: 400,
        disturbanceCellSize: 4,
        disturbanceRange: 16000,
        slabCost: 20,
        sellRefundPercent: 50,
        wyrmAlert,
        assetAlert,
      },
    ],
    [
      "a zero replacement interval",
      { ...valid, replacementHarvester: { ...replacementHarvester, intervalTicks: 0 } },
    ],
    [
      "a fractional replacement interval",
      { ...valid, replacementHarvester: { ...replacementHarvester, intervalTicks: 1.5 } },
    ],
    [
      "an empty replacement harvester",
      { ...valid, replacementHarvester: { ...replacementHarvester, harvester: "" } },
    ],
    [
      "a replacement interval above its limit",
      {
        ...valid,
        replacementHarvester: {
          ...replacementHarvester,
          intervalTicks: MAX_REPLACEMENT_INTERVAL_TICKS + 1,
        },
      },
    ],
    [
      "an empty replacement lifter",
      { ...valid, replacementHarvester: { ...replacementHarvester, lifter: "" } },
    ],
    [
      "an unknown replacement field",
      { ...valid, replacementHarvester: { ...replacementHarvester, extra: 1 } },
    ],
    ["a missing idleResponse", { ...valid, idleResponse: undefined }],
    [
      "an idle response range below its minimum",
      { ...valid, idleResponse: { ...idleResponse, range: MIN_IDLE_RESPONSE_RANGE - 1 } },
    ],
    [
      "an idle response range above its limit",
      { ...valid, idleResponse: { ...idleResponse, range: MAX_IDLE_RESPONSE_RANGE + 1 } },
    ],
    ["a zero idle scan interval", { ...valid, idleResponse: { ...idleResponse, scanTicks: 0 } }],
    [
      "an idle scan interval above its limit",
      { ...valid, idleResponse: { ...idleResponse, scanTicks: MAX_IDLE_SCAN_TICKS + 1 } },
    ],
    ["an unknown idle response field", { ...valid, idleResponse: { ...idleResponse, extra: 1 } }],
    ["a missing assetAlert", { ...valid, assetAlert: undefined }],
    ["a zero alert cooldown", { ...valid, assetAlert: { ...assetAlert, cooldownTicks: 0 } }],
    [
      "a fractional alert cooldown",
      { ...valid, assetAlert: { ...assetAlert, cooldownTicks: 1.5 } },
    ],
    [
      "an alert cooldown above its limit",
      { ...valid, assetAlert: { ...assetAlert, cooldownTicks: MAX_ALERT_TICKS + 1 } },
    ],
    ["an unknown alert field", { ...valid, assetAlert: { ...assetAlert, extra: 1 } }],
    ["a missing alert ping lifetime", { ...valid, assetAlert: { cooldownTicks: 40 } }],
    [
      "a zero alert ping lifetime",
      { ...valid, assetAlert: { ...assetAlert, minimapPingTicks: 0 } },
    ],
    [
      "an alert ping lifetime above its limit",
      { ...valid, assetAlert: { ...assetAlert, minimapPingTicks: MAX_ALERT_TICKS + 1 } },
    ],
    ["a missing wyrmAlert", { ...valid, wyrmAlert: undefined }],
    ["a zero banner lifetime", { ...valid, wyrmAlert: { ...wyrmAlert, bannerTicks: 0 } }],
    ["a fractional banner lifetime", { ...valid, wyrmAlert: { ...wyrmAlert, bannerTicks: 1.5 } }],
    [
      "a banner lifetime above its limit",
      { ...valid, wyrmAlert: { ...wyrmAlert, bannerTicks: MAX_ALERT_TICKS + 1 } },
    ],
    ["a missing banner lifetime", { ...valid, wyrmAlert: { minimapPingTicks: 200 } }],
    ["a zero ping lifetime", { ...valid, wyrmAlert: { ...wyrmAlert, minimapPingTicks: 0 } }],
    [
      "a fractional ping lifetime",
      { ...valid, wyrmAlert: { ...wyrmAlert, minimapPingTicks: 1.5 } },
    ],
    [
      "a ping lifetime above its limit",
      { ...valid, wyrmAlert: { ...wyrmAlert, minimapPingTicks: MAX_ALERT_TICKS + 1 } },
    ],
    ["a missing ping lifetime", { ...valid, wyrmAlert: { bannerTicks: 100 } }],
    ["an unknown wyrmAlert field", { ...valid, wyrmAlert: { ...wyrmAlert, extra: 1 } }],
    ["a missing disturbanceTicks", { ...valid, disturbanceTicks: undefined }],
    ["a zero disturbanceTicks", { ...valid, disturbanceTicks: 0 }],
    ["a missing disturbanceCellSize", { ...valid, disturbanceCellSize: undefined }],
    [
      "a disturbanceCellSize below its limit",
      { ...valid, disturbanceCellSize: MIN_DISTURBANCE_CELL_SIZE - 1 },
    ],
    ["a fractional disturbanceCellSize", { ...valid, disturbanceCellSize: 2.5 }],
    [
      "a disturbanceCellSize above its limit",
      { ...valid, disturbanceCellSize: MAX_DISTURBANCE_CELL_SIZE + 1 },
    ],
    ["a fractional disturbanceTicks", { ...valid, disturbanceTicks: 2.5 }],
    [
      "a disturbanceTicks above its limit",
      { ...valid, disturbanceTicks: MAX_DISTURBANCE_TICKS + 1 },
    ],
    ["a missing disturbanceRange", { ...valid, disturbanceRange: undefined }],
    [
      "a disturbanceRange below its limit",
      { ...valid, disturbanceRange: MIN_DISTURBANCE_RANGE - 1 },
    ],
    ["a fractional disturbanceRange", { ...valid, disturbanceRange: 1500.5 }],
    [
      "a disturbanceRange above its limit",
      { ...valid, disturbanceRange: MAX_DISTURBANCE_RANGE + 1 },
    ],
    ["a zero moveVibration", { ...valid, moveVibration: 0 }],
    ["a fractional moveVibration", { ...valid, moveVibration: 1.5 }],
    ["a moveVibration above the vibration ceiling", { ...valid, moveVibration: 256 }],
    ["an unknown field", { ...valid, extra: 1 }],
    ["a non-object", 7],
  ])("rejects %s", (_name, raw) => {
    expect(() => loadRules(raw)).toThrow(/rules/);
  });

  it("caps the move vibration at the vibration ceiling", () => {
    expect(MAX_MOVE_VIBRATION).toBe(MAX_VIBRATION);
  });

  it("accepts the lifetime bounds", () => {
    const low = { ...valid, wyrmAlert: { bannerTicks: 1, minimapPingTicks: 1 } };
    const high = {
      ...valid,
      wyrmAlert: { bannerTicks: MAX_ALERT_TICKS, minimapPingTicks: MAX_ALERT_TICKS },
    };
    expect(loadRules(low)).toEqual(low);
    expect(loadRules(high)).toEqual(high);
  });

  it("accepts the baseline factor", () => {
    const edge = {
      lowPowerBuildSpeed: 1000,
      queueLimit: 1,
      orderQueueLimit: 64,
      moveVibration: 255,
      disturbanceTicks: MAX_DISTURBANCE_TICKS,
      disturbanceCellSize: MAX_DISTURBANCE_CELL_SIZE,
      disturbanceRange: MAX_DISTURBANCE_RANGE,
      slabCost: MAX_COST,
      sellRefundPercent: 100,
      repairCostPercent: 100,
      repairHpPerSecond: MAX_REPAIR_HP_PER_SECOND,
      replacementHarvester,
      wyrmAlert,
      assetAlert: { cooldownTicks: MAX_ALERT_TICKS, minimapPingTicks: MAX_ALERT_TICKS },
      idleResponse: { range: MAX_IDLE_RESPONSE_RANGE, scanTicks: MAX_IDLE_SCAN_TICKS },
    };
    expect(loadRules(edge)).toEqual(edge);
  });

  it("ships a disturbance range wider than every shipped unit and structure sight", () => {
    const defs = [...units.filter((def) => !("wyrm" in def)), ...structures];
    const widest = Math.max(...defs.map((def) => def.sight));
    expect(loadRules(rulesJson).disturbanceRange).toBeGreaterThan(widest);
  });

  it("accepts a sell refund of zero and of a hundred percent", () => {
    expect(loadRules({ ...valid, sellRefundPercent: 0 }).sellRefundPercent).toBe(0);
    expect(loadRules({ ...valid, sellRefundPercent: 100 }).sellRefundPercent).toBe(100);
  });

  it("ships positive repair tuning within its limits", () => {
    const rules = loadRules(rulesJson);
    expect(rules.repairCostPercent).toBeGreaterThan(0);
    expect(rules.repairHpPerSecond).toBeGreaterThan(0);
  });

  it("accepts a replacement interval at its limit", () => {
    const edge = { ...replacementHarvester, intervalTicks: MAX_REPLACEMENT_INTERVAL_TICKS };
    expect(loadRules({ ...valid, replacementHarvester: edge }).replacementHarvester).toEqual(edge);
  });
});
