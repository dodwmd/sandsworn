function isValidLength(length: unknown, maxLength: number): length is number {
  return Number.isSafeInteger(length) && (length as number) >= 0 && (length as number) <= maxLength;
}

export function readArrayLike(source: ArrayLike<unknown>, maxLength: number): unknown[] {
  const length: unknown = source.length;
  if (!isValidLength(length, maxLength)) throw new RangeError("array length out of range");
  return Array.from({ length }, (_hole, index) => source[index]);
}
