import { describe, expect, it } from "vitest";
import { createApp, type App, type AppEvent, type AppState } from "../../src/game/app";
import { harness, type Harness } from "./support/appHarness";

const toBriefing: AppEvent[] = [{ type: "start" }, { type: "selectHouse", houseId: "house-q" }];
const toBattle: AppEvent[] = [...toBriefing, { type: "begin" }];
const toWon: AppEvent[] = [...toBattle, { type: "victory" }];

describe("re-entrant dispatch and ordering", () => {
  function reentrant(
    onBattleStart: (dispatch: (event: AppEvent) => void) => void,
  ): Harness & { app: App } {
    const h = harness();
    const ref: { app?: App } = {};
    h.deps.startBattle = (levelId, houseId) => {
      h.battles.push({ levelId, houseId });
      onBattleStart((event) => ref.app?.dispatch(event));
    };
    const app = createApp(h.deps);
    ref.app = app;
    for (const event of toBattle) app.dispatch(event);
    return { ...h, app };
  }

  it("a battle that is lost at once ends on the lost debrief", () => {
    const { app, saved } = reentrant((dispatch) => {
      dispatch({ type: "defeat" });
    });
    expect(app.state()).toMatchObject({ screen: "debrief", outcome: "defeat" });
    expect(saved).toEqual([]);
  });

  it("a battle that is won at once ends on the won debrief and saves once", () => {
    const { app, saved } = reentrant((dispatch) => {
      dispatch({ type: "victory" });
    });
    expect(app.state()).toMatchObject({ screen: "debrief", outcome: "victory" });
    expect(saved).toHaveLength(1);
  });

  it("dispatch from presenter.show is honoured", () => {
    const h = harness();
    const ref: { app?: App } = {};
    h.deps.presenter.show = (state) => {
      h.shown.push(state);
      if (state.screen === "houseSelect") ref.app?.dispatch({ type: "selectHouse", houseId: "h" });
    };
    const app = createApp(h.deps);
    ref.app = app;
    app.dispatch({ type: "start" });
    expect(app.state()).toMatchObject({ screen: "briefing", houseId: "h" });
  });

  it("sets state, then shows it, then runs the side effect", () => {
    const h = harness();
    const log: string[] = [];
    const ref: { app?: App } = {};
    h.deps.presenter.show = (state) => log.push(`show:${state.screen}:${ref.app?.state().screen}`);
    h.deps.startBattle = () => log.push(`battle:${ref.app?.state().screen}`);
    h.deps.progress.save = () => log.push(`save:${ref.app?.state().screen}`);
    const app = createApp(h.deps);
    ref.app = app;
    for (const event of toWon) app.dispatch(event);
    expect(log.slice(2)).toEqual([
      "show:briefing:briefing",
      "show:battle:battle",
      "battle:battle",
      "show:debrief:debrief",
      "save:debrief",
    ]);
  });
});

