export function throwNonError(): never {
  const value: unknown = "plain";
  throw value;
}
