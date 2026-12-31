import { defineConfig } from "vitest/config";
import { TEST_WORKER_HEAP_MB } from "./tests/workerHeap";

export default defineConfig({
  base: "./",
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 1300,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "babylon",
              test: /node_modules[\\/]@babylonjs[\\/](?!core[\\/]ShadersWGSL)/,
            },
          ],
        },
      },
    },
  },
  worker: { format: "es" },
  test: {
    include: ["tests/**/*.test.ts"],
    execArgv: [`--max-old-space-size=${String(TEST_WORKER_HEAP_MB)}`],
    environment: "node",
    coverage: {
      provider: "v8",
      include: [
        "src/sim/**",
        "src/ai/**",
        "src/data/**",
        "src/shared/**",
        "src/game/**",
        "src/worker/**",
        "src/ui/**/*.ts",
        "src/render/**/*.ts",
      ],
      thresholds: { lines: 85, functions: 85, branches: 80, statements: 85, perFile: true },
    },
  },
});
