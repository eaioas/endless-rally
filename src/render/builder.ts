/** Building one piece of the world. It may stop at any `yield` and go on in the next frame. */
export type Task = Generator<void, void>;

export interface Job {
  /** Below 1 the piece is already needed; the smallest goes first. */
  rank: number;
  start(): Task;
}

/** Pieces are asked for with a rank of about 0.9. Below this one the building has fallen behind. */
const LATE = 0.8;

/** Works through the pieces of the world that are still missing, a little in every frame. */
export class Builder {
  private queue: Job[] = [];
  private active: Task | null = null;
  private late = false;

  /** Forgets the plan but finishes the piece in hand. */
  replan() {
    this.queue.length = 0;
  }

  /**
   * milliseconds = most time allowed now; Infinity finishes everything. `plan` lists what is missing.
   * As long as the building is in time it takes only half, so that all frames are about equally long.
   */
  run(milliseconds: number, plan: () => Job[]) {
    const start = performance.now();
    let asked = false;
    for (;;) {
      if (!this.active) {
        if (!this.queue.length) {
          if (asked && milliseconds !== Infinity) return;
          this.queue = plan().sort((a, b) => b.rank - a.rank);
          asked = true;
          if (!this.queue.length) return;
        }
        const job = this.queue.pop()!;
        this.late = job.rank < LATE;
        this.active = job.start();
      }
      if (this.active.next().done) this.active = null;
      if (performance.now() - start >= milliseconds * (this.late ? 1 : 0.5)) return;
    }
  }
}

/** Runs a task to its end at once. */
export function finish(task: Task) {
  while (!task.next().done);
}
