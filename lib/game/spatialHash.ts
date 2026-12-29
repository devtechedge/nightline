export interface SpatialBoundsItem {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * Chunked 2D spatial hash grid for fast O(1) broad-phase queries across the
 * 1440m x 1440m Vesper City world instead of linear scans.
 */
export class SpatialHashGrid<T extends SpatialBoundsItem> {
  private readonly cellSize: number;
  private readonly cells = new Map<string, T[]>();
  private readonly queryStamp = new Set<T>();
  private readonly items: T[] = [];

  constructor(cellSize = 48) {
    this.cellSize = Math.max(8, cellSize);
  }

  private key(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  clear(): void {
    this.cells.clear();
    this.items.length = 0;
  }

  insert(item: T): void {
    this.items.push(item);
    const minCx = Math.floor(item.minX / this.cellSize);
    const maxCx = Math.floor(item.maxX / this.cellSize);
    const minCz = Math.floor(item.minZ / this.cellSize);
    const maxCz = Math.floor(item.maxZ / this.cellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const k = this.key(cx, cz);
        let bucket = this.cells.get(k);
        if (!bucket) {
          bucket = [];
          this.cells.set(k, bucket);
        }
        bucket.push(item);
      }
    }
  }

  insertMany(items: readonly T[]): void {
    for (let i = 0; i < items.length; i++) {
      this.insert(items[i]);
    }
  }

  query(x: number, z: number, radius: number, out: T[] = []): T[] {
    out.length = 0;
    this.queryStamp.clear();
    const minCx = Math.floor((x - radius) / this.cellSize);
    const maxCx = Math.floor((x + radius) / this.cellSize);
    const minCz = Math.floor((z - radius) / this.cellSize);
    const maxCz = Math.floor((z + radius) / this.cellSize);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const bucket = this.cells.get(this.key(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          if (this.queryStamp.has(item)) continue;
          this.queryStamp.add(item);
          out.push(item);
        }
      }
    }
    return out;
  }

  get size(): number {
    return this.items.length;
  }

  get bucketCount(): number {
    return this.cells.size;
  }
}
