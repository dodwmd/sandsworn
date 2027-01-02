import { expect, it } from "vitest";

it("fails on purpose to prove the test job fails when a shard fails", () => {
  expect(1).toBe(2);
});
