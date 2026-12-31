import type { Group, Quaternion, Vector3 } from 'three';
import type { Sound } from '../audio/sound';
import { loadDeed, saveDeed, saveStats, type Stats } from '../core/save';
import type { Company } from '../modes/company';
import { DeedRun, type DeedEvent } from '../modes/deedRun';
import type { Car } from '../physics/car';
import { DeedView } from '../render/deedView';
import type { DeedPanel, Hud } from '../ui/hud';
import type { Deed } from '../world/deeds';
import { STRETCH, type Prop } from '../world/props';
import { ROAD_STEP } from '../world/road';
import type { World } from '../world/world';

/** Seconds a result stays on the screen. */
const HOLD = 4;
/** From here on the radar board shows the speed of the car instead of the record. */
const LOOKING = 130;
/** Events with a result of their own. */
type Scored = 'drift' | 'radar' | 'jump';
const NAMES: Record<Scored, string> = { drift: 'Занос', radar: 'Радар', jump: 'Прыжок' };
const BESTS: Record<Scored, 'slide' | 'radar' | 'leap'> = { drift: 'slide', radar: 'radar', jump: 'leap' };

const metresExact = (m: number) => `${Math.round(m)} м`;
const metres = (m: number) => (m >= 950 ? `${(m / 1000).toFixed(1).replace('.', ',')} км` : `${Math.max(0, Math.round(m / 10) * 10)} м`);

/** Things to do in a free drive: shows them, remembers the best results. The rules are in modes/deedRun. */
export class FreeRun {
  readonly run: DeedRun;
  private readonly view = new DeedView();
  private result: DeedPanel | null = null;
  private hold = 0;
  /** The radar in front, its board and its record. */
  private radar: { deed: Deed; post: Prop | null; best: number } | null = null;
  private slideBest = 0;
  /** Honks and whistles already heard. */
  private heard = { honks: 0, whistles: 0 };

  constructor(
    /** Name of the road: results belong to its places. */
    private readonly road: string,
    private readonly world: World,
    root: Group,
    private readonly stats: Stats,
    private readonly hud: Hud,
    private readonly sound: Sound,
    private readonly company: Company,
  ) {
    this.run = new DeedRun(world.terrain, company);
    root.add(this.view.root);
  }

  private key(deed: Deed): string {
    return `${this.road}:${deed.kind}@${Math.round(deed.from)}`;
  }

  /** One physics step with the player at the wheel. */
  step(dt: number, car: Car, s: number, offset: number, side: number) {
    this.hold = Math.max(0, this.hold - dt);
    const slid = this.run.slide;
    const event = this.run.step(dt, car, s, offset, side);
    if (this.run.slide && this.run.slide !== slid) this.slideBest = loadDeed(this.key(this.run.slide));
    if (event) this.tell(event);
  }

  interrupt() {
    this.run.interrupt();
  }

  private tell(event: DeedEvent) {
    const { hud, sound, stats } = this;
    switch (event.type) {
      case 'score':
        this.score(event.deed, event.value);
        break;
      case 'thanks':
        hud.toast('Пастух машет: спасибо, что подождали', 3);
        sound.chime();
        break;
      case 'rustle':
        sound.crack();
        break;
      case 'race': {
        const won = event.lead > 0;
        const far = metresExact(Math.abs(event.lead));
        if (won) {
          stats.trains++;
          saveStats(stats);
          sound.chime();
        }
        this.show({ name: won ? 'Обогнали поезд' : 'Поезд был быстрее', value: far, note: won ? `всего поездов: ${stats.trains}` : 'догоним другой', record: won });
        break;
      }
      case 'near':
        hud.toast(event.carrying ? `${event.mail.name}: притормозите у почты и отдайте посылку` : 'Впереди почта. Притормозите, чтобы взять посылку', 4);
        break;
      case 'loaded':
        hud.toast(`Посылка на крыше. Везём в посёлок ${event.to.name}`, 4);
        sound.chime();
        break;
      case 'passed':
        hud.toast(`Почту проехали. Примут и дальше: ${event.to.name}`, 4);
        break;
      case 'delivered': {
        const whole = Math.round(event.care * 100);
        stats.parcels++;
        saveStats(stats);
        this.show({ name: 'Доставлено', value: `${whole}%`, note: whole > 95 ? 'как новая' : whole > 70 ? 'немного помялась' : 'помялась, но дошла', record: whole > 95 });
        sound.chime();
        break;
      }
    }
  }

