const NANOS_PER_MS = 1e6;

export interface Timing {
  readonly name: string;
  readonly meanMs: number;
  readonly minMs: number;
}

export function measure(name: string, iterations: number, operation: () => void): Timing {
  operation();
  const samples: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const start = process.hrtime.bigint();
    operation();
    samples.push(Number(process.hrtime.bigint() - start) / NANOS_PER_MS);
  }
  const total = samples.reduce((sum, ms) => sum + ms, 0);
  return { name, meanMs: total / iterations, minMs: Math.min(...samples) };
}

export function formatTiming({ name, meanMs, minMs }: Timing): string {
  return `${name.padEnd(52)} mean ${meanMs.toFixed(3)} ms   min ${minMs.toFixed(3)} ms\n`;
}
