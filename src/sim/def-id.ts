export const MAX_DEF_ID_LENGTH = 64;
export const DEF_ID_PATTERN = new RegExp(`^[a-z][a-z0-9-]{0,${String(MAX_DEF_ID_LENGTH - 1)}}$`);

export function isDefId(value: unknown): value is string {
  return typeof value === "string" && DEF_ID_PATTERN.test(value);
}
