import { Color, Group, Vector3, type PerspectiveCamera } from 'three';
import { clamp, lerp } from '../../core/rng';
import type { RainName } from '../../core/save';
import type { Car } from '../../physics/car';
import type { RoadState, SeasonMix, Weather } from '../../world/climate';
import { newSample, type GroundSample } from '../../world/terrain';
import type { World } from '../../world/world';
import { air } from '../atmosphere';
import type { Mood } from '../mood';
import type { CarDirt, Stuff } from '../carDirt';
import type { GroundPaint } from '../groundPaint';
import { Debris } from './debris';
import { Precipitation } from './precipitation';
import { Rain } from './rain';
import { Shelter } from './shelter';
import { Motes, Puffs } from './puffs';
import { Tracks } from './tracks';

const SPLASH = new Color(0xa9bcc6);
const GRASS_BIT = new Color(0x6d6a38);
const POWDER = new Color(0xf4f8fa);
const DUST = new Color(0xf3e3c4);
const TURF = new Color(0x4d4a2a);
const SMOKE = new Color(0xd3d6d8);
const RUBBER = new Color(0x141517);
const PLANK = new Color(0x8f7048);
const LEAVES = [new Color(0xe0a035), new Color(0xc8572b), new Color(0xdcbc45)];

/** Everything the car and the weather throw into the air or leave on the ground. */
export class Effects {
  readonly root = new Group();
  private readonly puffs = new Puffs();
  private readonly motes = new Motes();
  private readonly hard = new Debris(420);
  private readonly hot = new Debris(90, true);
  private readonly sunLight = new Color();
  private readonly fillLight = new Color();
  private readonly tracks = new Tracks();
  private readonly shelter: Shelter;
  private readonly fall: Precipitation;
  private readonly rain: Rain;
  /** Until when a sample of the rain falls, whatever the weather: somebody is choosing one in the settings. */
  private sampleUntil = 0;
  /** Dust in a tunnel would hang between the walls and hide the car: there it is thinner. */
  private clear = 1;
  private readonly due = [0, 0, 0, 0];
  private readonly g: GroundSample = newSample();
  private readonly state: RoadState = { dirt: 0, mud: 0, wet: 0, snow: 0, ice: 0, leaves: 0 };
  private readonly color = new Color();
  private readonly c2 = new Color();
  private readonly at = new Vector3();
  private readonly v = new Vector3();
  private readonly side = new Vector3();
  private readonly wind = new Vector3();
  private readonly dirtTone = new Color();

  constructor(
    private readonly world: World,
    private readonly paint: GroundPaint,
  ) {
    this.shelter = new Shelter(world);
    this.fall = new Precipitation(this.shelter);
    this.rain = new Rain(world, this.shelter);
    this.root.add(this.rain.root, this.tracks.mesh, this.hard.mesh, this.hot.mesh, this.puffs.mesh, this.motes.points, this.fall.group);
  }

  /** Which rain falls from now on. sample = show it for a few seconds even under a clear sky. */
  setRain(look: RainName, sample = false) {
    this.rain.look = look;
    if (sample) this.sampleUntil = performance.now() + 9000;
  }

  reset() {
    this.tracks.clear();
  }

