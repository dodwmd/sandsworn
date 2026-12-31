import { getHeapStatistics } from "node:v8";
import { describe, expect, it } from "vitest";
import benchConfig from "../../vitest.bench.config.ts";
import testConfig from "../../vite.config.ts";
import { TEST_WORKER_EXEC_ARGV, TEST_WORKER_HEAP_MB } from "../workerHeap.ts";

const MB = 1024 * 1024;
const YOUNG_GENERATION_ALLOWANCE_MB = 128;

describe("vitest worker heap cap", () => {
  it("runs this worker with the configured old-space limit", () => {
    const limitMb = getHeapStatistics().heap_size_limit / MB;
    expect(limitMb).toBeGreaterThanOrEqual(TEST_WORKER_HEAP_MB);
    expect(limitMb).toBeLessThan(TEST_WORKER_HEAP_MB + YOUNG_GENERATION_ALLOWANCE_MB);
  });

  it("gives test and bench workers the same cap", () => {
    expect(testConfig.test?.execArgv).toBe(TEST_WORKER_EXEC_ARGV);
    expect(benchConfig.test?.execArgv).toBe(TEST_WORKER_EXEC_ARGV);
  });
});
