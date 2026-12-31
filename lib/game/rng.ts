/**
 * Deterministic seeded PRNG (Mulberry32) and 1D value noise helpers for
 * reproducible gameplay, camera shake, particles, and weather timing.
 */
export class SeededRng {
  private state: number;

  constructor(seed = 0x5f3759df) {
    this.state = seed >>> 0;
  }

  public next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  public range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  public signed(): number {
    return this.next() * 2 - 1;
  }
}

function hash1D(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/** Smooth continuous 1D value noise in [-1, 1] for deterministic camera shake. */
export function valueNoise1D(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const a = hash1D(i) * 2 - 1;
  const b = hash1D(i + 1) * 2 - 1;
  return a + (b - a) * u;
}

/** Canonical deterministic PRNG function returning values in [0, 1). */
export function createSeededRandom(seed: number): () => number {
  const rng = new SeededRng(seed);
  return () => rng.next();
}

