import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it } from "vitest";
import { createFireEffects, FIRE_POOL_SIZE, type FireEffects } from "../../src/render/fireEffects";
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

const SHOT = { fromX: 2.5, fromY: 3.5, toX: 6.5, toY: 3.5 };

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
  it("shows one tracer and one impact for a shot", () => {
    const scene = newScene();
    const effects = createFireEffects(scene);
    effects.fire(SHOT);
    expect(mesh(scene, "tracers").thinInstanceCount).toBe(1);
    expect(mesh(scene, "impacts").thinInstanceCount).toBe(1);
  });

  it("lays the tracer along the shot and the impact on the target", () => {
    const scene = newScene();
    createFireEffects(scene).fire(SHOT);
    const tracer = mesh(scene, "tracers").thinInstanceGetWorldMatrices()[0].m;
    expect([tracer[0], tracer[2], tracer[12], tracer[14]]).toEqual([4, 0, 2.5, 3.5]);
    const impact = mesh(scene, "impacts").thinInstanceGetWorldMatrices()[0].m;
    expect([impact[12], impact[14]]).toEqual([6.5, 3.5]);
  });

  it("gives the tracer its width perpendicular to a diagonal shot", () => {
    const scene = newScene();
    createFireEffects(scene).fire({ fromX: 0, fromY: 0, toX: 3, toY: 4 });
    const tracer = mesh(scene, "tracers").thinInstanceGetWorldMatrices()[0].m;
    const width = tracerWidth(0);
    expect([tracer[0], tracer[2]]).toEqual([3, 4]);
    expect(tracer[8]).toBeCloseTo((-4 / 5) * width, 6);
    expect(tracer[10]).toBeCloseTo((3 / 5) * width, 6);
  });

  it("retires the tracer before the impact and then goes idle", () => {
    const scene = newScene();
    const effects = createFireEffects(scene);
    effects.fire(SHOT);
    runFrames(effects, TRACER_SECONDS + 0.01);
    expect(mesh(scene, "tracers").thinInstanceCount).toBe(0);
    expect(mesh(scene, "impacts").thinInstanceCount).toBe(1);
    runFrames(effects, IMPACT_SECONDS);
    expect(mesh(scene, "impacts").thinInstanceCount).toBe(0);
    expect(mesh(scene, "impacts").isVisible).toBe(false);
  });

  it("caps a long frame so a shot is still drawn after a stall", () => {
    const scene = newScene();
    const effects = createFireEffects(scene);
    effects.fire(SHOT);
    effects.step(5);
    expect(mesh(scene, "tracers").thinInstanceCount).toBe(1);
    expect(mesh(scene, "impacts").thinInstanceCount).toBe(1);
  });

  it("reuses its fixed pool instead of growing", () => {
    const scene = newScene();
    const effects = createFireEffects(scene);
    for (let shot = 0; shot < FIRE_POOL_SIZE + 10; shot++) effects.fire(SHOT);
    expect(mesh(scene, "tracers").thinInstanceCount).toBe(FIRE_POOL_SIZE);
  });

  it("removes its meshes on dispose", () => {
    const scene = newScene();
    createFireEffects(scene).dispose();
    expect(scene.getMeshByName("tracers")).toBeNull();
    expect(scene.getMeshByName("impacts")).toBeNull();
  });
});
