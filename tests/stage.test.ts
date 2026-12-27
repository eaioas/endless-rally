import { describe, expect, it } from 'vitest';
import { hashString } from '../src/core/rng';
import { Autopilot } from '../src/modes/autopilot';
import { PaceNotes, tulip } from '../src/modes/paceNotes';
import {
  GhostRecorder,
  MISS_PENALTY,
  STAGES,
  STAGE_START,
  StageRun,
  formatTime,
  ghostAt,
  medalFor,
  medalTimes,
  parTime,
  type StageEvent,
} from '../src/modes/stage';
import { Car } from '../src/physics/car';
import { newSample } from '../src/world/terrain';
import { World } from '../src/world/world';
import { DT } from './helpers';

describe.each(STAGES)('трасса «$name»', (def) => {
  it('автопилот проходит её от старта до финиша, призрак повторяет заезд', () => {
    const world = new World(hashString(def.seed), def);
    const road = world.terrain.road;
    const car = new Car(world);
    const pilot = new Autopilot();
    const run = new StageRun(def);
    const ghost = new GhostRecorder();
    const events: StageEvent[] = [];
    const track: [number, number, number][] = [];
    const g = newSample();
    car.place(road.at(road.x, STAGE_START), road.at(road.z, STAGE_START), road.at(road.heading, STAGE_START));
    for (let i = 0; run.phase !== 'done' && i < 600 / DT; i++) {
      if (i % 4 === 0) pilot.update(car, world);
      car.step(DT, run.phase === 'countdown' ? { throttle: 0, brake: 0, steer: 0, handbrake: 1 } : pilot.input);
      world.locate(car.position.x, car.position.z, g);
      const event = run.step(DT, world.progress(car.position.x, car.position.z), g.d - g.halfWidth);
      if (event) events.push(event);
      if (run.phase === 'run') {
        ghost.sample(run.time, car);
        if (i % 97 === 0) track.push([run.time, car.position.x, car.position.z]);
      }
    }
    expect(events.map((e) => e.type)).toEqual(['count', 'count', 'count', 'go', 'split', 'split', 'split', 'finish']);
    expect(run.splits).toEqual([...run.splits].sort((a, b) => a - b));

    // A calm autopilot earns something, but leaves gold to people.
    const par = parTime(world, STAGE_START, run.finish, car.config.gravity);
    const t = medalTimes(par);
    expect(run.total).toBeGreaterThan(t.gold);
    expect(run.total).toBeLessThan(t.bronze);

    const pose = { position: [0, 0, 0] as [number, number, number], rotation: [0, 0, 0, 1] as [number, number, number, number] };
    for (const [time, x, z] of track.slice(0, -1)) {
      expect(ghostAt(ghost.data, time, pose)).not.toBeNull();
      expect(Math.hypot(pose.position[0] - x, pose.position[2] - z)).toBeLessThan(0.6);
    }
    expect(ghostAt(ghost.data, run.time + 5, pose)).toBeNull();
    expect(JSON.stringify(ghost.data).length).toBeLessThan(250_000);
  });
});

describe('хронометраж', () => {
  it('пропущенная отметка даёт штраф, а не конец заезда', () => {
    const run = new StageRun(STAGES[0]);
    while (run.phase === 'countdown') run.step(DT, STAGE_START, -3);
    // Past the first checkpoint, but 40 metres away from the road.
    expect(run.step(DT, run.checkpoints[0] + 5, 40)).toBeNull();
    expect(run.step(DT, run.checkpoints[0] + 70, 40)?.type).toBe('missed');
    expect(run.penalty).toBe(MISS_PENALTY);
    expect(run.phase).toBe('run');
  });

  it('медали и запись времени', () => {
    expect(medalFor(100, 100)).toBe('gold');
    expect(medalFor(115, 100)).toBe('silver');
    expect(medalFor(135, 100)).toBe('bronze');
    expect(medalFor(200, 100)).toBeNull();
    expect(formatTime(154.557)).toBe('2:34,56');
    expect(formatTime(59.999)).toBe('1:00,00');
  });
});

describe('подсказки штурмана', () => {
  it('идут по порядку, сторона совпадает с дорогой, рисунок построен', () => {
    const road = new World(5).terrain.road;
    const notes = new PaceNotes(road, 40);
    notes.scanTo(12_000);
    const corners = notes.notes.filter((n) => n.kind === 'corner');
    expect(corners.length).toBeGreaterThan(40);
    for (let i = 1; i < notes.notes.length; i++) expect(notes.notes[i].s).toBeGreaterThanOrEqual(notes.notes[i - 1].s);
    for (const n of corners) {
      const turned = road.at(road.heading, n.end) - road.at(road.heading, n.s);
      expect(Math.sign(turned)).toBe(n.dir);
      expect(tulip(road, n).path).not.toContain('NaN');
    }
    expect(new Set(corners.map((n) => n.grade)).size).toBeGreaterThanOrEqual(5);
  });

  it('пройденные повороты исчезают', () => {
    const road = new World(5).terrain.road;
    const notes = new PaceNotes(road, 40);
    for (let s = 40; s < 5000; s += 20) {
      for (const n of notes.upcoming(s, 30)) expect(n.end).toBeGreaterThan(s);
    }
    expect(notes.notes.length).toBeLessThan(20);
  });
});
