import type { z } from "zod";

type Issue = z.core.$ZodIssue;

export interface ExpandedIssue {
  path: PropertyKey[];
  message: string;
}

function valueAt(root: unknown, path: PropertyKey[]): unknown {
  return path.reduce<unknown>((value, key) => {
    if (value === null || typeof value !== "object") return undefined;
    return Object.hasOwn(value, key) ? (value as Record<PropertyKey, unknown>)[key] : undefined;
  }, root);
}

function structuralWeight(issue: Issue, input: unknown): number {
  if (issue.code === "unrecognized_keys") return issue.keys.length;
  return issue.code === "invalid_type" && valueAt(input, issue.path) === undefined ? 1 : 0;
}

function structuralTotal(branch: Issue[], input: unknown): number {
  return branch.reduce((total, issue) => total + structuralWeight(issue, input), 0);
}

function isBetterBranch(candidate: Issue[], best: Issue[], input: unknown): boolean {
  const candidateShape = structuralTotal(candidate, input);
  const bestShape = structuralTotal(best, input);
  if (candidateShape !== bestShape) return candidateShape < bestShape;
  return candidate.length < best.length;
}

function closestBranch(branches: Issue[][], input: unknown): Issue[] {
  return branches.reduce(
    (best, candidate) => (isBetterBranch(candidate, best, input) ? candidate : best),
    branches[0],
  );
}

function expandIssue(issue: Issue, parent: PropertyKey[], root: unknown): ExpandedIssue[] {
  const path = [...parent, ...issue.path];
  if (issue.code !== "invalid_union" || issue.errors.length === 0) {
    return [{ path, message: issue.message }];
  }
  return closestBranch(issue.errors, valueAt(root, path)).flatMap((inner) =>
    expandIssue(inner, path, root),
  );
}

export function expandIssues(issues: Issue[], root: unknown): ExpandedIssue[] {
  return issues.flatMap((issue) => expandIssue(issue, [], root));
}