describe("run-to-completion dispatch", () => {
  function logged(): Harness & { log: string[]; ref: { app?: App } } {
    const h = harness();
    const log: string[] = [];
    const ref: { app?: App } = {};
    h.deps.presenter.show = (state) => {
      log.push(`show:${state.screen}`);
      h.shown.push(state);
    };
    h.deps.startBattle = () => log.push(`battle:${ref.app?.state().screen}`);
    return { ...h, log, ref };
  }

  it("finishes the effect of an event before a dispatch made from show is judged", () => {
    const { deps, log, ref } = logged();
    deps.presenter.show = (state) => {
      log.push(`show:${state.screen}`);
      if (state.screen === "battle") ref.app?.dispatch({ type: "defeat" });
    };
    const app = createApp(deps);
    ref.app = app;
    for (const event of toBattle) app.dispatch(event);
    expect(log.slice(1)).toEqual([
      "show:houseSelect",
      "show:briefing",
      "show:battle",
      "battle:battle",
      "show:debrief",
    ]);
    expect(app.state()).toMatchObject({ screen: "debrief", outcome: "defeat" });
  });

  it("queues events dispatched from startBattle and returns the state after draining", () => {
    const { deps, ref } = logged();
    deps.startBattle = () => ref.app?.dispatch({ type: "victory" });
    const app = createApp(deps);
    ref.app = app;
    for (const event of toBriefing) app.dispatch(event);
    expect(app.dispatch({ type: "begin" })).toMatchObject({
      screen: "debrief",
      outcome: "victory",
    });
  });

  it("returns the unchanged current state from a nested dispatch", () => {
    const { deps, ref } = logged();
    const seen: AppState[] = [];
    deps.presenter.show = (state) => {
      if (state.screen === "houseSelect" && ref.app) {
        seen.push(ref.app.dispatch({ type: "selectHouse", houseId: "h" }));
      }
    };
    const app = createApp(deps);
    ref.app = app;
    app.dispatch({ type: "start" });
    expect(seen).toEqual([{ screen: "houseSelect" }]);
  });

  it("processes several queued events in FIFO order", () => {
    const { deps, log, ref } = logged();
    deps.presenter.show = (state) => {
      log.push(`show:${state.screen}`);
      if (state.screen !== "houseSelect") return;
      ref.app?.dispatch({ type: "selectHouse", houseId: "first" });
      ref.app?.dispatch({ type: "selectHouse", houseId: "second" });
      ref.app?.dispatch({ type: "begin" });
    };
    const app = createApp(deps);
    ref.app = app;
    app.dispatch({ type: "start" });
    expect(app.state()).toEqual({
      screen: "battle",
      levelId: "dunes-7",
      houseId: "first",
    });
    expect(log.slice(1)).toEqual([
      "show:houseSelect",
      "show:briefing",
      "show:battle",
      "battle:battle",
    ]);
  });

  it("resets the flag and drops queued events when an effect throws", () => {
    const { deps, ref } = logged();
    let fail = true;
    deps.startBattle = () => {
      ref.app?.dispatch({ type: "defeat" });
      if (fail) throw new Error("boom");
    };
    const app = createApp(deps);
    ref.app = app;
    for (const event of toBriefing) app.dispatch(event);
    expect(() => app.dispatch({ type: "begin" })).toThrow("boom");
    expect(app.state()).toMatchObject({ screen: "battle" });
    fail = false;
    expect(app.dispatch({ type: "victory" })).toMatchObject({
      screen: "debrief",
      outcome: "victory",
    });
  });

  describe("when the presenter throws", () => {
    function failingShowWith(screen: string, thrown: unknown): Harness {
      const h = harness();
      h.deps.presenter.show = (state) => {
        h.shown.push(state);
        if (state.screen === screen) throw thrown;
      };
      return h;
    }

    function caught(action: () => void): unknown {
      try {
        action();
      } catch (error) {
        return error;
      }
      return NOTHING_THROWN;
    }

    const NOTHING_THROWN = Symbol("nothing thrown");

    it("still saves the victory progress and rethrows the same error", () => {
      const failure = new Error("show failed");
      const h = failingShowWith("debrief", failure);
      const app = createApp(h.deps);
      for (const event of toBattle) app.dispatch(event);
      expect(caught(() => app.dispatch({ type: "victory" }))).toBe(failure);
      expect(h.saved).toHaveLength(1);
      expect(h.saved[0]?.completedLevels).toMatchObject({ "dunes-7": ["house-q"] });
    });

    it("still starts the battle and rethrows the same error", () => {
      const failure = new Error("show failed");
      const h = failingShowWith("battle", failure);
      const app = createApp(h.deps);
      for (const event of toBriefing) app.dispatch(event);
      expect(caught(() => app.dispatch({ type: "begin" }))).toBe(failure);
      expect(h.battles).toEqual([{ levelId: "dunes-7", houseId: "house-q" }]);
    });

    it.each([undefined, null, "show failed", 0])(
      "rethrows the non-Error value %j exactly and still runs the effect",
      (thrown: unknown) => {
        const h = failingShowWith("battle", thrown);
        const app = createApp(h.deps);
        for (const event of toBriefing) app.dispatch(event);
        expect(caught(() => app.dispatch({ type: "begin" }))).toBe(thrown);
        expect(h.battles).toHaveLength(1);
      },
    );

    it.each([undefined, null, "effect failed"])(
      "propagates the non-Error effect failure %j after a successful show",
      (thrown: unknown) => {
        const h = harness();
        h.deps.startBattle = () => {
          throw thrown;
        };
        const app = createApp(h.deps);
        for (const event of toBriefing) app.dispatch(event);
        expect(caught(() => app.dispatch({ type: "begin" }))).toBe(thrown);
      },
    );

    it("is not wedged afterwards", () => {
      const h = failingShowWith("battle", new Error("show failed"));
      const app = createApp(h.deps);
      for (const event of toBriefing) app.dispatch(event);
      expect(() => app.dispatch({ type: "begin" })).toThrow("show failed");
      expect(app.dispatch({ type: "defeat" })).toMatchObject({
        screen: "debrief",
        outcome: "defeat",
      });
    });

    it("throws an AggregateError of both failures, presenter first, when the effect also throws", () => {
      const showError = new Error("show failed");
      const effectError = new Error("effect failed");
      const h = failingShowWith("battle", showError);
      h.deps.startBattle = () => {
        throw effectError;
      };
      const app = createApp(h.deps);
      for (const event of toBriefing) app.dispatch(event);
      const thrown = caught(() => app.dispatch({ type: "begin" }));
      expect(thrown).toBeInstanceOf(AggregateError);
      const { errors } = thrown as AggregateError;
      expect(errors).toHaveLength(2);
      expect(errors[0]).toBe(showError);
      expect(errors[1]).toBe(effectError);
    });
  });
});