  private score(deed: Deed, exact: number) {
    const { stats } = this;
    const kind = deed.kind as Scored;
    const value = deed.kind === 'jump' ? Math.round(exact * 10) / 10 : Math.round(exact);
    const best = loadDeed(this.key(deed));
    const record = value > best;
    if (record) saveDeed(this.key(deed), value);
    if (deed.kind === 'radar' && this.radar?.deed === deed && record) this.radar.best = value;
    const field = BESTS[kind];
    if (value > stats[field]) {
      stats[field] = value;
      saveStats(stats);
    }
    this.show({ name: NAMES[kind], value: this.unit(kind, value), note: best === 0 ? 'первый раз здесь' : record ? `рекорд, было ${this.unit(kind, best)}` : `рекорд здесь ${this.unit(kind, best)}`, record: record && best > 0 });
    if (record) this.sound.chime();
    else this.sound.beep(false);
  }

  private unit(kind: Scored, value: number): string {
    return kind === 'drift' ? `${Math.round(value)} очк.` : kind === 'radar' ? `${Math.round(value)} км/ч` : `${value.toFixed(1).replace('.', ',')} м`;
  }

  private show(panel: DeedPanel) {
    this.result = panel;
    this.hold = HOLD;
  }

  private panel(s: number): DeedPanel | null {
    const { slide, points, parcel, race } = this.run;
    if (slide) return { name: `Занос, ещё ${metres(slide.to - s)}`, value: this.unit('drift', points), note: this.slideBest > 0 ? `рекорд здесь ${this.unit('drift', this.slideBest)}` : 'больше угол, больше очков', record: this.slideBest > 0 && points > this.slideBest };
    if (race) return { name: 'Наперегонки с поездом', value: `${race.lead < 0 ? '−' : '+'}${metresExact(Math.abs(race.lead))}`, note: race.lead < 0 ? 'поезд впереди' : 'вы впереди', record: false };
    if (this.hold > 0) return this.result;
    if (parcel) return { name: `Посылка: ${parcel.to.name}`, value: metres(parcel.to.s - s), note: `целая на ${Math.round(parcel.care * 100)}%`, record: false };
    return null;
  }

  /** What those on the road let one hear. near = how close the train is, 0..1. */
  listen(near: number, bangs: readonly number[], driving: boolean) {
    const { company, sound, heard } = this;
    if (company.honks > heard.honks && driving) sound.horn(company.tone);
    heard.honks = company.honks;
    const { train } = company;
    if (train && train.whistles > heard.whistles && driving) sound.whistle(Math.max(0.35, near));
    heard.whistles = train?.whistles ?? 0;
    sound.train(driving ? near : 0, train?.v ?? 0);
    if (driving) for (const far of bangs) sound.bang(far);
  }

  /** driving = the display is on the screen. */
  draw(position: Vector3, rotation: Quaternion, car: Car, s: number, driving: boolean) {
    this.board(car, s, driving);
    this.view.carry(this.run.parcel !== null, position, rotation, car.config.bodyRoof);
    this.hud.showDeed(driving ? this.panel(s) : null);
  }

  private board(car: Car, s: number, driving: boolean) {
    // Boards further away are too small to read anyway.
    const deed = this.world.terrain.deeds!.nearest('radar', s, 420);
    if (deed !== this.radar?.deed) {
      const post = deed && this.world.stretchProps(Math.floor(deed.from / ROAD_STEP / STRETCH)).find((p) => p.kind === 'radar' && Math.hypot(p.x - this.world.terrain.road.at(this.world.terrain.road.x, deed.from), p.z - this.world.terrain.road.at(this.world.terrain.road.z, deed.from)) < 12);
      this.radar = deed && { deed, post: post ?? null, best: loadDeed(this.key(deed)) };
    }
    const { radar } = this;
    if (!radar) return this.view.radar(null, 0, false);
    const left = radar.deed.from - s;
    const live = driving && left > -2 && left < LOOKING;
    this.view.radar(radar.post, live ? car.velocity.length() * 3.6 : radar.best, live);
  }

  dispose() {
    this.sound.train(0, 0);
    this.hud.showDeed(null);
    this.view.dispose();
  }
}
