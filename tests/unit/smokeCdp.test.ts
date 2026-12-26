import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connect } from "../smoke/cdp.ts";
import { FakeWebSocket } from "./support/fakeWebSocket";

function remote(): FakeWebSocket {
  const socket = FakeWebSocket.opened.at(-1);
  if (!socket) throw new Error("no socket was opened");
  return socket;
}

beforeEach(() => {
  vi.stubGlobal("WebSocket", FakeWebSocket);
});

afterEach(() => {
  vi.unstubAllGlobals();
  FakeWebSocket.opened.length = 0;
});

describe("smoke cdp client", () => {
  it("rejects a pending call when the socket closes mid-call", async () => {
    const page = await connect("wss://fake");
    const call = page.send("Runtime.enable");
    remote().close();
    await expect(call).rejects.toThrow(/Runtime.enable: .*closed/);
  });

  it("rejects a pending call when the socket fails mid-call", async () => {
    const page = await connect("wss://fake");
    const call = page.send("Runtime.enable");
    remote().fail();
    await expect(call).rejects.toThrow(/Runtime.enable: .*failed/);
  });

  it("rejects a call made after the connection is gone", async () => {
    const page = await connect("wss://fake");
    remote().close();
    await expect(page.send("Page.enable")).rejects.toThrow(/Page.enable: .*closed/);
  });

  it("rejects a call that gets no reply within the timeout", async () => {
    const page = await connect("wss://fake", 20);
    await expect(page.send("Page.enable")).rejects.toThrow(/Page.enable: no reply within 20 ms/);
  });

  it("resolves a call with the matching reply", async () => {
    const page = await connect("wss://fake");
    const call = page.send("Page.enable");
    remote().dispatchEvent(new MessageEvent("message", { data: '{"id":1,"result":{"ok":true}}' }));
    await expect(call).resolves.toEqual({ ok: true });
  });

  it("rejects a call with the method and message of an error reply", async () => {
    const page = await connect("wss://fake");
    const call = page.send("Page.navigate");
    remote().dispatchEvent(
      new MessageEvent("message", { data: '{"id":1,"error":{"message":"Cannot navigate"}}' }),
    );
    await expect(call).rejects.toThrow("Page.navigate: Cannot navigate");
  });

  it("resolves a reply without a result as an empty object", async () => {
    const page = await connect("wss://fake");
    const call = page.send("Page.enable");
    remote().dispatchEvent(new MessageEvent("message", { data: '{"id":1}' }));
    await expect(call).resolves.toEqual({});
  });

  it("delivers an event without params as an empty object", async () => {
    const page = await connect("wss://fake");
    const seen: [string, Record<string, unknown>][] = [];
    page.onEvent((method, params) => seen.push([method, params]));
    remote().dispatchEvent(
      new MessageEvent("message", { data: '{"method":"Page.loadEventFired"}' }),
    );
    expect(seen).toEqual([["Page.loadEventFired", {}]]);
  });

  describe("call timers", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("leaves no timer running after a reply", async () => {
      const page = await connect("wss://fake");
      const call = page.send("Page.enable");
      expect(vi.getTimerCount()).toBe(1);
      remote().dispatchEvent(new MessageEvent("message", { data: '{"id":1,"result":{}}' }));
      await call;
      expect(vi.getTimerCount()).toBe(0);
    });

    it("leaves no timer running after the connection closes", async () => {
      const page = await connect("wss://fake");
      const first = expect(page.send("Page.enable")).rejects.toThrow();
      const second = expect(page.send("Runtime.enable")).rejects.toThrow();
      remote().close();
      await Promise.all([first, second]);
      expect(vi.getTimerCount()).toBe(0);
    });

    async function settledAfter(
      page: Awaited<ReturnType<typeof connect>>,
      timeoutMs: number | undefined,
      underMs: number,
      overMs: number,
    ): Promise<[boolean, boolean]> {
      let settled = false;
      const call = page.send("Page.enable", {}, timeoutMs).catch(() => undefined);
      void call.then(() => {
        settled = true;
      });
      await vi.advanceTimersByTimeAsync(underMs);
      const under = settled;
      await vi.advanceTimersByTimeAsync(overMs);
      return [under, settled];
    }

    it("gives up on a per-call timeout exactly at the bound", async () => {
      const page = await connect("wss://fake", 60000);
      expect(await settledAfter(page, 20, 19, 1)).toEqual([false, true]);
    });

    it("gives up on the connection default exactly at the bound", async () => {
      const page = await connect("wss://fake", 1000);
      expect(await settledAfter(page, undefined, 999, 1)).toEqual([false, true]);
    });

    it("uses 30000 ms when no timeout is given anywhere", async () => {
      const page = await connect("wss://fake");
      expect(await settledAfter(page, undefined, 29999, 1)).toEqual([false, true]);
    });

    it("reports the per-call timeout in the message", async () => {
      const page = await connect("wss://fake", 60000);
      const call = expect(page.send("Page.captureScreenshot", {}, 20)).rejects.toThrow(
        /Page.captureScreenshot: no reply within 20 ms/,
      );
      await vi.advanceTimersByTimeAsync(20);
      await call;
    });
  });
});
