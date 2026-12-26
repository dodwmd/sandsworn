import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connect, type Cdp } from "../smoke/cdp.ts";
import { runCapturingFailure, saveFailureScreenshot } from "../smoke/failureShot.ts";
import { FakeWebSocket } from "./support/fakeWebSocket";

const PNG_BASE64 = Buffer.from("png-bytes").toString("base64");
const CDP_CALL_TIMEOUT_MS = 30000;

let dir = "";
let notes: string[] = [];
const log = (line: string): void => {
  notes.push(line);
};

let send = vi.fn();

function pageReplying(reply: () => Promise<Record<string, unknown>>): Cdp {
  send = vi.fn(reply);
  return { send, onEvent: vi.fn(), close: vi.fn() };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ssw-shot-"));
  notes = [];
  vi.stubGlobal("WebSocket", FakeWebSocket);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.unstubAllGlobals();
  FakeWebSocket.opened.length = 0;
});

describe("failure screenshot", () => {
  it("writes the PNG when a page exists", async () => {
    const path = join(dir, "shot.png");
    const page = pageReplying(() => Promise.resolve({ data: PNG_BASE64 }));
    await saveFailureScreenshot(page, path, log);
    expect(readFileSync(path, "utf8")).toBe("png-bytes");
    expect(notes.join("\n")).toContain(path);
  });

  it("asks for the screenshot with a timeout well under the CDP call timeout", async () => {
    const page = pageReplying(() => Promise.resolve({ data: PNG_BASE64 }));
    await saveFailureScreenshot(page, join(dir, "shot.png"), log);
    const timeout = send.mock.calls[0]?.[2] as number;
    expect(timeout).toBeGreaterThan(0);
    expect(timeout).toBeLessThan(CDP_CALL_TIMEOUT_MS / 2);
  });

  it("writes nothing and says so when no page exists", async () => {
    const path = join(dir, "shot.png");
    await saveFailureScreenshot(undefined, path, log);
    expect(existsSync(path)).toBe(false);
    expect(notes.join("\n")).toMatch(/no browser page/);
  });

  it("does nothing when no screenshot path is configured", async () => {
    const page = pageReplying(() => Promise.resolve({ data: PNG_BASE64 }));
    await saveFailureScreenshot(page, undefined, log);
    expect(send).not.toHaveBeenCalled();
    expect(notes).toEqual([]);
  });

  it("reports and swallows a failing screenshot attempt", async () => {
    const path = join(dir, "shot.png");
    const page = pageReplying(() => Promise.reject(new Error("Page.captureScreenshot: gone")));
    await expect(saveFailureScreenshot(page, path, log)).resolves.toBeUndefined();
    expect(existsSync(path)).toBe(false);
    expect(notes).toEqual(["smoke: failure screenshot not written: Page.captureScreenshot: gone"]);
  });

  it("reports a non-error rejection", async () => {
    const page = pageReplying(() => Promise.reject(new Error("x")));
    send.mockRejectedValueOnce("plain text");
    await saveFailureScreenshot(page, join(dir, "shot.png"), log);
    expect(notes.join("\n")).toContain("plain text");
  });
});

describe("failure screenshot on a silent browser", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("gives up within the bound and leaves no timer alive", async () => {
    const page = await connect("wss://fake");
    const attempt = saveFailureScreenshot(page, join(dir, "shot.png"), log);
    await vi.advanceTimersByTimeAsync(CDP_CALL_TIMEOUT_MS / 2);
    await attempt;
    expect(notes.join("\n")).toMatch(/no reply within/);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("runCapturingFailure", () => {
  it("returns the result and takes no screenshot on success", async () => {
    const result = await runCapturingFailure(
      () => Promise.resolve(["fine"]),
      join(dir, "s.png"),
      log,
    );
    expect(result).toEqual(["fine"]);
    expect(notes).toEqual([]);
  });

  it("screenshots the page then rethrows the original error", async () => {
    const path = join(dir, "s.png");
    const page = pageReplying(() => Promise.resolve({ data: PNG_BASE64 }));
    const original = new Error("playThrough exploded");
    const failing = runCapturingFailure(
      (holder) => {
        holder.page = page;
        return Promise.reject(original);
      },
      path,
      log,
    );
    await expect(failing).rejects.toBe(original);
    expect(existsSync(path)).toBe(true);
  });

  it("rethrows the original error even when the screenshot fails too", async () => {
    const page = pageReplying(() => Promise.reject(new Error("shot failed")));
    const original = new Error("cdp broke");
    const failing = runCapturingFailure(
      (holder) => {
        holder.page = page;
        return Promise.reject(original);
      },
      join(dir, "s.png"),
      log,
    );
    await expect(failing).rejects.toBe(original);
  });

  it("notes a missing page and rethrows when Chrome never launched", async () => {
    const original = new Error("browser exited before listening");
    const failing = runCapturingFailure(() => Promise.reject(original), join(dir, "s.png"), log);
    await expect(failing).rejects.toBe(original);
    expect(notes.join("\n")).toMatch(/no browser page/);
    expect(existsSync(join(dir, "s.png"))).toBe(false);
  });
});
