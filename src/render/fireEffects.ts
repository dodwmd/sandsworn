import { Color4 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";
import { flashGeometry, tracerGeometry } from "./fireGeometry";
import {
  IMPACT_SECONDS,
  MAX_STEP_SECONDS,
  TRACER_SECONDS,
  impactScale,
  tracerWidth,
} from "./fireLook";
import {
  createOverlayBatch,
  disposeOverlayBatch,
  publishInstances,
  reserveInstances,
  scaleInstance,
  writeInstance,
  writeStrip,
  type OverlayBatch,
  type Strip,
} from "./overlayBatch";

export interface Shot {
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
}

export interface FireEffects {
  fire(shot: Shot): void;
  step(deltaSeconds: number): void;
  dispose(): void;
}

export const FIRE_POOL_SIZE = 128;
const VALUES_PER_SHOT = 4;

class Pool {
  readonly ages = new Float32Array(FIRE_POOL_SIZE).fill(IMPACT_SECONDS);
  readonly shots = new Float32Array(FIRE_POOL_SIZE * VALUES_PER_SHOT);
  cursor = 0;
}

function drawTracers(batch: OverlayBatch, pool: Pool, strip: Strip): void {
  let count = 0;
  for (let slot = 0; slot < FIRE_POOL_SIZE; slot++) {
    const age = pool.ages[slot];
    if (age >= TRACER_SECONDS) continue;
    const at = slot * VALUES_PER_SHOT;
    strip.fromX = pool.shots[at];
    strip.fromZ = pool.shots[at + 1];
    strip.toX = pool.shots[at + 2];
    strip.toZ = pool.shots[at + 3];
    writeStrip(batch, count++, strip, tracerWidth(age));
  }
  publishInstances(batch, count);
}

function drawImpacts(batch: OverlayBatch, pool: Pool): void {
  let count = 0;
  for (let slot = 0; slot < FIRE_POOL_SIZE; slot++) {
    const age = pool.ages[slot];
    if (age >= IMPACT_SECONDS) continue;
    const at = slot * VALUES_PER_SHOT;
    writeInstance(batch, count, pool.shots[at + 2], pool.shots[at + 3]);
    scaleInstance(batch, count++, impactScale(age));
  }
  publishInstances(batch, count);
}

export function createFireEffects(scene: Scene): FireEffects {
  const tracers = createOverlayBatch(
    scene,
    "tracers",
    tracerGeometry(),
    new Color4(1, 0.15, 0.1, 0.95),
  );
  const impacts = createOverlayBatch(scene, "impacts", flashGeometry(), new Color4(1, 1, 0.7, 0.9));
  reserveInstances(tracers, FIRE_POOL_SIZE);
  reserveInstances(impacts, FIRE_POOL_SIZE);
  const pool = new Pool();
  const strip: Strip = { fromX: 0, fromZ: 0, toX: 0, toZ: 0 };
  const redraw = (): void => {
    drawTracers(tracers, pool, strip);
    drawImpacts(impacts, pool);
  };
  let liveSeconds = 0;
  return {
    fire(shot) {
      const at = pool.cursor * VALUES_PER_SHOT;
      pool.shots[at] = shot.fromX;
      pool.shots[at + 1] = shot.fromY;
      pool.shots[at + 2] = shot.toX;
      pool.shots[at + 3] = shot.toY;
      pool.ages[pool.cursor] = 0;
      pool.cursor = (pool.cursor + 1) % FIRE_POOL_SIZE;
      liveSeconds = IMPACT_SECONDS;
      redraw();
    },
    step(deltaSeconds) {
      if (liveSeconds <= 0) return;
      const elapsed = Math.min(deltaSeconds, MAX_STEP_SECONDS);
      liveSeconds -= elapsed;
      for (let slot = 0; slot < FIRE_POOL_SIZE; slot++) pool.ages[slot] += elapsed;
      redraw();
    },
    dispose() {
      disposeOverlayBatch(tracers);
      disposeOverlayBatch(impacts);
    },
  };
}