  update(dt: number, car: Car, position: Vector3, camera: PerspectiveCamera, weather: Weather, season: SeasonMix, mood: Mood, light: Color, dot: number, dirt: CarDirt | null) {
    const s = this.world.routeAt(position.z);
    const roof = this.world.roof(s);
    this.clear = 1 - 0.65 * roof;
    if (dt > 0) {
      this.wheels(dt, car, dirt);
      this.wind.set(weather.wind * 5, 0, weather.wind * 2);
      this.sunLight.copy(mood.sun).multiplyScalar(mood.sunPower * 0.24 * (1 - roof));
      this.fillLight.copy(mood.skyFill).multiplyScalar(mood.fill * 0.3 * (1 - 0.4 * roof));
      this.puffs.update(dt, position, this.wind, camera, mood.sunDir, this.sunLight, this.fillLight);
      this.hard.update(dt, position, this.wind);
      this.hot.update(dt, position, this.wind);
      const daylight = Math.min(1.1, mood.sunPower * 0.28 + mood.fill * 0.22);
      this.motes.update(dt, camera, season, mood.dark, weather.fall, weather.wind, daylight, dot, this.world.climate.fireflies(s));
      if (dirt) this.wash(dt, car, weather, dirt, roof);
      if (car.depth > 0.05 && car.velocity.length() > 1) this.ford(car, car.velocity.length());
      if (this.world.terrain.crossings?.veilAt(s) && !this.world.frozen(position.z)) this.drench(dt, car, dirt);
    }
    const winter = this.world.climate.winter(s);
    const sample = performance.now() < this.sampleUntil;
    // Deep in a tunnel nothing is seen of the weather. From under a cliff one looks out into it, only the car stays dry.
    const inside = this.world.terrain.canyon.roof(s);
    const wet = sample ? 1 : winter <= 0.5 && weather.dust <= 0.03 ? weather.fall * (1 - inside) : 0;
    if (wet > 0.02 || weather.fall > 0.02 || weather.dust > 0.03) this.shelter.update(s, camera.position);
    this.fall.update(dt, camera, weather, winter, light, dot);
    this.fall.group.visible = inside < 0.5;
    this.motes.points.visible = roof < 0.5;
    air.uRain.value = wet;
    this.rain.update(dt, camera, position, car, wet, roof, light, dot * 190);
  }

  private wheels(dt: number, car: Car, dirt: CarDirt | null) {
    const speed = car.velocity.length();
    this.side.set(1, 0, 0).applyQuaternion(car.rotation);
    car.wheels.forEach((w, i) => {
      if (!w.grounded) {
        this.tracks.lay(i, w.contact, this.side, this.color, 0);
        return;
      }
      const { x, z } = w.contact;
      const g = this.world.locate(x, z, this.g);
      const bridge = this.world.terrain.crossings?.bridgeAt(g.s) ?? null;
      const onRoad = g.d < g.halfWidth + (bridge ? 1 : 0);
      const st = this.world.roadState(g.s, this.state);
      const snow = onRoad ? st.snow * (1 - st.ice) : this.world.snowAt(x, z);
      const mud = onRoad ? st.mud : 0;
      const spinning = Math.abs(w.omega * car.config.wheelRadius) > 2 || speed > 1;
      const slide = spinning ? clamp((w.slip - 0.7) / 1.4, 0, 1) : 0;
      this.paint.at(g, x, z, this.color);
      const sand = this.world.climate.nature(g.d < 60 ? g.s : this.world.routeAt(z)).dry > 0.5;

      // Asphalt has no dust of its own: it takes the rubber, and the tyres smoke.
      const bare = onRoad && snow < 0.4 && st.ice < 0.4;
      const tar = bare && (bridge?.look === 'steel' || this.world.terrain.city.paved(g.s) > 0.5);
      // Neither have planks, and what falls on them is blown off.
      const wood = bare && bridge?.look === 'rope';
      if (wood) this.color.copy(PLANK);

      const mark = tar || wood ? slide * (wood ? 0.5 : 0.8) * (1 - 0.6 * st.wet) : snow > 0.4 ? 0.5 : sand ? 0.4 : mud > 0.4 ? 0.55 : onRoad ? slide * 0.45 : 0.12 + slide * 0.4;
      if (tar || wood) this.c2.copy(RUBBER);
      else this.c2.copy(this.color).multiplyScalar(snow > 0.4 ? 0.74 : 0.5);
      this.tracks.lay(i, w.contact, this.side, this.c2, st.ice > 0.4 && onRoad ? slide * 0.3 : mark);

      if (dirt && car.depth < 0.05) {
        const stuff: Stuff = snow > 0.4 ? 'snow' : sand ? 'sand' : !onRoad ? 'grass' : mud > 0.35 ? 'mud' : st.wet > 0.35 ? 'slurry' : 'dust';
        const rolled = Math.max(speed, Math.min(12, Math.abs(w.omega * car.config.wheelRadius) * 0.6)) * dt;
        const power = (clamp((speed - 2) / 18, 0, 1.1) + slide * 0.45) * ((tar || wood) && st.wet < 0.35 ? 0.22 : 1);
        // Bare ice has nothing to throw.
        if (power > 0 && !(onRoad && st.ice > 0.4)) dirt.throwUp(i, stuff, this.stain(stuff), rolled, power, car.velocity.dot(this.side));
      }

      const roll = clamp((speed - 4) / 26, 0, 1);
      // Behind a car that hardly moves the billows stay where they are and pile up: a few are enough for the same cloud.
      const spread = lerp(0.15, 1, clamp(speed / 9, 0, 1));
      const smoky = tar && st.wet < 0.45;
      const rate = smoky ? (roll * 0.05 + clamp((slide - 0.25) * 1.6, 0, 1) * 1.1 * spread) * 52 : (roll * (w.front ? 0.2 : 0.62) + slide * 1.15 * spread) * 52 * (wood ? 0.16 : 1);
      this.due[i] = Math.min(this.due[i] + rate * dt, 6);
      while (this.due[i] >= 1) {
        this.due[i] -= 1;
        this.throwUp(car, w.contact, onRoad, snow, mud, st, slide, speed, sand, smoky);
      }
    });
  }

