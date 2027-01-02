import { defineConfig } from "vitest/config";
import { TEST_WORKER_EXEC_ARGV } from "./tests/workerHeap.ts";
import { testProjects } from "./tests/projects.ts";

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
    execArgv: TEST_WORKER_EXEC_ARGV,
    projects: testProjects(),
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
