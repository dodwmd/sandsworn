import { describe, expect, it } from "vitest";
import {
  CUE_MIN_SPACING_TICKS,
  EMPTY_AUDIO_EVENT_STATE,
  cuesForEvents,
  type AudioEvent,
} from "../../src/ui/audioEvents";

const wyrmWarning: AudioEvent = { type: "wyrmWarning", x: 7, y: 11 };
const structureDestroyed: AudioEvent = { type: "structureDestroyed", id: 31 };
const buildComplete: AudioEvent = { type: "buildComplete", id: 53 };

describe("cuesForEvents mapping", () => {
  it.each([
    [wyrmWarning, "wyrm-warning"],
    [structureDestroyed, "explosion"],
    [buildComplete, "build-complete"],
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

describe("cuesForEvents throttling", () => {
  it("collapses many simultaneous events into one cue", () => {
    const events = Array.from({ length: 50 }, (_, id) => ({ type: "structureDestroyed", id }));
    expect(cuesForEvents(events, EMPTY_AUDIO_EVENT_STATE, 200).cues).toEqual(["explosion"]);
  });

  it("blocks a repeat one tick before the spacing and allows it at the spacing", () => {
    const spacing = CUE_MIN_SPACING_TICKS.explosion;
    const first = cuesForEvents([structureDestroyed], EMPTY_AUDIO_EVENT_STATE, 300);
    const early = cuesForEvents([structureDestroyed], first.state, 300 + spacing - 1);
    expect(early.cues).toEqual([]);
    expect(early.state).toEqual(first.state);
    const due = cuesForEvents([structureDestroyed], early.state, 300 + spacing);
    expect(due.cues).toEqual(["explosion"]);
    expect(due.state.lastPlayed.explosion).toBe(300 + spacing);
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
