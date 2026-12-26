const OFFSET_BASIS = 0x811c9dc5;
const PRIME = 0x01000193;

export class Fnv1a {
  private state = OFFSET_BASIS;

  int(value: number): void {
    for (let shift = 0; shift < 32; shift += 8) {
      this.state = Math.imul(this.state ^ ((value >>> shift) & 0xff), PRIME);
    }
  }

  text(value: string): void {
    this.int(value.length);
    for (let i = 0; i < value.length; i++) this.int(value.charCodeAt(i));
  }

  digest(): string {
    return (this.state >>> 0).toString(16).padStart(8, "0");
  }
}
