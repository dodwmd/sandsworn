import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import config from "../../vite.config";
import { importsBareBabylonCore } from "./support/bareBabylonImport";

const build = config.build;

function babylonGroup(): { name: unknown; test: unknown } {
  const output = build?.rolldownOptions?.output;
  const single = Array.isArray(output) ? output[0] : output;
  const splitting = single?.codeSplitting;
  const group = typeof splitting === "object" ? splitting.groups?.[0] : undefined;
  return { name: group?.name, test: group?.test };
}

function matchesBabylonChunk(path: string): boolean {
  const { test } = babylonGroup();
  return test instanceof RegExp && test.test(path);
}

describe("vite production config", () => {
  it("serves from a relative base so the build works under a subpath", () => {
    expect(config.base).toBe("./");
  });

  it("targets the same ES version as the tsconfig", () => {
    const tsconfig = JSON.parse(readFileSync("tsconfig.json", "utf8")) as {
      compilerOptions: { target: string };
    };
    expect(String(build?.target).toLowerCase()).toBe(tsconfig.compilerOptions.target.toLowerCase());
  });

  it("emits workers as ES modules for new Worker(url, { type: module })", () => {
    expect(config.worker?.format).toBe("es");
  });

  it("names the vendor chunk babylon", () => {
    expect(babylonGroup().name).toBe("babylon");
  });

  it.each([
    "/app/node_modules/@babylonjs/core/scene.js",
    "/app/node_modules/.pnpm/@babylonjs+core@9.40.0/node_modules/@babylonjs/core/Meshes/mesh.js",
    "/app/node_modules/@babylonjs/loaders/glTF/index.js",
    "C:\\app\\node_modules\\@babylonjs\\core\\scene.js",
  ])("puts %s in the babylon chunk", (path) => {
    expect(matchesBabylonChunk(path)).toBe(true);
  });

  it.each([
    "/app/node_modules/@babylonjs/core/ShadersWGSL/default.fragment.js",
    "/app/node_modules/.pnpm/@babylonjs+core@9.40.0/node_modules/@babylonjs/core/ShadersWGSL/ShadersInclude/a.js",
  ])("keeps the WebGPU-only shaders in %s out of the eagerly loaded babylon chunk", (path) => {
    expect(matchesBabylonChunk(path)).toBe(false);
  });

  it.each(["/app/src/main.ts", "/app/src/render/camera.ts", "/app/node_modules/vite/client.js"])(
    "keeps %s out of the babylon chunk",
    (path) => {
      expect(matchesBabylonChunk(path)).toBe(false);
    },
  );

  it("sets the chunk size warning limit to 1300 kB because the babylon chunk is large by design", () => {
    expect(build?.chunkSizeWarningLimit).toBe(1300);
  });
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return path.endsWith(".ts") ? [path] : [];
  });
}

describe("bare babylon import matcher", () => {
  it.each([
    ['import { Scene } from "@babylonjs/core";', "static double quotes"],
    ["import { Scene } from '@babylonjs/core';", "static single quotes"],
    ['import type { Scene } from "@babylonjs/core";', "type import"],
    ['export * from "@babylonjs/core";', "export star"],
    ['export { Scene } from "@babylonjs/core";', "named re-export"],
    ['const core = await import("@babylonjs/core");', "dynamic import"],
    ['import "@babylonjs/core";', "side-effect import"],
    ['import {\n  Scene,\n  Mesh,\n} from\n  "@babylonjs/core";', "multi-line"],
    ['import { Scene } from "@babylonjs/core/index";', "explicit index"],
    ['import { Scene } from "@babylonjs/core/index.js";', "index with extension"],
    ['import { Scene } from "@babylonjs/core/";', "trailing slash"],
    ['// import { Scene } from "@babylonjs/core";', "commented-out import (flagged on purpose)"],
  ])("flags %s (%s)", (source) => {
    expect(importsBareBabylonCore(source)).toBe(true);
  });

  it.each([
    'import { Scene } from "@babylonjs/core/scene";',
    'import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";',
    'await import("@babylonjs/core/scene");',
    'import "@babylonjs/core/Engines/engine";',
    'import { X } from "@babylonjs/coreish";',
  ])("allows deep path %s", (source) => {
    expect(importsBareBabylonCore(source)).toBe(false);
  });
});

describe("babylon imports", () => {
  it("scans a non-empty src tree", () => {
    expect(sourceFiles("src").length).toBeGreaterThan(0);
  });

  it("uses deep paths only so tree-shaking works", () => {
    const offenders = sourceFiles("src").filter((file) =>
      importsBareBabylonCore(readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});
