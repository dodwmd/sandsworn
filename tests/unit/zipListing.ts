import { readFileSync } from "node:fs";

export interface ZipEntry {
  readonly name: string;
  readonly dosDate: number;
  readonly dosTime: number;
}

const END_RECORD_SIZE = 22;
const CENTRAL_HEADER_SIZE = 46;

export const dosDateOf = (year: number, month: number, day: number): number =>
  ((year - 1980) << 9) | (month << 5) | day;

export function readZipEntries(path: string): ZipEntry[] {
  const bytes = readFileSync(path);
  const end = bytes.length - END_RECORD_SIZE;
  const count = bytes.readUInt16LE(end + 10);
  const entries: ZipEntry[] = [];
  let at = bytes.readUInt32LE(end + 16);
  for (let index = 0; index < count; index += 1) {
    const nameLength = bytes.readUInt16LE(at + 28);
    const extraLength = bytes.readUInt16LE(at + 30);
    const commentLength = bytes.readUInt16LE(at + 32);
    entries.push({
      name: bytes.toString("utf8", at + CENTRAL_HEADER_SIZE, at + CENTRAL_HEADER_SIZE + nameLength),
      dosTime: bytes.readUInt16LE(at + 12),
      dosDate: bytes.readUInt16LE(at + 14),
    });
    at += CENTRAL_HEADER_SIZE + nameLength + extraLength + commentLength;
  }
  return entries;
}
