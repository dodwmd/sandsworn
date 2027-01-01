import { existsSync, realpathSync } from "node:fs";
import { join, relative } from "node:path";
import { spawnSync } from "node:child_process";
import { readHookInput } from "./readHookInput.mjs";

const FORMATTED_FILE = /^(src|tests)\/.+\.ts$/;
const PRETTIER_TIMEOUT_MS = 20000;

function projectRelativePath(projectDir, filePath) {
  if (typeof filePath !== "string" || !existsSync(filePath)) return undefined;
  return relative(realpathSync(projectDir), realpathSync(filePath)).split("\\").join("/");
}

const input = await readHookInput();
const projectDir = process.env.CLAUDE_PROJECT_DIR ?? input.cwd;
if (typeof projectDir === "string" && existsSync(projectDir)) {
  const prettier = join(projectDir, "node_modules", ".bin", "prettier");
  const relativePath = projectRelativePath(projectDir, input.tool_input?.file_path);
  if (relativePath && FORMATTED_FILE.test(relativePath)) {
    spawnSync(prettier, ["--write", "--log-level", "warn", relativePath], {
      cwd: projectDir,
      stdio: "inherit",
      timeout: PRETTIER_TIMEOUT_MS,
    });
  }
}
