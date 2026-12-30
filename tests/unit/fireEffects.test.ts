import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it } from "vitest";
import {
  createFireEffects,
  FIRE_POOL_SIZE,
  type FireEffects,
  type Shot,
} from "../../src/render/fireEffects";
import {
  IMPACT_SECONDS,
  MAX_STEP_SECONDS,
  TRACER_SECONDS,
  impactScale,
  tracerWidth,
} from "../../src/render/fireLook";

const engines: NullEngine[] = [];

function newScene(): Scene {
  const engine = new NullEngine();
  engines.push(engine);
  return new Scene(engine);
}

afterEach(() => {
  engines.splice(0).forEach((engine) => {
    engine.dispose();
  });
});

function mesh(scene: Scene, name: string): Mesh {
  const found = scene.getMeshByName(name) as Mesh | null;
  if (!found) throw new Error(`no ${name} mesh`);
  return found;
}

const counts = (scene: Scene): number[] =>
  ["tracers-own", "tracers-foe", "impacts"].map((name) => mesh(scene, name).thinInstanceCount);

const SHOT: Shot = { own: true, from: { x: 2.5, y: 3.5 }, to: { x: 6.5, y: 3.5 } };

function drawn(shot: Shot): { scene: Scene; effects: FireEffects } {
  const scene = newScene();
  const effects = createFireEffects(scene);
  effects.fire(shot);
  effects.step(0);
  return { scene, effects };
}

function runFrames(effects: FireEffects, seconds: number): void {
  for (let elapsed = 0; elapsed < seconds; elapsed += MAX_STEP_SECONDS)
    effects.step(MAX_STEP_SECONDS);
}

describe("fire look", () => {
  it("thins the tracer to nothing over its lifetime", () => {
    expect(tracerWidth(0)).toBeGreaterThan(tracerWidth(TRACER_SECONDS / 2));
    expect(tracerWidth(TRACER_SECONDS)).toBe(0);
  });

  it("shrinks the impact flash and removes it when done", () => {
    expect(impactScale(0)).toBeGreaterThan(impactScale(IMPACT_SECONDS / 2));
    expect(impactScale(IMPACT_SECONDS)).toBe(0);
  });
});

describe("fire effects", () => {
  it("draws nothing until the frame step, then one own tracer and one impact", () => {
    const scene = newScene();
    const effects = createFireEffects(scene);
    effects.fire(SHOT);
    expect(counts(scene)).toEqual([0, 0, 0]);
    effects.step(0);
    expect(counts(scene)).toEqual([1, 0, 1]);
  });

  it("puts a hostile shot's tracer in the other batch", () => {
    const { scene } = drawn({ ...SHOT, own: false });
    expect(counts(scene)).toEqual([0, 1, 1]);
  });

  it("draws only the impact when the shooter end is hidden", () => {
    const { scene } = drawn({ own: false, to: { x: 6.5, y: 3.5 } });
    expect(counts(scene)).toEqual([0, 0, 1]);
    const impact = mesh(scene, "impacts").thinInstanceGetWorldMatrices()[0].m;
    expect([impact[12], impact[14]]).toEqual([6.5, 3.5]);
  });

  it("draws only a flash at the muzzle when the target end is hidden", () => {
    const { scene } = drawn({ own: true, from: { x: 2.5, y: 3.5 } });
    expect(counts(scene)).toEqual([0, 0, 1]);
    const flash = mesh(scene, "impacts").thinInstanceGetWorldMatrices()[0].m;
    expect([flash[12], flash[14]]).toEqual([2.5, 3.5]);
  });

  it("draws nothing for a shot with neither end", () => {
    const { scene } = drawn({ own: true });
    expect(counts(scene)).toEqual([0, 0, 0]);
  });

  it("lays the tracer along the shot and the impact on the target", () => {
    const { scene } = drawn(SHOT);
    const tracer = mesh(scene, "tracers-own").thinInstanceGetWorldMatrices()[0].m;
    expect([tracer[0], tracer[2], tracer[5], tracer[12], tracer[14]]).toEqual([4, 0, 1, 2.5, 3.5]);
    const impact = mesh(scene, "impacts").thinInstanceGetWorldMatrices()[0].m;
    expect([impact[12], impact[14]]).toEqual([6.5, 3.5]);
  });

  it("gives the tracer its width perpendicular to a diagonal shot", () => {
    const { scene } = drawn({ own: true, from: { x: 0, y: 0 }, to: { x: 3, y: 4 } });
    const tracer = mesh(scene, "tracers-own").thinInstanceGetWorldMatrices()[0].m;
    const width = tracerWidth(0);
    expect([tracer[0], tracer[2]]).toEqual([3, 4]);
    expect(tracer[8]).toBeCloseTo((-4 / 5) * width, 6);
    expect(tracer[10]).toBeCloseTo((3 / 5) * width, 6);
  });

  it("retires the tracer before the impact and then goes idle", () => {
    const { scene, effects } = drawn(SHOT);
    runFrames(effects, TRACER_SECONDS + 0.01);
    expect(counts(scene)).toEqual([0, 0, 1]);
    runFrames(effects, IMPACT_SECONDS);
    expect(counts(scene)).toEqual([0, 0, 0]);
    expect(mesh(scene, "impacts").isVisible).toBe(false);
  });

  it("caps a long frame so a shot is still drawn after a stall", () => {
    const { scene, effects } = drawn(SHOT);
    effects.step(5);
    expect(counts(scene)).toEqual([1, 0, 1]);
  });

  it("holds a 300-unit fight's worth of live shots", () => {
    const shotsPerTick = 40;
    const liveTicks = Math.ceil(IMPACT_SECONDS * 20);
    expect(FIRE_POOL_SIZE).toBeGreaterThanOrEqual(shotsPerTick * liveTicks);
  });

  it("drops the oldest effects first when the pool is full", () => {
    const scene = newScene();
    const effects = createFireEffects(scene);
    effects.fire({ own: true, from: { x: 1, y: 1 }, to: { x: 9, y: 1 } });
    for (let n = 0; n < FIRE_POOL_SIZE; n++) {
      effects.fire({ own: true, from: { x: 2, y: 2 }, to: { x: 9, y: 2 } });
    }
    effects.step(0);
    expect(mesh(scene, "tracers-own").thinInstanceCount).toBe(FIRE_POOL_SIZE);
    const starts = mesh(scene, "tracers-own")
      .thinInstanceGetWorldMatrices()
      .map((matrix) => matrix.m[12]);
    expect(new Set(starts)).toEqual(new Set([2]));
  });

  it("removes its meshes on dispose", () => {
    const scene = newScene();
    createFireEffects(scene).dispose();
    for (const name of ["tracers-own", "tracers-foe", "impacts"]) {
      expect(scene.getMeshByName(name)).toBeNull();
    }
  });
});
