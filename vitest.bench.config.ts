import { defineConfig } from "vitest/config";
import { TEST_WORKER_EXEC_ARGV } from "./tests/workerHeap.ts";

export default defineConfig({
  test: {
    include: ["tests/perf/**/*.bench.ts"],
    execArgv: TEST_WORKER_EXEC_ARGV,
    environment: "node",
    testTimeout: 120_000,
  },
});
