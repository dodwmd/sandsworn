import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connect, type Cdp } from "../smoke/cdp.ts";
import {
  runCapturingFailure,
  saveFailureScreenshot,
  type FailureCapture,
} from "../smoke/failureShot.ts";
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
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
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

  it("asks for a PNG", async () => {
    const page = pageReplying(() => Promise.resolve({ data: PNG_BASE64 }));
    await saveFailureScreenshot(page, join(dir, "shot.png"), log);
    expect(send.mock.calls[0]?.slice(0, 2)).toEqual(["Page.captureScreenshot", { format: "png" }]);
  });

  it("writes nothing and says so when no page exists", async () => {
    const path = join(dir, "shot.png");
    await saveFailureScreenshot(undefined, path, log);
    expect(existsSync(path)).toBe(false);
    expect(notes.join("\n")).toMatch(/no browser page/);
  });

  it.each([undefined, ""])("does nothing when the screenshot path is %j", async (path) => {
    const page = pageReplying(() => Promise.resolve({ data: PNG_BASE64 }));
    await saveFailureScreenshot(page, path, log);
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
    vi.stubGlobal("WebSocket", FakeWebSocket);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    FakeWebSocket.opened.length = 0;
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

function capture(path: string | undefined, interrupted = false): FailureCapture {
  return { path, log, interrupted: () => interrupted };
}

describe("runCapturingFailure ordering", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("waits for the screenshot reply before rethrowing the original error", async () => {
    const path = join(dir, "s.png");
    const order: string[] = [];
    const page = pageReplying(
      () =>
        new Promise((done) => {
          setTimeout(() => {
            order.push("written");
            done({ data: PNG_BASE64 });
          }, 1000);
        }),
    );
    const original = new Error("playThrough exploded");
    const failing = runCapturingFailure((holder) => {
      holder.page = page;
      return Promise.reject(original);
    }, capture(path));
    const outcome = failing.catch((error: unknown) => {
      order.push("rejected");
      return error;
    });
    await vi.advanceTimersByTimeAsync(999);
    expect(order).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(await outcome).toBe(original);
    expect(order).toEqual(["written", "rejected"]);
    expect(readFileSync(path, "utf8")).toBe("png-bytes");
  });
});

describe("runCapturingFailure", () => {
  it("returns the result and takes no screenshot on success", async () => {
    const result = await runCapturingFailure(
      () => Promise.resolve(["fine"]),
      capture(join(dir, "s.png")),
    );
    expect(result).toEqual(["fine"]);
    expect(notes).toEqual([]);
  });

  it("rethrows the original error even when the screenshot fails too", async () => {
    const page = pageReplying(() => Promise.reject(new Error("shot failed")));
    const original = new Error("cdp broke");
    const failing = runCapturingFailure(
      (holder) => {
        holder.page = page;
        return Promise.reject(original);
      },
      capture(join(dir, "s.png")),
    );
    await expect(failing).rejects.toBe(original);
  });

  it("notes a missing page and rethrows when Chrome never launched", async () => {
    const original = new Error("browser exited before listening");
    const failing = runCapturingFailure(
      () => Promise.reject(original),
      capture(join(dir, "s.png")),
    );
    await expect(failing).rejects.toBe(original);
    expect(notes.join("\n")).toMatch(/no browser page/);
    expect(existsSync(join(dir, "s.png"))).toBe(false);
  });

  it("takes no screenshot and prints nothing when an interrupt has started", async () => {
    const page = pageReplying(() => Promise.resolve({ data: PNG_BASE64 }));
    const original = new Error("Page.enable: the browser connection failed");
    const failing = runCapturingFailure(
      (holder) => {
        holder.page = page;
        return Promise.reject(original);
      },
      capture(join(dir, "s.png"), true),
    );
    await expect(failing).rejects.toBe(original);
    expect(send).not.toHaveBeenCalled();
    expect(notes).toEqual([]);
  });
});
