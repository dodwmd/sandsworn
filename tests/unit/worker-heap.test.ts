import { getHeapStatistics } from "node:v8";
import { describe, expect, it } from "vitest";
import { TEST_WORKER_HEAP_MB } from "../workerHeap";

const MB = 1024 * 1024;
const YOUNG_GENERATION_ALLOWANCE_MB = 128;

describe("vitest worker heap cap", () => {
  it("runs this worker with the configured old-space limit", () => {
    const limitMb = getHeapStatistics().heap_size_limit / MB;
    expect(limitMb).toBeGreaterThanOrEqual(TEST_WORKER_HEAP_MB);
    expect(limitMb).toBeLessThan(TEST_WORKER_HEAP_MB + YOUNG_GENERATION_ALLOWANCE_MB);
  });
});
