import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { track, type Pending } from "../smoke/pending.ts";

const TIMEOUT_MS = 100;

let pending: Pending<string> = new Map();
let replies: (string | Error)[] = [];
let timeouts = 0;

function start(): void {
  track(pending, 7, TIMEOUT_MS, {
    onReply: (outcome) => replies.push(outcome),
    onTimeout: () => {
      timeouts += 1;
    },
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  pending = new Map();
  replies = [];
  timeouts = 0;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("track", () => {
  it("registers the call and arms one timer", () => {
    start();
    expect(pending.has(7)).toBe(true);
    expect(vi.getTimerCount()).toBe(1);
  });

  it("delivers a reply, clears the timer and removes the entry", () => {
    start();
    pending.get(7)?.("answer");
    expect(replies).toEqual(["answer"]);
    expect(vi.getTimerCount()).toBe(0);
    expect(pending.size).toBe(0);
  });

  it("does not time out after a reply", () => {
    start();
    pending.get(7)?.("answer");
    vi.advanceTimersByTime(TIMEOUT_MS * 2);
    expect(timeouts).toBe(0);
  });

  it("times out only at the bound and removes the entry", () => {
    start();
    vi.advanceTimersByTime(TIMEOUT_MS - 1);
    expect(timeouts).toBe(0);
    expect(pending.size).toBe(1);
    vi.advanceTimersByTime(1);
    expect(timeouts).toBe(1);
    expect(pending.size).toBe(0);
  });

  it("finds nothing to deliver a late reply to after a timeout", () => {
    start();
    vi.advanceTimersByTime(TIMEOUT_MS);
    expect(pending.get(7)).toBeUndefined();
    expect(replies).toEqual([]);
  });

  it("keeps other calls tracked when one times out", () => {
    pending.set(8, () => undefined);
    start();
    vi.advanceTimersByTime(TIMEOUT_MS);
    expect([...pending.keys()]).toEqual([8]);
  });

  it("passes an error outcome through", () => {
    start();
    const failure = new Error("closed");
    pending.get(7)?.(failure);
    expect(replies).toEqual([failure]);
  });
});