  private throwUp(car: Car, contact: Vector3, onRoad: boolean, snow: number, mud: number, st: RoadState, slide: number, speed: number, sand: boolean, smoky: boolean) {
    const r = Math.random;
    this.at.copy(contact);
    this.at.x += (r() - 0.5) * 0.3;
    this.at.z += (r() - 0.5) * 0.3;
    this.at.y += 0.08;
    const power = 0.5 + slide + speed * 0.03;
    this.v.copy(car.velocity).multiplyScalar(0.12 + r() * 0.2);
    this.v.x += (r() - 0.5) * 2.4 * power;
    this.v.z += (r() - 0.5) * 2.4 * power;
    this.v.y = (0.5 + r() * 1.3) * power;
    const c = this.c2.copy(this.color);
    if (onRoad && st.leaves > 0.4 && r() < 0.16) {
      this.v.y += 1.6;
      this.hard.spawn(this.at, this.v, LEAVES[Math.floor(r() * 3)], 0.13, 0, 1.6, 2.6, 1.6);
      return;
    }
    if (smoky) {
      // White smoke that stays low and spreads; without a slide only a little dust.
      if (slide > 0.25) this.puffs.spawn(this.at, this.v.multiplyScalar(0.55), c.copy(SMOKE), 0.34 + r() * 0.2, lerp(3.2, 5, slide), 1.1 + r() * 0.9, -0.5, 1.9, lerp(0.3, 0.62, slide));
      else this.puffs.spawn(this.at, this.v, c.lerp(DUST, 0.3), 0.22, 2.6, 0.8, -0.2, 1.5, 0.22);
      return;
    }
    if (snow > 0.4) {
      c.copy(POWDER);
      if (r() < 0.72) this.puffs.spawn(this.at, this.v, c, 0.2 + r() * 0.12, 2.6 + slide, 1.0 + r() * 0.5, 0.5, 1.6, 0.55);
      else this.hard.spawn(this.at, this.v.multiplyScalar(1.5), c, 0.1, 0, 0.7, 9, 0.4);
    } else if (onRoad && st.ice > 0.4) {
      if (slide > 0.3) this.hard.spawn(this.at, this.v, c.copy(POWDER), 0.06, 0, 0.5, 8, 0.5);
    } else if (mud > 0.4) {
      this.v.y *= 1.9;
      this.hard.spawn(this.at, this.v, c.multiplyScalar(0.8), 0.08 + r() * 0.08, 0, 0.9, 11, 0.2);
    } else if (onRoad && st.wet > 0.45) {
      this.v.y *= 1.7;
      if (r() < 0.6) this.puffs.spawn(this.at, this.v, c.copy(SPLASH), 0.16, 1.8, 0.5, 5, 0.8, 0.4);
      else this.hard.spawn(this.at, this.v, c.multiplyScalar(0.8), 0.07, 0, 0.7, 11, 0.2);
    } else if (!onRoad && !sand) {
      this.v.y *= 1.6;
      this.hard.spawn(this.at, this.v, r() < 0.5 ? c.multiplyScalar(0.9) : GRASS_BIT, 0.08, 0, 0.7, 10, 0.3);
    } else {
      // Dry road: light dust that hangs in the air behind the car.
      c.lerp(DUST, 0.45);
      this.puffs.spawn(this.at, this.v, c, 0.3 + r() * 0.2, lerp(3, 5, slide), 1.4 + r() * 1.5, -0.35, 1.4, lerp(0.5, 0.78, slide) * lerp(0.5, 1, clamp(speed / 9, 0, 1)) * this.clear);
      if (r() < 0.12) this.hard.spawn(this.at, this.v.multiplyScalar(1.8), c.multiplyScalar(0.7), 0.05, 0, 0.6, 10, 0.2);
    }
  }

