import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { InstancedMesh, Mesh, Object3D } from 'three';
import { hashString, mulberry32 } from '../src/core/rng';
import { Autopilot } from '../src/modes/autopilot';
import { STAGES } from '../src/modes/stage';
import { Car } from '../src/physics/car';
import { CARS } from '../src/physics/cars';
import { shellOf, trimOf } from '../src/render/carBodies';
import { LIVERIES } from '../src/render/carPaint';
import { Life } from '../src/render/life';
import { WorldView } from '../src/render/worldView';
import { World } from '../src/world/world';

/**
 * A short hash of everything the player could notice: roads, ground, things on it, cars, handling.
 * After a refactoring all lines must stay the same. After a deliberate change only the expected
 * ones may differ: check that, then accept them with `npm run fingerprint -- --save`.
 */
const FILE = 'tools/fingerprint.json';

class Hash {
  private h = 0x811c9dc5;
  private readonly f = new Float32Array(1);
  private readonly u = new Uint32Array(this.f.buffer);
  add(v: number) {
    // Rounded, so that a harmless last-digit difference between machines does not count.
    // Adding zero turns -0 into 0: the same number must not count as a change.
    this.f[0] = Math.round(v * 1000) / 1000 + 0;
    this.h = Math.imul(this.h ^ this.u[0], 0x01000193) >>> 0;
  }
  all(list: ArrayLike<number>) {
    for (let i = 0; i < list.length; i++) this.add(list[i]);
  }
  toString() {
    return this.h.toString(16).padStart(8, '0');
  }
}

/** Each object is hashed by itself and the results are sorted: the order of drawing is not part of the picture. */
function hashScene(root: Object3D): string {
  const found: string[] = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const mesh = o as Mesh & Partial<InstancedMesh>;
    // A kind of thing that does not stand here is no part of the picture: new kinds change nothing.
    if (!mesh.geometry || (mesh.isInstancedMesh && mesh.count === 0)) return;
    const h = new Hash();
    h.all([o.matrixWorld.elements[12], o.matrixWorld.elements[13], o.matrixWorld.elements[14]]);
    const instanced = mesh.isInstancedMesh ? mesh.count! : -1;
    h.add(instanced);
    if (instanced >= 0) {
      h.all((mesh.instanceMatrix!.array as Float32Array).subarray(0, instanced * 16));
      if (mesh.instanceColor) h.all((mesh.instanceColor.array as Float32Array).subarray(0, instanced * 3));
    }
    for (const name of Object.keys(mesh.geometry.attributes).sort()) h.all(mesh.geometry.attributes[name].array);
    found.push(h.toString());
  });
  return hashString(found.sort().join()).toString(16).padStart(8, '0');
}

function measure(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const def of STAGES) {
    const { road } = new World(hashString(def.seed), def).terrain;
    road.ensureLength(def.length + 400);
    const h = new Hash();
    for (let i = 0; i < def.length / 2 + 60; i++) h.all([road.x[i], road.y[i], road.z[i], road.halfWidth[i]]);
    out[`трасса «${def.name}»`] = h.toString();
  }
  for (const [name, season, s] of [['лето', 'summer', 900], ['осень', 'autumn', 2300], ['зима', 'winter', 3300], ['весна', 'spring', 4600]] as const) {
    const world = new World(hashString('test1'), { season, weather: 'clear' });
    const { road } = world.terrain;
    const view = new WorldView(world);
    view.setQuality('medium');
    view.update(road.at(road.x, s), road.at(road.z, s), 0, Infinity);
    out[`мир, ${name}`] = hashScene(view.root);
    const fair = new World(world.terrain.seed, { season, weather: 'clear' }, true);
    const life = new Life(fair, [s + 30]);
    const car = new Car(fair);
    car.place(road.at(road.x, s), road.at(road.z, s), road.at(road.heading, s));
    car.velocity.set(0, 0, 20);
    // Birds take off in random directions: here always in the same ones.
    Math.random = mulberry32(1);
    for (let i = 0; i < 60; i++) {
      car.position.z += 1 / 3;
      life.update(1 / 60, car, 0, 0);
    }
    out[`живое, ${name}`] = hashScene(life.root);
  }
  for (const spec of CARS) {
    const h = new Hash();
    for (const g of [shellOf(spec.id), trimOf(spec.id, LIVERIES[0])]) h.all(g.attributes.position.array);
    out[`кузов «${spec.name}»`] = h.toString();
    const world = new World(77, { season: 'cycle', weather: 'auto' });
    const { road } = world.terrain;
    const car = new Car(world, { ...spec.config }, spec.engine);
    const pilot = new Autopilot();
    car.place(road.at(road.x, 40), road.at(road.z, 40), road.at(road.heading, 40));
    const d = new Hash();
    for (let i = 0; i < 120 * 40; i++) {
      if (i % 4 === 0) pilot.update(car, world);
      car.step(1 / 120, pilot.input);
      if (i % 240 === 0) d.all([car.position.x, car.position.y, car.position.z, car.speed]);
    }
    out[`езда «${spec.name}»`] = d.toString();
  }
  return out;
}

export function main(args: string[]): number {
  const now = measure();
  if (args.includes('--save') || !existsSync(FILE)) {
    writeFileSync(FILE, `${JSON.stringify(now, null, 2)}\n`);
    console.log(`Отпечаток сохранён, строк: ${Object.keys(now).length}`);
    return 0;
  }
  const saved = JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, string>;
  const changed = [...new Set([...Object.keys(saved), ...Object.keys(now)])].filter((k) => saved[k] !== now[k]);
  if (!changed.length) {
    console.log('Отпечаток совпадает: дороги, мир, машины и езда не изменились.');
    return 0;
  }
  console.log(`Изменилось (${changed.length}):\n  ${changed.join('\n  ')}\nЕсли так и задумано: npm run fingerprint -- --save`);
  return 1;
}
