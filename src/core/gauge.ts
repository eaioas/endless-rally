/** Frames remembered, about four seconds. */
export const KEPT = 240;
/** Common rates of screens. Slower than 60 a second is never taken for the wish of the screen. */
const SCREENS = [60, 72, 75, 90, 100, 120, 144, 165, 240];
/** A frame this many times too long is felt as a jerk. */
const JERK = 1.5;
/** From this share of the time for a frame on a part is to blame. */
const BUSY = 0.75;
const SHORT = 60;

export type Blame = 'cpu' | 'gpu' | 'outside';

/** Remembers how long the last frames took, and why. All times are milliseconds. */
export class Gauge {
  readonly gaps = new Float32Array(KEPT);
  private readonly cpus = new Float32Array(KEPT);
  private readonly gpus = new Float32Array(KEPT);
  private readonly sorted = new Float32Array(KEPT);
  count = 0;
  /** Where the next frame goes; the oldest one lies there. */
  next = 0;

  clear() {
    this.count = this.next = 0;
  }

  /** gap = since the frame before, cpu = work of the game itself, gpu = work of the graphics card or -1 when nobody knows. */
  add(gap: number, cpu: number, gpu: number) {
    // Somebody looked at another tab.
    if (gap > 1000) return this.clear();
    this.gaps[this.next] = gap;
    this.cpus[this.next] = cpu;
    this.gpus[this.next] = gpu;
    this.next = (this.next + 1) % KEPT;
    this.count = Math.min(this.count + 1, KEPT);
  }

  /** back = 0 is the last frame. */
  private at(back: number): number {
    return (this.next - 1 - back + KEPT) % KEPT;
  }

  private average(list: Float32Array): number {
    const n = Math.min(this.count, SHORT);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += list[this.at(i)];
    return n ? sum / n : 0;
  }

  get cpu(): number {
    return this.average(this.cpus);
  }

  get gpu(): number {
    return this.average(this.gpus);
  }

  /** Frames in the last second. */
  get fps(): number {
    let sum = 0;
    let n = 0;
    while (n < this.count && sum < 1000) sum += this.gaps[this.at(n++)];
    return sum ? (n * 1000) / sum : 0;
  }

  /** The rate that the longest of the remembered frames would give. */
  get worst(): number {
    let most = 0;
    for (let i = 0; i < this.count; i++) most = Math.max(most, this.gaps[this.at(i)]);
    return most ? 1000 / most : 0;
  }

  /** Time for one frame on this screen, judged by the quickest frames. */
  get limit(): number {
    if (this.count < 30) return 1000 / 60;
    for (let i = 0; i < this.count; i++) this.sorted[i] = this.gaps[this.at(i)];
    const quick = 1000 / this.sorted.subarray(0, this.count).sort()[Math.floor(this.count * 0.2)];
    return 1000 / SCREENS.reduce((best, rate) => (Math.abs(rate - quick) < Math.abs(best - quick) ? rate : best));
  }

  /** What held up most of the late frames; null when there were none. */
  get blame(): Blame | null {
    const { limit } = this;
    const votes: Record<Blame, number> = { cpu: 0, gpu: 0, outside: 0 };
    for (let i = 0; i < this.count; i++) {
      if (this.gaps[this.at(i)] < limit * JERK) continue;
      let gpu = 0;
      // The graphics card answers a few frames later.
      for (let k = Math.max(0, i - 4); k <= i; k++) gpu = Math.max(gpu, this.gpus[this.at(k)]);
      votes[this.cpus[this.at(i)] > limit * BUSY ? 'cpu' : gpu > limit * BUSY ? 'gpu' : 'outside']++;
    }
    const most = (Object.keys(votes) as Blame[]).reduce((a, b) => (votes[b] > votes[a] ? b : a));
    return votes[most] ? most : null;
  }
}
