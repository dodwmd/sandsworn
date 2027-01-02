import { describe, expect, it } from "vitest";
import type { SimEvent } from "../../src/sim/world";
import type { CueId } from "../../src/ui/audio";
import {
  CUE_MIN_SPACING_TICKS,
  EMPTY_AUDIO_EVENT_STATE,
  cuesForEvents,
  type AudioEvent,
} from "../../src/ui/audioEvents";

const wyrmWarning: AudioEvent = { type: "wyrmWarning", x: 7, y: 11 };
const structureDestroyed: AudioEvent = { type: "structureDestroyed", id: 31 };
const assetAttacked: AudioEvent = { type: "assetAttacked", id: 5, owner: 0, x: 3, y: 4 };
const buildComplete: AudioEvent = { type: "buildComplete", id: 53 };
const structureReady: AudioEvent = { type: "structureReady", itemId: 2, player: 0 };

describe("wyrmSign cue", () => {
  const wyrmSign: AudioEvent = { type: "wyrmSign", x: 3, y: 4 };

  it("plays the wyrm cue and shares its throttle with wyrmWarning", () => {
    const first = cuesForEvents([wyrmSign], EMPTY_AUDIO_EVENT_STATE, 100);
    expect(first.cues).toEqual(["wyrm-warning"]);
    expect(cuesForEvents([wyrmWarning], first.state, 101).cues).toEqual([]);
    expect(cuesForEvents([wyrmSign, wyrmSign], EMPTY_AUDIO_EVENT_STATE, 100).cues).toHaveLength(1);
  });
});

describe("cuesForEvents mapping", () => {
  it.each([
    [wyrmWarning, "wyrm-warning"],
    [structureDestroyed, "explosion"],
    [buildComplete, "build-complete"],
    [structureReady, "structure-ready"],
  ])("maps %j to %s", (event, cue) => {
    expect(cuesForEvents([event], EMPTY_AUDIO_EVENT_STATE, 100).cues).toEqual([cue]);
  });

  it.each([
    [{ type: "unitDevoured", id: 17 }],
    [{ type: "victory", player: 2 }],
    [{ type: "defeat", player: 3 }],
    [{ type: "somethingElse", id: 5 }],
    [{ type: "constructor" }],
    [{ type: "toString" }],
  ])("returns no cue for %j", (event) => {
    const result = cuesForEvents([event], EMPTY_AUDIO_EVENT_STATE, 100);
    expect(result.cues).toEqual([]);
    expect(result.state).toEqual(EMPTY_AUDIO_EVENT_STATE);
  });

  it("returns no cues for no events", () => {
    expect(cuesForEvents([], EMPTY_AUDIO_EVENT_STATE, 4).cues).toEqual([]);
  });
});

const EVENT_FOR_CUE: Readonly<Record<CueId, AudioEvent | undefined>> = {
  "wyrm-warning": wyrmWarning,
  attack: assetAttacked,
  explosion: structureDestroyed,
  "build-complete": buildComplete,
  "structure-ready": structureReady,
  click: undefined,
  "unit-ready": undefined,
  "storm-warning": undefined,
};

const MAPPED_CUES = (Object.entries(EVENT_FOR_CUE) as [CueId, AudioEvent | undefined][]).flatMap(
  ([cue, event]) => (event === undefined ? [] : [[cue, event] as const]),
);

const CUE_FOR_SIM_EVENT = {
  wyrmWarning: "wyrm-warning",
  assetAttacked: "attack",
  structureDestroyed: "explosion",
  buildComplete: "build-complete",
  structureReady: "structure-ready",
  slabPlaced: undefined,
  structureSold: undefined,
  unitDevoured: undefined,
  unitDied: undefined,
  courierLeft: undefined,
  unitFired: undefined,
  unitStormed: undefined,
  unitLifted: undefined,
  unitDropped: undefined,
  harvesterDelivered: undefined,
  victory: undefined,
  defeat: undefined,
  commandRejected: undefined,
  queueSkipped: undefined,
} satisfies Record<SimEvent["type"], CueId | undefined>;

describe("sim event coverage", () => {
  it("maps every sim event type exactly as the pinned table says", () => {
    for (const [type, cue] of Object.entries(CUE_FOR_SIM_EVENT)) {
      const result = cuesForEvents([{ type }], EMPTY_AUDIO_EVENT_STATE, 100);
      expect(result.cues).toEqual(cue === undefined ? [] : [cue]);
    }
  });
});

