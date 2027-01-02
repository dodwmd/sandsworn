import process from "node:process";
import { existsSync, realpathSync } from "node:fs";
import { join, relative } from "node:path";
import { spawnSync } from "node:child_process";
import { readHookInput } from "./readHookInput.mjs";

const FORMATTED_FILE = /^(?:\.claude\/worktrees\/([^/]+)\/)?((?:src|tests)\/.+\.ts)$/;
const PRETTIER_TIMEOUT_MS = 20000;

/**
 * @param {string} projectDir
 * @param {unknown} filePath
 */
function treeAndFile(projectDir, filePath) {
  if (typeof filePath !== "string" || !existsSync(filePath)) return undefined;
  const project = realpathSync(projectDir);
  const relativePath = relative(project, realpathSync(filePath)).split("\\").join("/");
  const match = FORMATTED_FILE.exec(relativePath);
  if (!match) return undefined;
  const root = match[1] ? join(project, ".claude", "worktrees", match[1]) : project;
  return { root, file: match[2] };
}

const input = await readHookInput();
const projectDir = process.env.CLAUDE_PROJECT_DIR;
if (projectDir && existsSync(projectDir)) {
  const target = treeAndFile(projectDir, input?.tool_input?.file_path);
  if (target) {
    const prettier = join(target.root, "node_modules", ".bin", "prettier");
    const options = {
      cwd: target.root,
      stdio: /** @type {"inherit"} */ ("inherit"),
      timeout: PRETTIER_TIMEOUT_MS,
    };
    spawnSync(prettier, ["--write", "--log-level", "warn", target.file], options);
  }
}
