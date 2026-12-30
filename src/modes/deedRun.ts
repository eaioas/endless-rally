import type { Car } from '../physics/car';
import type { Deed, DeedKind } from '../world/deeds';
import { MAIL_AT, PLACE, mailAfter, type Mail } from '../world/settlement';
import type { Terrain } from '../world/terrain';
import type { Company } from './company';

export type DeedEvent =
  | { type: 'score'; deed: Deed; value: number }
  /** Waited for the herd: the shepherd waves. */
  | { type: 'thanks' }
  /** Through the crown of the fallen tree. */
  | { type: 'rustle' }
  /** The end of a piece of railway, metres ahead of the train or behind it. */
  | { type: 'race'; lead: number }
  /** A post office is close: it has a parcel, or waits for the one on the roof. */
  | { type: 'near'; mail: Mail; carrying: boolean }
  | { type: 'loaded'; to: Mail }
  /** Drove past the right post office: the next one takes the parcel as well. */
  | { type: 'passed'; to: Mail }
  | { type: 'delivered'; care: number };

/** Smallest results worth a word. */
const LEAST: Partial<Record<DeedKind, number>> = { drift: 20, radar: 20, jump: 4 };
/** Slower than this in front of a herd is polite. */
const POLITE = 30 / 3.6;
/** A slide counts from this angle and up to this one, so that spinning round brings nothing extra. */
const SLIDE_FROM = 0.17;
const SLIDE_MOST = 1.05;
/** At the post office: how slow, and how close along the road. */
export const MAIL_SPEED = 45 / 3.6;
const MAIL_ROOM = 15;
const HINT = 170;

/** Counts what the player does at the places from world/deeds, and looks after the parcel. No clock, no way to lose. */
export class DeedRun {
  /** The slide being counted. */
  slide: Deed | null = null;
  points = 0;
  parcel: { to: Mail; care: number } | null = null;
  /** Running beside a train: metres ahead of it. */
  race: { deed: Deed; lead: number } | null = null;

  private index = 0;
  private before = NaN;
  private lip: { deed: Deed; x: number; z: number; flew: boolean } | null = null;
  private post: Mail | null = null;
  /** Number of the settlement `post` was looked for from. */
  private asked = NaN;
  private hinted = -1;
  /** Where the last parcel was left: it does not hand out another one at once. */
  private served = -1;

  private slowest = Infinity;
  private rustled = -1;

  constructor(
    private readonly terrain: Terrain,
    private readonly company: Company | null = null,
  ) {}

  /** The next place ahead, or the one the car is at. */
  get next(): Deed | null {
    return this.terrain.deeds!.list[this.index] ?? null;
  }

  /** The car was put somewhere else: nothing half done counts. */
  interrupt() {
    this.slide = null;
    this.lip = null;
    this.race = null;
    this.before = NaN;
  }

  /** One physics step. s and offset as in the game: metres along the road and from its edge; side = metres to the left of its middle. */
  step(dt: number, car: Car, s: number, offset: number, side = 0): DeedEvent | null {
    const { list } = this.terrain.deeds!;
    this.terrain.deeds!.ensure(s + 300);
    while (this.index < list.length && list[this.index].to < s - 4) this.index++;
    while (this.index > 0 && list[this.index - 1].to >= s) this.index--;
    const deed = this.next;
    const last = this.before;
    this.before = s;
    // Only driving over the line counts, not appearing behind it.
    const crossed = deed !== null && last < deed.from && s >= deed.from && s - last < 12 && offset < 5;
    return this.flight(car, s, crossed ? deed : null) ?? (deed ? this.place(dt, car, s, offset, deed, crossed, last, side) : null) ?? this.mail(car, s, offset);
  }

  private place(dt: number, car: Car, s: number, offset: number, deed: Deed, crossed: boolean, last: number, side: number): DeedEvent | null {
    if (deed.kind === 'radar' && crossed) return this.score(deed, car.velocity.length() * 3.6);
    if (deed.kind === 'herd') return this.wait(car, s, deed, last);
    if (deed.kind === 'train') return this.chase(car, s, deed);
    if (deed.kind === 'tree') {
      // The crown lies on one half of the road.
      if (this.rustled === deed.id || Math.abs(s - (deed.from + deed.to) / 2) > 1.8 || offset > 1 || car.speed < 3 || side * deed.side < 0.6) return null;
      this.rustled = deed.id;
      return { type: 'rustle' };
    }
    if (deed.kind !== 'drift') return null;
    if (crossed) {
      this.slide = deed;
      this.points = 0;
    }
    if (this.slide !== deed) return null;
    if (s < deed.from - 6 || offset > 25) {
      this.slide = null;
      return null;
    }
    const angle = Math.abs(car.drift);
    if (car.grounded && car.speed > 5 && angle > SLIDE_FROM && offset < 1) {
      // Metres on the side, worth more the wider the angle: ten degrees count once, thirty three times.
      this.points += car.velocity.length() * dt * ((Math.min(angle, SLIDE_MOST) * 18) / Math.PI);
    }
    if (s < deed.to) return null;
    this.slide = null;
    return this.score(deed, this.points);
  }

