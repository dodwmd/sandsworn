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

export interface FireEnd {
  readonly x: number;
  readonly y: number;
}

export interface Shot {
  readonly own: boolean;
  readonly from?: FireEnd;
  readonly to?: FireEnd;
}

export interface FireEffects {
  fire(shot: Shot): void;
  step(deltaSeconds: number): void;
  dispose(): void;
}

/** Room for 40 shots a tick for the whole 0.45 s an impact lives; the oldest effect is overwritten first. */
export const FIRE_POOL_SIZE = 512;

const NO_TRACER = 0;
const OWN_TRACER = 1;
const HOSTILE_TRACER = 2;
const OWN_COLOUR = new Color4(0.3, 1, 0.95, 1);
const HOSTILE_COLOUR = new Color4(1, 0.25, 0.9, 1);
const FLASH_COLOUR = new Color4(1, 1, 0.7, 0.9);

class Pool {
  readonly ages = new Float32Array(FIRE_POOL_SIZE).fill(Infinity);
  readonly tracerSides = new Uint8Array(FIRE_POOL_SIZE);
  readonly lines = new Float32Array(FIRE_POOL_SIZE * 4);
  readonly flashes = new Float32Array(FIRE_POOL_SIZE * 2);
  cursor = 0;
}

function record(pool: Pool, shot: Shot): void {
  const { from, to } = shot;
  const flash = to ?? from;
  if (!flash) return;
  const slot = pool.cursor;
  pool.cursor = (slot + 1) % FIRE_POOL_SIZE;
  pool.ages[slot] = 0;
  pool.flashes[slot * 2] = flash.x;
  pool.flashes[slot * 2 + 1] = flash.y;
  pool.tracerSides[slot] = NO_TRACER;
  if (!from || !to) return;
  pool.tracerSides[slot] = shot.own ? OWN_TRACER : HOSTILE_TRACER;
  const at = slot * 4;
  pool.lines[at] = from.x;
  pool.lines[at + 1] = from.y;
  pool.lines[at + 2] = to.x;
  pool.lines[at + 3] = to.y;
}

function drawTracers(batch: OverlayBatch, pool: Pool, strip: Strip, side: number): void {
  let count = 0;
  for (let slot = 0; slot < FIRE_POOL_SIZE; slot++) {
    const age = pool.ages[slot];
    if (pool.tracerSides[slot] !== side || age >= TRACER_SECONDS) continue;
    strip.fromX = pool.lines[slot * 4];
    strip.fromZ = pool.lines[slot * 4 + 1];
    strip.toX = pool.lines[slot * 4 + 2];
    strip.toZ = pool.lines[slot * 4 + 3];
    writeStrip(batch, count++, strip, tracerWidth(age));
  }
  publishInstances(batch, count);
}

function drawImpacts(batch: OverlayBatch, pool: Pool): void {
  let count = 0;
  for (let slot = 0; slot < FIRE_POOL_SIZE; slot++) {
    const age = pool.ages[slot];
    if (age >= IMPACT_SECONDS) continue;
    writeInstance(batch, count, pool.flashes[slot * 2], pool.flashes[slot * 2 + 1]);
    scaleInstance(batch, count++, impactScale(age));
  }
  publishInstances(batch, count);
}

function pooledBatch(
  scene: Scene,
  name: string,
  shape: "tracer" | "flash",
  colour: Color4,
): OverlayBatch {
  const geometry = shape === "tracer" ? tracerGeometry() : flashGeometry();
  const batch = createOverlayBatch(scene, name, geometry, colour);
  reserveInstances(batch, FIRE_POOL_SIZE);
  publishInstances(batch, 0);
  return batch;
}

export function createFireEffects(scene: Scene): FireEffects {
  const own = pooledBatch(scene, "tracers-own", "tracer", OWN_COLOUR);
  const hostile = pooledBatch(scene, "tracers-foe", "tracer", HOSTILE_COLOUR);
  const impacts = pooledBatch(scene, "impacts", "flash", FLASH_COLOUR);
  const pool = new Pool();
  const strip: Strip = { fromX: 0, fromZ: 0, toX: 0, toZ: 0 };
  let liveSeconds = 0;
  let dirty = false;
  return {
    fire(shot) {
      record(pool, shot);
      liveSeconds = IMPACT_SECONDS;
      dirty = true;
    },
    step(deltaSeconds) {
      if (liveSeconds <= 0 && !dirty) return;
      const elapsed = Math.min(deltaSeconds, MAX_STEP_SECONDS);
      liveSeconds -= elapsed;
      dirty = false;
      for (let slot = 0; slot < FIRE_POOL_SIZE; slot++) pool.ages[slot] += elapsed;
      drawTracers(own, pool, strip, OWN_TRACER);
      drawTracers(hostile, pool, strip, HOSTILE_TRACER);
      drawImpacts(impacts, pool);
    },
    dispose() {
      for (const batch of [own, hostile, impacts]) disposeOverlayBatch(batch);
    },
  };
}
