import { Gauge, KEPT, type Blame } from '../core/gauge';

/** Numbers that change more often than this cannot be read. */
const PAUSE = 500;
/** Counting the memory looks at every object, so it is done rarely. */
const WEIGH = 3000;
const BLAMES: Record<Blame, string> = { cpu: 'не успевает процессор', gpu: 'не успевает видеокарта', outside: 'придержал браузер или другая программа' };
const UNKNOWN = 'браузер не говорит';

const megabytes = (bytes: number) => `${Math.round(bytes / 1048576)} МБ`;
const milliseconds = (ms: number) => `${ms.toFixed(1).replace('.', ',')} мс`;

/** What the player wants to see: nothing, the frames per second, or everything about the load. */
export type MeterMode = 'off' | 'fps' | 'full';

/** The small board with frames per second, load and memory. */
export class Meter {
  readonly gauge = new Gauge();
  private mode: MeterMode = 'off';
  private readonly root = document.getElementById('meter')!;
  private readonly fps = this.root.querySelector('b')!;
  private readonly worst = this.root.querySelector('span')!;
  private readonly graph = this.root.querySelector('canvas')!;
  private readonly cells = [...this.root.querySelectorAll('dd')];
  private readonly verdict = this.root.querySelector('p')!;
  private readonly ink = this.graph.getContext('2d')!;
  private shown = 0;
  private weighed = -Infinity;
  private weight = 0;

  /** weigh = bytes in the memory of the graphics card, roughly. */
  constructor(private readonly weigh: () => number) {
    this.graph.width = KEPT;
    this.graph.height = 40;
  }

  /** Full mode needs answers from the graphics card. */
  get full(): boolean {
    return this.mode === 'full';
  }

  set(mode: MeterMode) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.root.hidden = mode === 'off';
    this.root.classList.toggle('full', mode === 'full');
    this.gauge.clear();
  }

  /** Once per frame; now = its time, all in milliseconds. */
  frame(now: number, gap: number, cpu: number, gpu: number) {
    if (this.mode === 'off') return;
    this.gauge.add(gap, cpu, gpu);
    if (now - this.shown < PAUSE) return;
    this.shown = now;
    const { gauge } = this;
    this.fps.textContent = String(Math.round(gauge.fps));
    if (this.mode !== 'full') return;
    if (now - this.weighed > WEIGH) {
      this.weighed = now;
      this.weight = this.weigh();
    }
    const { limit, blame } = gauge;
    const load = (ms: number) => `${milliseconds(ms)}, ${Math.round((ms / limit) * 100)}%`;
    // Only Chrome and its relatives tell how much memory a page uses.
    const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
    this.worst.textContent = `худший ${Math.round(gauge.worst)}`;
    [load(gauge.cpu), gpu < 0 ? UNKNOWN : load(gauge.gpu), heap ? megabytes(heap) : UNKNOWN, `около ${megabytes(this.weight)}`].forEach((text, i) => (this.cells[i].textContent = text));
    this.verdict.textContent = blame ? `Рывки: ${gpu < 0 && blame === 'outside' ? 'видеокарта или браузер' : BLAMES[blame]}` : 'Рывков нет';
    this.draw(limit);
  }

  /** One bar for every frame, the last one on the right. The line is the time that the screen allows. */
  private draw(limit: number) {
    const { ink, gauge } = this;
    const { width, height } = this.graph;
    const scale = height / (limit * 3);
    ink.clearRect(0, 0, width, height);
    for (let i = 0; i < gauge.count; i++) {
      const gap = gauge.gaps[(gauge.next - 1 - i + KEPT) % KEPT];
      ink.fillStyle = gap < limit * 1.5 ? '#7fd07a' : gap < limit * 2.5 ? '#f7c92b' : '#ff6a55';
      const high = Math.min(height, gap * scale);
      ink.fillRect(width - 1 - i, height - high, 1, high);
    }
    ink.fillStyle = 'rgb(244 247 242 / 0.6)';
    ink.fillRect(0, Math.round(height - limit * scale), width, 1);
  }
}
