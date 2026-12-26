export function throwNonError(): never {
  const value: unknown = JSON.parse('"plain"');
  throw value;
}
