import { readHookInput, editedTexts } from "./readHookInput.mjs";

const PROTECTED_FILE = /(^|[\\/])tests[\\/]golden[\\/]hashes\.json$/;
const LINT_DISABLE = "eslint-disable";

const occurrences = (text) => text.split(LINT_DISABLE).length - 1;
const addsLintDisable = ({ before, after }) => occurrences(after) > occurrences(before);

function violation(toolInput) {
  const path = typeof toolInput?.file_path === "string" ? toolInput.file_path : "";
  if (PROTECTED_FILE.test(path)) {
    return "tests/golden/hashes.json changes only through `make golden-update`.";
  }
  if (editedTexts(toolInput).some(addsLintDisable)) {
    return "Never disable a lint rule: fix the code instead of adding eslint-disable.";
  }
  return undefined;
}

const input = await readHookInput();
const reason = violation(input.tool_input);
if (reason) {
  process.stderr.write(`${reason}\n`);
  process.exit(2);
}
