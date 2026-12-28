/** Building one piece of the world. It may stop at any `yield` and go on in the next frame. */
export type Task = Generator<void, void>;

export interface Job {
  /** Below 1 the piece is already needed; the smallest goes first. */
  rank: number;
  start(): Task;
}

/** Works through the pieces of the world that are still missing, a little in every frame. */
export class Builder {
  private queue: Job[] = [];
  private active: Task | null = null;

  /** Forgets the plan but finishes the piece in hand. */
  replan() {
    this.queue.length = 0;
  }

  /** milliseconds = time allowed now; Infinity finishes everything. `plan` lists what is missing. */
  run(milliseconds: number, plan: () => Job[]) {
    const end = performance.now() + milliseconds;
    let asked = false;
    for (;;) {
      if (!this.active) {
        if (!this.queue.length) {
          if (asked && milliseconds !== Infinity) return;
          this.queue = plan().sort((a, b) => b.rank - a.rank);
          asked = true;
          if (!this.queue.length) return;
        }
        this.active = this.queue.pop()!.start();
      }
      if (this.active.next().done) this.active = null;
      if (performance.now() >= end) return;
    }
  }
}

/** Runs a task to its end at once. */
export function finish(task: Task) {
  while (!task.next().done);
}