describe("cue spacing table", () => {
  it("pins the designed spacing of each cue", () => {
    expect(CUE_MIN_SPACING_TICKS).toEqual({
      click: 3,
      "build-complete": 20,
      "structure-ready": 20,
      "unit-ready": 20,
      attack: 5,
      explosion: 10,
      "wyrm-warning": 60,
      "storm-warning": 60,
    });
  });

  it.each(Object.entries(CUE_MIN_SPACING_TICKS))(
    "%s spacing is at least one tick",
    (_cue, spacing) => {
      expect(spacing).toBeGreaterThanOrEqual(1);
    },
  );
});

describe("cuesForEvents throttling", () => {
  it.each(MAPPED_CUES)("%s collapses many simultaneous events into one cue", (cue, event) => {
    const events = Array.from({ length: 50 }, () => event);
    expect(cuesForEvents(events, EMPTY_AUDIO_EVENT_STATE, 200).cues).toEqual([cue]);
  });

  it.each(MAPPED_CUES)(
    "%s blocks a repeat one tick early and allows it at the spacing",
    (cue, event) => {
      const spacing = CUE_MIN_SPACING_TICKS[cue];
      const first = cuesForEvents([event], EMPTY_AUDIO_EVENT_STATE, 300);
      const early = cuesForEvents([event], first.state, 300 + spacing - 1);
      expect(early.cues).toEqual([]);
      expect(early.state).toEqual(first.state);
      const due = cuesForEvents([event], early.state, 300 + spacing);
      expect(due.cues).toEqual([cue]);
      expect(due.state.lastPlayed[cue]).toBe(300 + spacing);
    },
  );

  it.each([0, 4999])("plays again when the tick goes backwards to %i", (tick) => {
    const first = cuesForEvents([structureDestroyed], EMPTY_AUDIO_EVENT_STATE, 5000);
    const restarted = cuesForEvents([structureDestroyed], first.state, tick);
    expect(restarted.cues).toEqual(["explosion"]);
    expect(restarted.state.lastPlayed.explosion).toBe(tick);
  });

  it.each([NaN, Infinity, -Infinity])("returns no cues and unchanged state for tick %f", (tick) => {
    const first = cuesForEvents([structureDestroyed], EMPTY_AUDIO_EVENT_STATE, 10);
    const result = cuesForEvents([structureDestroyed, buildComplete], first.state, tick);
    expect(result.cues).toEqual([]);
    expect(result.state).toEqual(first.state);
    expect(cuesForEvents([structureDestroyed], result.state, 10 + 10).cues).toEqual(["explosion"]);
  });

  it("allows a cue at tick 0 and throttles it afterwards", () => {
    const first = cuesForEvents([buildComplete], EMPTY_AUDIO_EVENT_STATE, 0);
    expect(first.cues).toEqual(["build-complete"]);
    expect(cuesForEvents([buildComplete], first.state, 1).cues).toEqual([]);
  });

  it("throttles each cue independently", () => {
    const first = cuesForEvents([structureDestroyed], EMPTY_AUDIO_EVENT_STATE, 400);
    const second = cuesForEvents([structureDestroyed, buildComplete], first.state, 401);
    expect(second.cues).toEqual(["build-complete"]);
    expect(second.state.lastPlayed).toEqual({ explosion: 400, "build-complete": 401 });
  });
});

describe("cuesForEvents purity", () => {
  it("does not mutate the input state or events", () => {
    const state = { lastPlayed: { explosion: 10 } };
    const events = [structureDestroyed, wyrmWarning];
    const stateCopy = structuredClone(state);
    const eventsCopy = structuredClone(events);
    cuesForEvents(events, state, 999);
    expect(state).toEqual(stateCopy);
    expect(events).toEqual(eventsCopy);
  });

  it("orders cues by first occurrence and is deterministic", () => {
    const events = [buildComplete, wyrmWarning, structureDestroyed, buildComplete];
    const first = cuesForEvents(events, EMPTY_AUDIO_EVENT_STATE, 77);
    const second = cuesForEvents(events, EMPTY_AUDIO_EVENT_STATE, 77);
    expect(first.cues).toEqual(["build-complete", "wyrm-warning", "explosion"]);
    expect(second).toEqual(first);
  });
});
