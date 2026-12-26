import { defineConfig } from "vitest/config";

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
              test: /node_modules[\\/]@babylonjs[\\/]/,
            },
          ],
        },
      },
    },
  },
  worker: { format: "es" },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    coverage: {
      provider: "v8",
      include: [
        "src/sim/**",
        "src/ai/**",
        "src/data/**",
        "src/game/progress.ts",
        "src/game/interp.ts",
        "src/game/protocol.ts",
        "src/ui/minimap.ts",
        "src/ui/selection.ts",
        "src/ui/audio.ts",
      ],
      thresholds: { lines: 85, functions: 85, branches: 80, statements: 85 },
    },
  },
});
