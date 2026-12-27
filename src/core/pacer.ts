/** Frames per judgement, about two and a half seconds of smooth driving. */
const WINDOW = 150;
/** Slower than this on average is worth acting on, seconds. */
const SLOW = 1 / 42;

export type Verdict = 'lower' | 'undo' | 'keep' | null;

/**
 * Decides when automatic detail should step down. A lighter picture is kept only if it really
 * made the game faster: phones in power-saving mode cap the frame rate themselves, and there
 * a worse picture would bring nothing.
 */
export class Pacer {
  private time = 0;
  private frames = 0;
  private before = 0;
  private settled = false;

  restart() {
    this.time = 0;
    this.frames = 0;
  }

  /** Feed every frame's length; canLower = there is a lighter level left. */
  frame(seconds: number, canLower: boolean): Verdict {
    // A pause or a loading hitch says nothing about speed.
    if (seconds > 0.25) return null;
    this.time += seconds;
    if (++this.frames < WINDOW) return null;
    const average = this.time / this.frames;
    this.restart();
    if (this.before > 0) {
      const helped = average < this.before * 0.88;
      this.before = 0;
      if (!helped) {
        this.settled = true;
        return 'undo';
      }
      if (average <= SLOW) return 'keep';
    }
    if (this.settled || average <= SLOW) return null;
    if (!canLower) return 'keep';
    this.before = average;
    return 'lower';
  }
}