  /** What the ground under the wheel (its colour lies in `color`) looks like on the car. */
  private stain(stuff: Stuff): Color {
    const c = this.dirtTone.copy(this.color);
    if (stuff === 'snow') return c.lerp(POWDER, 0.75);
    if (stuff === 'dust') return c.lerp(DUST, 0.3).multiplyScalar(0.86);
    if (stuff === 'sand') return c.lerp(DUST, 0.35).multiplyScalar(0.95);
    if (stuff === 'grass') return Math.random() < 0.6 ? c.lerp(TURF, 0.75) : c.multiplyScalar(0.6);
    return c.multiplyScalar(stuff === 'mud' ? 0.7 : 0.62);
  }

  /** Rain, fords and warm air take the dirt off again, a storm brings more. */
  private wash(dt: number, car: Car, weather: Weather, dirt: CarDirt, roof: number) {
    const speed = car.velocity.length();
    const s = this.world.routeAt(car.position.z);
    const winter = this.world.climate.winter(s);
    const fall = weather.fall * (1 - roof) * (winter < 0.5 ? 1 : 0);
    if (fall > 0.05) dirt.rain(dt, fall, speed);
    // Fords are shallow, but a car at speed pushes a wave that reaches the doors.
    if (car.depth > 0.05) dirt.ford(dt, car.depth - 0.52 + 0.26 * clamp(speed / 10, 0, 1) * clamp(car.depth / 0.2, 0, 1), speed);
    dirt.melt(dt, clamp(0.6 - winter, 0, 1));
    dirt.wipe(dt, fall);
    if (weather.dust > 0.2 && roof < 0.5) {
      this.paint.wild(car.position.x, car.position.z, 0, this.color);
      dirt.settle(dt, this.stain('sand'), weather.dust);
    }
  }

  /** Under the falling water: it bursts on the roof and takes nearly all dirt with it. */
  private drench(dt: number, car: Car, dirt: CarDirt | null) {
    const speed = car.velocity.length();
    dirt?.shower(speed * dt);
    for (let n = dt * (60 + speed * 6) + Math.random(); n >= 1; n--) {
      const [a, b] = [(Math.random() - 0.5) * 1.7, (Math.random() - 0.5) * 3.6];
      this.at.copy(car.position).addScaledVector(this.side, a).addScaledVector(car.forwardAxis as Vector3, b);
      this.at.y += 0.75 + Math.random() * 0.2;
      this.v.copy(car.velocity).multiplyScalar(0.55).addScaledVector(this.side, a * 3.4 + (Math.random() - 0.5) * 2);
      this.v.y = 1.2 + Math.random() * 2.6;
      if (Math.random() < 0.45) this.puffs.spawn(this.at, this.v, this.c2.set(0xe2f1f6), 0.2, 2.2, 0.55, 6, 0.6, 0.5);
      else this.hard.spawn(this.at, this.v, this.c2.set(0xcfe6ee), 0.06, 0, 0.8, 10, 0.2);
    }
  }

