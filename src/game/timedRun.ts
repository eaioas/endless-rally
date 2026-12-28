import type { Group, Vector3 } from 'three';
import type { Sound } from '../audio/sound';
import { loadRecord, saveRecord, type StageRecord } from '../core/save';
import {
  GhostRecorder,
  MISS_PENALTY,
  RESET_PENALTY,
  STAGE_START,
  StageRun,
  ghostAt,
  medalFor,
  parTime,
  type GhostPose,
  type StageDef,
} from '../modes/stage';
import type { Car } from '../physics/car';
import { CarModel } from '../render/carModel';
import { Gates } from '../render/gates';
import type { Hud } from '../ui/hud';
import type { Result } from '../ui/menu';
import type { World } from '../world/world';

/** Seconds between the finish line and the result screen. */
const ROLL_OUT = 1.8;
const GHOST_PAINT = { name: '', paint: 0xbfe6ff, stripe: 0xffffff, second: 0xffffff };

/** A drive from A to B: gates, clock, best run and its ghost. The rules themselves are in modes/stage. */
export class TimedRun {
  readonly run: StageRun;
  private readonly gates: Gates;
  private readonly par: number;
  private readonly record: StageRecord | null;
  private readonly recorder = new GhostRecorder();
  private readonly ghost: CarModel | null = null;
  private readonly pose: GhostPose = { position: [0, 0, 0], rotation: [0, 0, 0, 1] };
  private after = 0;

  constructor(
    private readonly def: StageDef,
    world: World,
    gravity: number,
    root: Group,
    private readonly hud: Hud,
    private readonly sound: Sound,
  ) {
    this.run = new StageRun(def);
    this.gates = new Gates(world, this.run);
    root.add(this.gates.root);
    this.record = loadRecord(def.id);
    if (this.record && this.record.ghost.length > 14) {
      this.ghost = new CarModel(this.record.car, GHOST_PAINT, true);
      root.add(this.ghost.root);
    }
    this.par = parTime(world, STAGE_START, this.run.finish, gravity);
    hud.startStage(world.terrain.road, this.run);
  }

  /** Going back to the road costs time while the clock runs. Returns false when it is not allowed yet. */
  penalise(): boolean {
    if (this.run.phase !== 'run') return false;
    this.run.penalty += RESET_PENALTY;
    return true;
  }

  /** One physics step. Returns the result once the car has rolled out after the finish. */
  step(dt: number, car: Car, carId: string, s: number, offset: number): Result | null {
    const { run, hud, sound } = this;
    const event = run.step(dt, s, offset);
    if (run.phase === 'run') this.recorder.sample(run.time, car);
    switch (event?.type) {
      case 'count':
        hud.count(String(event.left));
        sound.beep(false);
        break;
      case 'go':
        hud.count('Старт!');
        sound.beep(true);
        break;
      case 'split':
        hud.showSplit(event.time, this.record?.splits[event.index]);
        sound.chime();
        break;
      case 'missed':
        hud.toast(`Отметка пропущена: +${MISS_PENALTY} с`);
        break;
      case 'finish':
        hud.count('Финиш');
        sound.chime();
        if (!this.record || event.time < this.record.time) {
          const saved = saveRecord(this.def.id, { car: carId, time: event.time, splits: [...run.splits], ghost: this.recorder.data });
          if (!saved) hud.toast('Не удалось сохранить результат: хранилище браузера недоступно', 4);
        }
        break;
    }
    if (run.phase !== 'done') return null;
    this.after += dt;
    if (this.after <= ROLL_OUT) return null;
    return {
      def: this.def,
      time: run.total,
      penalty: run.penalty,
      medal: medalFor(run.total, this.par),
      par: this.par,
      best: this.record?.time ?? null,
    };
  }

  draw(car: Vector3, s: number) {
    if (this.ghost && this.record) {
      const pose = this.run.phase === 'run' ? ghostAt(this.record.ghost, this.run.time, this.pose) : null;
      // Hidden when it would sit right on top of the car and block the view.
      const near = pose ? Math.hypot(pose.position[0] - car.x, pose.position[2] - car.z) : 0;
      this.ghost.root.visible = pose !== null && near > 3.2;
      if (pose) {
        this.ghost.root.position.set(...pose.position);
        this.ghost.root.quaternion.set(...pose.rotation);
      }
    }
    this.hud.updateStage(this.run, s);
  }

  dispose() {
    this.gates.dispose();
    this.ghost?.dispose();
  }
}
