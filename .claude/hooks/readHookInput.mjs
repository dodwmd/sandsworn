import { Buffer } from "node:buffer";
import process from "node:process";

/**
 * @typedef {object} ToolInput
 * @property {unknown} [file_path]
 * @property {unknown} [content]
 * @property {string} [old_string]
 * @property {string} [new_string]
 * @property {boolean} [replace_all]
 */

/**
 * @typedef {object} HookInput
 * @property {string} [tool_name]
 * @property {ToolInput} [tool_input]
 */

/**
 * @param {AsyncIterable<Buffer | string>} [stream]
 * @returns {Promise<HookInput | undefined>}
 */
export async function readHookInput(stream = process.stdin) {
  /** @type {Buffer[]} */
  const chunks = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  try {
    const parsed = /** @type {unknown} */ (JSON.parse(Buffer.concat(chunks).toString("utf8")));
    const isObject = typeof parsed === "object" && parsed !== null && !Array.isArray(parsed);
    return isObject ? /** @type {HookInput} */ (parsed) : undefined;
  } catch {
    return undefined;
  }
}