  private ford(car: Car, speed: number) {
    const n = Math.min(5, Math.ceil(speed / 6));
    for (let i = 0; i < n; i++) {
      const s = i % 2 ? 1 : -1;
      this.at.copy(car.position).addScaledVector(this.side, s * 0.85);
      this.at.addScaledVector(car.forwardAxis as Vector3, 1.2 - Math.random() * 1.6);
      this.at.y -= 0.35;
      this.v.copy(car.velocity).multiplyScalar(0.35).addScaledVector(this.side, s * (1.5 + speed * 0.16) * (0.6 + Math.random()));
      this.v.y = 1.6 + Math.random() * (1 + speed * 0.12);
      if (Math.random() < 0.6) this.puffs.spawn(this.at, this.v, this.c2.set(0xdcecf2), 0.2, 2.4, 0.7, 6, 0.6, 0.6);
      else this.hard.spawn(this.at, this.v, this.c2.set(0xc4dde6), 0.07, 0, 0.8, 10, 0.2);
    }
  }

  /** Dust behind somebody else's wheels. */
  trail(x: number, y: number, z: number, vx: number, vz: number) {
    const g = this.world.locate(x, z, this.g);
    const st = this.world.roadState(g.s, this.state);
    if (st.wet > 0.45 || st.mud > 0.4 || g.d > g.halfWidth) return;
    this.paint.at(g, x, z, this.color);
    if (st.snow > 0.4) this.color.copy(POWDER);
    else this.color.lerp(DUST, 0.45);
    this.at.set(x + (Math.random() - 0.5) * 1.6, y + 0.15, z + (Math.random() - 0.5) * 0.6);
    this.v.set(vx * 0.2 + (Math.random() - 0.5), 0.5 + Math.random() * 0.6, vz * 0.2 + (Math.random() - 0.5));
    this.puffs.spawn(this.at, this.v, this.color, 0.35 + Math.random() * 0.2, 3, 1.4 + Math.random(), -0.35, 1.4, 0.45);
  }

  /** Flame from the exhaust. at = tip of the pipe in the world. */
  flame(at: Vector3, car: Car) {
    const back = car.forwardAxis as Vector3;
    for (let i = 0; i < 8; i++) {
      this.v.copy(car.velocity).addScaledVector(back, -3 - Math.random() * 9);
      this.v.x += (Math.random() - 0.5) * 1.2;
      this.v.y += (Math.random() - 0.2) * 1.2;
      this.v.z += (Math.random() - 0.5) * 1.2;
      const heat = Math.random();
      this.c2.setRGB(4.5, lerp(0.9, 2.6, heat), lerp(0.1, 0.9, heat * heat));
      this.at.copy(at).addScaledVector(back, -0.15 - Math.random() * 0.45);
      this.hot.spawn(this.at, this.v, this.c2, 0.15 + Math.random() * 0.15, 0.6, 0.09 + Math.random() * 0.12, -1, 3);
    }
  }

  sparks(at: Vector3, car: Car, strength: number) {
    for (let i = 0; i < 5 + strength * 16; i++) {
      this.v.copy(car.velocity).multiplyScalar(0.5);
      this.v.x += (Math.random() - 0.5) * 9;
      this.v.y += 1 + Math.random() * 5;
      this.v.z += (Math.random() - 0.5) * 9;
      this.c2.setRGB(4, 2.2 + Math.random(), 0.5);
      this.hot.spawn(at, this.v, this.c2, 0.035 + Math.random() * 0.03, 0, 0.35 + Math.random() * 0.4, 12, 0.3);
    }
  }

  /** A burst when something is hit. */
  crash(at: Vector3, strength: number) {
    for (let i = 0; i < 6 + strength * 10; i++) {
      this.at.copy(at);
      this.v.set((Math.random() - 0.5) * 6, 1 + Math.random() * 4, (Math.random() - 0.5) * 6);
      this.hard.spawn(this.at, this.v, i % 2 ? GRASS_BIT : SPLASH, 0.06 + Math.random() * 0.08, 0, 0.9, 10, 0.2);
    }
  }

  dispose() {
    this.puffs.dispose();
    this.motes.dispose();
    this.hard.dispose();
    this.hot.dispose();
    this.tracks.dispose();
    this.fall.dispose();
    this.rain.dispose();
    this.root.removeFromParent();
  }
}
