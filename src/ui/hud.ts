import type { Car } from '../physics/car';
import { SURFACE_LABELS, type SurfaceName } from '../physics/surfaces';
import { noteText, tulip, type PaceNote } from '../modes/paceNotes';
import { formatTime, routeMap, type StageRun } from '../modes/stage';
import type { Road } from '../world/road';

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;

export class Hud {
  private readonly root = $('hud');
  private readonly speed = $('speed');
  private readonly gear = $('gear');
  private readonly rpm = $('rpm');
  private readonly distance = $('distance');
  private readonly place = $('place');
  private readonly surface = $('surface');
  private readonly toastBox = $('toast');
  private readonly notes = $('notes');
  private readonly timing = $('timing');
  private readonly clock = $('clock');
  private readonly split = $('split');
  private readonly here = $<SVGCircleElement>('here');
  private readonly route = $<SVGPathElement>('route');
  private readonly countBox = $('count');
  private toastTimer = 0;
  private countTimer = 0;
  private shownNotes: PaceNote[] = [];
  private map: ReturnType<typeof routeMap> | null = null;

  show(on: boolean) {
    this.root.hidden = !on;
  }

  /** metres = driven so far, or left to the finish when toFinish is set. */
  update(car: Car, metres: number, toFinish: boolean, place: string, surface: SurfaceName) {
    this.speed.textContent = String(Math.round(Math.abs(car.speed) * 3.6));
    this.gear.textContent = car.drivetrain.gear < 0 ? 'R' : String(car.drivetrain.gear);
    const share = Math.min(1, car.drivetrain.rpm / car.drivetrain.spec.maxRpm);
    this.rpm.style.transform = `scaleX(${share.toFixed(3)})`;
    this.rpm.classList.toggle('hot', share > 0.9);
    this.distance.textContent = `${(metres / 1000).toFixed(2).replace('.', ',')} км${toFinish ? ' до финиша' : ''}`;
    this.place.textContent = place;
    this.surface.textContent = SURFACE_LABELS[surface];
  }

  startStage(road: Road, run: StageRun) {
    this.timing.hidden = false;
    this.split.textContent = '';
    this.map = routeMap(road, 60, run.finish, 200, 64);
    this.route.setAttribute('d', this.map.path);
  }

  endStage() {
    this.timing.hidden = true;
    this.map = null;
    this.count('');
  }

  updateStage(run: StageRun, s: number) {
    this.clock.textContent = formatTime(run.total);
    if (this.map) {
      const [x, y] = this.map.at(Math.min(s, run.finish));
      this.here.setAttribute('cx', x.toFixed(1));
      this.here.setAttribute('cy', y.toFixed(1));
    }
  }

  /** Time at a checkpoint, with the difference from the best run when there is one. */
  showSplit(time: number, best: number | undefined) {
    if (best === undefined) {
      this.split.textContent = `Отметка ${formatTime(time)}`;
      this.split.className = '';
      return;
    }
    const d = time - best;
    this.split.textContent = `${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2).replace('.', ',')} с`;
    this.split.className = d < 0 ? 'ahead' : 'behind';
  }

  count(text: string) {
    window.clearTimeout(this.countTimer);
    this.countBox.textContent = text;
    if (text) this.countTimer = window.setTimeout(() => (this.countBox.textContent = ''), 900);
  }

  setNotes(road: Road, list: PaceNote[], s: number) {
    if (list.length !== this.shownNotes.length || list.some((n, i) => n !== this.shownNotes[i])) {
      this.shownNotes = list;
      this.notes.innerHTML = list
        .map((n) => {
          const t = tulip(road, n);
          const hill = n.kind === 'climb' || n.kind === 'descent';
          const level = hill ? `${n.kind}${(n.slope ?? 0) >= 10 ? ' steep' : ''}` : n.kind !== 'corner' ? n.kind : n.grade <= 1 ? 'slow' : n.grade <= 3 ? 'medium' : 'fast';
          return `<div class="note ${level}"><svg viewBox="0 0 40 40"><path d="${t.path}"/><path class="head" d="${t.head}"/></svg><div><b>${noteText(n)}</b><span></span></div></div>`;
        })
        .join('');
    }
    list.forEach((n, i) => {
      const left = Math.round((n.s - s) / 10) * 10;
      const label = this.notes.children[i]?.querySelector('span');
      if (label) label.textContent = left > 0 ? `${left} м` : 'сейчас';
    });
  }

  toast(text: string, seconds = 2.2) {
    this.toastBox.textContent = text;
    this.toastBox.classList.add('on');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastBox.classList.remove('on'), seconds * 1000);
  }
}
