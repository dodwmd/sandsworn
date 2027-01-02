import process from "node:process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { readHookInput } from "./readHookInput.mjs";

const GUARDED_TOOLS = new Set(["Write", "Edit"]);
const PROTECTED_FILE = /(^|\/)tests\/golden\/hashes\.json$/;
const LINT_DISABLE = "eslint-disable";

/** @param {string} text */
const occurrences = (text) => text.split(LINT_DISABLE).length - 1;

/** @param {string} filePath */
function canonicalPath(filePath) {
  const absolute = resolve(filePath);
  if (existsSync(absolute)) return realpathSync(absolute);
  const parent = dirname(absolute);
  return existsSync(parent) ? join(realpathSync(parent), basename(absolute)) : absolute;
}

/** @param {string} path */
function currentText(path) {
  return existsSync(path) ? readFileSync(path, "utf8") : "";
}

/**
 * @param {string} text
 * @param {import("./readHookInput.mjs").ToolInput} edit
 */
function replaceText(text, { old_string: from = "", new_string: to = "", replace_all: all }) {
  if (from === "") return text + to;
  if (all === true) return text.split(from).join(to);
  const at = text.indexOf(from);
  return at < 0 ? text : text.slice(0, at) + to + text.slice(at + from.length);
}

/**
 * @param {string} toolName
 * @param {import("./readHookInput.mjs").ToolInput} toolInput
 * @param {string} before
 */
function textAfter(toolName, toolInput, before) {
  if (toolName !== "Write") return replaceText(before, toolInput);
  return typeof toolInput.content === "string" ? toolInput.content : "";
}

/** @param {unknown} content */
const isTextOrAbsent = (content) => content === undefined || typeof content === "string";

/**
 * @param {string} toolName
 * @param {import("./readHookInput.mjs").ToolInput | undefined} toolInput
 */
function violation(toolName, toolInput) {
  if (typeof toolInput?.file_path !== "string") return "The edit names no file_path.";
  const path = canonicalPath(toolInput.file_path);
  if (PROTECTED_FILE.test(path.split("\\").join("/"))) {
    return "tests/golden/hashes.json changes only through `make golden-update`.";
  }
  if (toolName === "Write" && !isTextOrAbsent(toolInput.content)) {
    return "The Write content is not text, so the edit cannot be checked.";
  }
  const before = currentText(path);
  if (occurrences(textAfter(toolName, toolInput, before)) > occurrences(before)) {
    return "Never disable a lint rule: fix the code instead of adding eslint-disable.";
  }
  return undefined;
}

const input = await readHookInput();
const toolName = input?.tool_name ?? "";
const reason = input
  ? GUARDED_TOOLS.has(toolName) && violation(toolName, input.tool_input)
  : "The hook input is not a JSON object, so the edit cannot be checked.";
if (reason) {
  process.stderr.write(`${reason}\n`);
  process.exit(2);
}