  private wait(car: Car, s: number, deed: Deed, last: number): DeedEvent | null {
    const at = deed.to - 25;
    if (s < deed.from - 5) this.slowest = Infinity;
    if (s < at) this.slowest = Math.min(this.slowest, car.velocity.length());
    if (!(last < at && s >= at)) return null;
    const polite = this.slowest < POLITE;
    this.slowest = Infinity;
    return polite ? { type: 'thanks' } : null;
  }

  private chase(car: Car, s: number, deed: Deed): DeedEvent | null {
    const train = this.company?.train;
    if (!train?.running || train.deed !== deed) {
      this.race = null;
      return null;
    }
    const long = deed.to - deed.from;
    if (!this.race) {
      // Joined at the start, not in the middle.
      if (train.nose > 60 || car.speed < 6) return null;
      this.race = { deed, lead: 0 };
    }
    const mine = ((s - deed.from) / long) * train.rail.length;
    this.race.lead = mine - train.nose;
    if (s < deed.to - 2 && train.nose < train.rail.length) return null;
    const { lead } = this.race;
    this.race = null;
    // Somebody who stopped to look is not in a race.
    return lead < -160 ? null : { type: 'race', lead };
  }

  private flight(car: Car, s: number, crossed: Deed | null): DeedEvent | null {
    if (crossed?.kind === 'jump') this.lip = { deed: crossed, x: car.position.x, z: car.position.z, flew: false };
    const { lip } = this;
    if (!lip) return null;
    if (car.airTime > 0.1) lip.flew = true;
    const far = Math.hypot(car.position.x - lip.x, car.position.z - lip.z);
    if (lip.flew ? car.airTime > 0 && far < 200 : far < 9 && s > lip.deed.from - 4) return null;
    this.lip = null;
    return lip.flew ? this.score(lip.deed, far) : null;
  }

  private score(deed: Deed, value: number): DeedEvent | null {
    return value < (LEAST[deed.kind] ?? 0) ? null : { type: 'score', deed, value };
  }

  private mail(car: Car, s: number, offset: number): DeedEvent | null {
    const { parcel } = this;
    if (parcel) {
      // Every knock costs something, driving fast does not.
      if (car.impact > 1.2) parcel.care -= Math.min(0.3, car.impact * 0.02);
      if (car.landing > 4) parcel.care -= Math.min(0.2, (car.landing - 4) * 0.02);
      parcel.care = Math.max(0.1, parcel.care);
    } else {
      const first = Math.ceil((s - MAIL_ROOM - MAIL_AT) / PLACE);
      if (first !== this.asked) {
        this.asked = first;
        // Only the next one matters here: to look for one ten kilometres away would cost a frame.
        this.post = mailAfter(this.terrain, first - 1, 5);
      }
    }
    const mail = parcel ? parcel.to : this.post;
    // Where one was just delivered there is no other, so parcels do not follow one another without a break.
    if (!mail || (!parcel && mail.id === this.served)) return null;
    const left = mail.s - s;
    if (parcel && left < -MAIL_ROOM * 2) {
      const to = mailAfter(this.terrain, mail.id);
      if (!to) {
        this.parcel = null;
        return null;
      }
      parcel.to = to;
      return { type: 'passed', to };
    }
    if (left > 0 && left < HINT && this.hinted !== mail.id) {
      this.hinted = mail.id;
      return { type: 'near', mail, carrying: parcel !== null };
    }
    if (Math.abs(left) > MAIL_ROOM || offset > 7 || car.velocity.length() > MAIL_SPEED) return null;
    if (parcel) {
      this.parcel = null;
      this.asked = NaN;
      this.served = mail.id;
      return { type: 'delivered', care: parcel.care };
    }
    const to = mailAfter(this.terrain, mail.id);
    if (!to) return null;
    this.parcel = { to, care: 1 };
    return { type: 'loaded', to };
  }
}
