import { describe, expect, it } from "vitest";
import { z } from "zod";
import { expandIssues, type ExpandedIssue } from "../../src/data/issues";

function expand(schema: z.ZodType, input: unknown): ExpandedIssue[] {
  const result = schema.safeParse(input);
  if (result.success) throw new Error("expected the schema to reject the input");
  return expandIssues(result.error.issues, input);
}

function summary(issues: ExpandedIssue[]): string[] {
  return issues.map(({ path, message }) => `${path.map(String).join(".")}: ${message}`);
}

const strictUnion = (...branches: Record<string, z.ZodType>[]): z.ZodType =>
  z.union(branches.map((shape) => z.strictObject(shape)));

describe("expandIssues", () => {
  it("passes through issues that are not unions", () => {
    const issues = expand(z.object({ a: z.string() }), { a: 1 });
    expect(summary(issues)).toEqual(["a: Invalid input: expected string, received number"]);
  });

  it("returns a union issue unchanged when it carries no branch errors", () => {
    const issues = expand(z.union([]), 1);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toBe("Invalid input");
  });

  describe("branch ranking", () => {
    it("prefers the branch with fewer structural issues over fewer total issues", () => {
      const schema = strictUnion(
        { a: z.string(), b: z.string() },
        { a: z.number(), c: z.string() },
      );
      expect(summary(expand(schema, { a: 1, b: 2 }))).toEqual([
        "a: Invalid input: expected string, received number",
        "b: Invalid input: expected string, received number",
      ]);
    });

    it("does not count a wrong-typed present key as structural", () => {
      const schema = strictUnion({ a: z.number(), c: z.string() }, { a: z.string() });
      expect(summary(expand(schema, { a: 1 }))).toEqual([
        "a: Invalid input: expected string, received number",
      ]);
    });

    it("counts a missing key as structural", () => {
      const schema = strictUnion({ a: z.string(), c: z.string() }, { a: z.string() });
      expect(summary(expand(schema, { a: 1 }))).toEqual([
        "a: Invalid input: expected string, received number",
      ]);
    });

    it("counts an unrecognized key as structural", () => {
      const schema = strictUnion({ a: z.string() }, { a: z.string(), b: z.number() });
      expect(summary(expand(schema, { a: 1, b: "x" }))).toEqual([
        "a: Invalid input: expected string, received number",
        "b: Invalid input: expected number, received string",
      ]);
    });

    it("counts every key listed by one unrecognized_keys issue", () => {
      const schema = z.union([
        z.strictObject({ a: z.string() }),
        z.object({ a: z.string(), c: z.string() }),
      ]);
      expect(summary(expand(schema, { a: 1, d: 1, e: 2 }))).toEqual([
        "a: Invalid input: expected string, received number",
        "c: Invalid input: expected string, received undefined",
      ]);
    });

    it("picks the branch with fewer total issues when structure ties", () => {
      const schema = strictUnion(
        { a: z.string(), b: z.string() },
        { a: z.string(), b: z.number() },
      );
      expect(summary(expand(schema, { a: 1, b: 2 }))).toEqual([
        "a: Invalid input: expected string, received number",
      ]);
    });

    it("keeps the first branch when structure and totals both tie", () => {
      const schema = strictUnion({ a: z.string() }, { a: z.boolean() });
      expect(summary(expand(schema, { a: 1 }))).toEqual([
        "a: Invalid input: expected string, received number",
      ]);
    });
  });

  describe("key lookup", () => {
    it("looks keys up inside the value at the union path, not the root", () => {
      const schema = z.object({
        inner: strictUnion({ a: z.number(), c: z.string() }, { a: z.string() }),
      });
      expect(summary(expand(schema, { inner: { a: 1 } }))).toEqual([
        "inner.a: Invalid input: expected string, received number",
      ]);
    });

    const issueAt = (key: string): z.ZodType =>
      z.any().superRefine((value, ctx) => {
        ctx.addIssue({
          code: "invalid_type",
          expected: "string",
          input: value,
          path: [key],
          continue: false,
        });
      });

    it.each([
      ["null", null, "a"],
      ["an array", [1], "a"],
      ["a string", "text", "length"],
    ])("treats a key under %s as missing", (_label, input, key) => {
      const issues = expand(z.union([issueAt(key), z.number()]), input);
      expect(issues).toHaveLength(1);
      expect(issues[0]?.path).toEqual([]);
    });

    it("treats keys named like inherited properties as missing", () => {
      const schema = strictUnion(
        { a: z.string() },
        { constructor: z.string(), toString: z.string() },
      );
      expect(summary(expand(schema, {}))).toEqual([
        "a: Invalid input: expected string, received undefined",
      ]);
    });
  });

  describe("nesting", () => {
    it("expands a union nested in a branch and prefixes its path", () => {
      const inner = strictUnion({ x: z.string() }, { y: z.string() });
      const schema = z.union([z.strictObject({ n: inner }), z.string()]);
      expect(summary(expand(schema, { n: { x: 1 } }))).toEqual([
        "n.x: Invalid input: expected string, received number",
      ]);
    });
  });
});
