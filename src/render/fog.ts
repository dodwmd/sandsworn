import { EXPLORED, HIDDEN, VISIBLE } from "../shared/fogState";

export const HIDDEN_ALPHA = 255;
export const EXPLORED_ALPHA = 140;
export const VISIBLE_ALPHA = 0;

const ALPHA_BY_STATE: readonly number[] = (() => {
  const table: number[] = [];
  table[HIDDEN] = HIDDEN_ALPHA;
  table[EXPLORED] = EXPLORED_ALPHA;
  table[VISIBLE] = VISIBLE_ALPHA;
  return table;
})();
const ALPHA_CHANNEL = 3;
const CHANNELS = 4;

function alphaFor(state: number): number {
  const alpha = state >= 0 && state < ALPHA_BY_STATE.length ? ALPHA_BY_STATE[state] : undefined;
  if (alpha === undefined) throw new RangeError(`unknown fog state ${String(state)}`);
  return alpha;
}

function requireSize(actual: number, expected: number, what: string): void {
  if (actual !== expected) {
    throw new RangeError(`${what} has length ${String(actual)}, expected ${String(expected)}`);
  }
}

function requireDimension(value: number, what: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`${what} must be a non-negative integer, got ${String(value)}`);
  }
}

export function fogOverlay(
  states: Uint8Array,
  width: number,
  height: number,
  out?: Uint8ClampedArray,
): Uint8ClampedArray {
  requireDimension(width, "width");
  requireDimension(height, "height");
  const cells = width * height;
  requireSize(states.length, cells, "fog states");
  const buffer = out ?? new Uint8ClampedArray(cells * CHANNELS);
  requireSize(buffer.length, cells * CHANNELS, "output buffer");
  for (let i = 0; i < cells; i++) {
    const at = i * CHANNELS;
    buffer[at] = 0;
    buffer[at + 1] = 0;
    buffer[at + 2] = 0;
    buffer[at + ALPHA_CHANNEL] = alphaFor(states[i]);
  }
  return buffer;
}
