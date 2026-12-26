import type { z } from "zod";

export function parseOrThrow<T extends z.ZodType>(
  schema: T,
  raw: unknown,
  label: string,
): z.infer<T> {
  const result = schema.safeParse(raw);
  if (result.success) return result.data;
  const details = result.error.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    .join("; ");
  throw new Error(`Invalid ${label}: ${details}`);
}
