import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), "../../scripts/source-hash.sh");
const dir = mkdtempSync(join(tmpdir(), "hash-"));
const repo = join(dir, "repo");
const HASH_INPUTS = [
  "src/main.ts",
  "src/a/b/c/deep.ts",
  "public/logo.svg",
  "public/a/b/c/deep.png",
  "index.html",
  "vite.config.ts",
  "pnpm-lock.yaml",
  "tests/workerHeap.ts",
  "tsconfig.json",
  "package.json",
];

const SORT =
  (process.env.PATH ?? "")
    .split(":")
    .map((entry) => join(entry, "sort"))
    .find((candidate) => existsSync(candidate)) ?? "sort";

const writeExecutable = (path: string, body: string): void => {
  writeFileSync(path, `#!/usr/bin/env bash\n${body}\n`);
  chmodSync(path, 0o755);
};

const hashOf = (env: Record<string, string> = {}): string =>
  spawnSync(join(repo, "scripts/source-hash.sh"), [], {
    cwd: repo,
    env: { ...process.env, ...env },
    encoding: "utf8",
  }).stdout.trim();

beforeEach(() => {
  rmSync(repo, { recursive: true, force: true });
  mkdirSync(join(repo, "scripts"), { recursive: true });
  copyFileSync(SCRIPT, join(repo, "scripts/source-hash.sh"));
  chmodSync(join(repo, "scripts/source-hash.sh"), 0o755);
  for (const path of HASH_INPUTS) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), "original");
  }
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const reversedFindPath = (): string => {
  const reversed = join(dir, "reversed");
  mkdirSync(reversed, { recursive: true });
  writeExecutable(join(reversed, "find"), 'PATH="${PATH#*:}" find "$@" | LC_ALL=C sort -z -r');
  return `${reversed}:${process.env.PATH ?? ""}`;
};

const orderOf = (locale: string): string =>
  spawnSync(SORT, ["-z"], {
    input: "src/B.ts\0src/a.ts\0",
    env: { LC_ALL: locale },
    encoding: "utf8",
  }).stdout;

const COLLATING_CANDIDATES = [
  "en_US.UTF-8",
  "en_US.utf8",
  "en_GB.UTF-8",
  "de_DE.UTF-8",
  "es_AR.utf8",
];

const collatingLocale = (): string | undefined =>
  COLLATING_CANDIDATES.find((name) => orderOf(name) !== orderOf("C"));

const addFile = (path: string): void => {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), "added");
};

interface HashProperty {
  name: string;
  mutate?: () => void;
  env?: () => Record<string, string>;
  hashChanges: boolean;
}

const sameLengthEdits: HashProperty[] = HASH_INPUTS.map((path) => ({
  name: `same-length content change of ${path}`,
  mutate: () => {
    writeFileSync(join(repo, path), "Original");
  },
  hashChanges: true,
}));

const HASH_PROPERTIES: HashProperty[] = [
  ...sameLengthEdits,
  {
    name: "file added under src",
    mutate: () => {
      addFile("src/added.ts");
    },
    hashChanges: true,
  },
  {
    name: "file added 4 levels under src",
    mutate: () => {
      addFile("src/x/y/z/new.ts");
    },
    hashChanges: true,
  },
  {
    name: "file added 4 levels under public",
    mutate: () => {
      addFile("public/x/y/z/new.png");
    },
    hashChanges: true,
  },
  {
    name: "rename of public/logo.svg, content unchanged",
    mutate: () => {
      renameSync(join(repo, "public/logo.svg"), join(repo, "public/logo2.svg"));
    },
    hashChanges: true,
  },
  {
    name: "rename of src/main.ts, content unchanged",
    mutate: () => {
      renameSync(join(repo, "src/main.ts"), join(repo, "src/main2.ts"));
    },
    hashChanges: true,
  },
  {
    name: "mtime-only change",
    mutate: () => {
      utimesSync(join(repo, "src/main.ts"), new Date(0), new Date(86_400_000));
    },
    hashChanges: false,
  },
  {
    name: "unrelated file outside the inputs",
    mutate: () => {
      addFile("README.md");
    },
    hashChanges: false,
  },
  {
    name: "reversed find order",
    env: () => ({ PATH: reversedFindPath() }),
    hashChanges: false,
  },
];

describe("source hash", () => {
  it("is a sha256", () => {
    expect(hashOf()).toMatch(/^[0-9a-f]{64}$/);
  });

  it.each(HASH_PROPERTIES)("$name", ({ mutate, env, hashChanges }) => {
    const before = hashOf();
    mutate?.();
    const after = hashOf(env?.());
    if (hashChanges) expect(after).not.toBe(before);
    else expect(after).toBe(before);
  });

  it("is the same under a collating locale as under LC_ALL=C", (context) => {
    const locale = collatingLocale();
    if (locale === undefined) {
      process.stderr.write(
        "SKIPPED locale hash test: no UTF-8 locale orders src/B.ts and src/a.ts differently from C\n",
      );
      context.skip();
      return;
    }
    expect(orderOf(locale)).not.toBe(orderOf("C"));
    writeFileSync(join(repo, "src/B.ts"), "upper");
    writeFileSync(join(repo, "src/a.ts"), "lower");
    const baseline = hashOf({ LC_ALL: "C" });
    expect(hashOf({ LC_ALL: locale })).toBe(baseline);
  });
});
