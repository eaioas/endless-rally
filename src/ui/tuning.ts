import GUI from 'lil-gui';
import { store } from '../core/store';
import type { Car } from '../physics/car';
import type { CarConfig } from '../physics/carConfig';
import type { CarSpec } from '../physics/cars';
import { SURFACE_LABELS, type SurfaceName } from '../physics/surfaces';

/** Each car keeps its own settings. The version grows when the handling is retuned, so old numbers do not spoil it. */
const storeKey = (id: string) => (`rally.car.${id}.v3`);

type Row = [key: keyof CarConfig, label: string, min: number, max: number, step: number];
const FOLDERS: [title: string, open: boolean, rows: Row[]][] = [
  [
    'Характер заноса',
    true,
    [
      ['gripFront', 'Сцепление спереди', 0.6, 1.4, 0.005],
      ['gripRear', 'Сцепление сзади', 0.6, 1.4, 0.005],
      ['driveFront', 'Тяга на перед', 0, 1, 0.01],
      ['handbrakeTorque', 'Сила ручника', 500, 6000, 50],
      ['driftHold', 'Власть над заносом', 0, 1, 0.05],
      ['driftAngle', 'Угол с рулём, рад', 0.3, 1.2, 0.01],
      ['driftRest', 'Угол на одном газу, рад', 0.1, 1, 0.01],
      ['driftRate', 'Быстрота угла', 0.3, 3, 0.05],
      ['driftFrom', 'Срыв на газу, рад', 0.05, 0.6, 0.01],
      ['driftCarry', 'Сохранять скорость', 0, 1, 0.05],
      ['driftPull', 'Тянуть за носом', 0, 1.2, 0.05],
    ],
  ],
  [
    'Руль',
    true,
    [
      ['steerLow', 'Угол на малой скорости', 0.3, 0.78, 0.01],
      ['steerHigh', 'Угол на большой', 0.05, 0.4, 0.005],
      ['steerFadeSpeed', 'Когда угол падает, м/с', 5, 40, 0.5],
      ['steerRate', 'Быстрота колёс', 1, 14, 0.1],
      ['steerBite', 'Зацеп передних колёс', 0, 3, 0.05],
    ],
  ],
  [
    'Вход в поворот',
    true,
    [
      ['turnIn', 'Острота входа', 0, 8, 0.1],
      ['turnLift', 'Доворот при сбросе газа', 0, 6, 0.1],
      ['turnBrake', 'Доворот с тормозом', 0, 6, 0.1],
      ['turnAngle', 'Угол заноса, рад', 0.05, 0.9, 0.01],
    ],
  ],
  [
    'Помощники',
    true,
    [
      ['assistCounterSteer', 'Доворот в занос', 0, 1.2, 0.02],
      ['assistYawDamp', 'Гашение вращения', 0, 4, 0.05],
      ['assistSpin', 'Защита от разворота', 0, 30, 0.25],
      ['assistTraction', 'Контроль тяги', 0, 1, 0.05],
      ['tractionFrom', 'Допустимая пробуксовка', 0.3, 2, 0.05],
      ['assistAbs', 'ABS', 0, 1, 0.05],
      ['assistAir', 'Выравнивание в прыжке', 0, 12, 0.25],
    ],
  ],
  [
    'Мотор и тормоза',
    false,
    [
      ['engineTorque', 'Мощь мотора', 120, 700, 5],
      ['engineBrake', 'Торможение мотором', 0, 150, 5],
      ['brakeTorque', 'Сила тормозов', 1000, 9000, 100],
      ['brakeFront', 'Тормоза на перед', 0.3, 0.9, 0.01],
      ['airDrag', 'Сопротивление воздуха', 0, 2, 0.01],
      ['downforce', 'Прижим', 0, 2, 0.05],
    ],
  ],
  [
    'Подвеска и кузов',
    false,
    [
      ['spring', 'Жёсткость пружин', 12000, 70000, 500],
      ['dampBump', 'Амортизатор: сжатие', 200, 7000, 50],
      ['dampRebound', 'Амортизатор: отбой', 200, 9000, 50],
      ['suspensionTravel', 'Ход подвески, м', 0.12, 0.4, 0.01],
      ['antiRollFront', 'Стабилизатор спереди', 0, 40000, 500],
      ['antiRollRear', 'Стабилизатор сзади', 0, 40000, 500],
      ['rollStability', 'Меньше крена', 0, 1, 0.01],
      ['pitchStability', 'Меньше клевков', 0, 1, 0.01],
      ['mass', 'Масса, кг', 700, 2200, 10],
      ['gravity', 'Гравитация', 5, 20, 0.1],
    ],
  ],
];

export function loadTuning(spec: CarSpec): CarConfig {
  const config = { ...spec.config };
  try {
    const saved = JSON.parse(store.getItem(storeKey(spec.id)) ?? '{}') as Partial<CarConfig>;
    for (const key of Object.keys(config) as (keyof CarConfig)[]) {
      const v = saved[key];
      if (typeof v === 'number' && Number.isFinite(v)) config[key] = v;
    }
  } catch {
    // Damaged settings are not worth stopping the game for.
  }
  return config;
}

/** Live settings for the car plus a readout of what each wheel is doing. */
export class TuningPanel {
  private readonly gui: GUI;
  private readonly telemetry = document.getElementById('telemetry') as HTMLElement;
  private readonly cells: { load: HTMLElement; slip: HTMLElement }[] = [];
  visible = false;

  constructor(
    spec: CarSpec,
    private readonly config: CarConfig,
    override: (surface: SurfaceName | null) => void,
    say: (text: string) => void,
    /** Called after every change, to pass the numbers on to the car. */
    changed: () => void,
  ) {
    this.gui = new GUI({ title: `${spec.name}: настройка (T)`, width: 330 });
    const ground = { surface: 'auto' };
    const options: Record<string, string> = { 'Как в мире': 'auto' };
    for (const [key, label] of Object.entries(SURFACE_LABELS)) options[label] = key;
    this.gui
      .add(ground, 'surface', options)
      .name('Покрытие для проверки')
      .onChange((v: string) => {
        override(v === 'auto' ? null : (v as SurfaceName));
      });

    for (const [title, open, rows] of FOLDERS) {
      const folder = this.gui.addFolder(title);
      for (const [key, label, min, max, step] of rows) folder.add(config, key, min, max, step).name(label);
      if (!open) folder.close();
    }
    this.gui.onChange(() => {
      store.setItem(storeKey(spec.id), JSON.stringify(config));
      changed();
    });
    this.gui.add(
      {
        copy: () => {
          navigator.clipboard.writeText(JSON.stringify(config, null, 2)).then(
            () => say('Настройки скопированы'),
            () => say('Браузер не дал доступ к буферу обмена'),
          );
        },
      },
      'copy',
    ).name('Скопировать настройки (JSON)');
    this.gui.add(
      {
        reset: () => {
          Object.assign(config, spec.config);
          store.removeItem(storeKey(spec.id));
          this.gui.controllersRecursive().forEach((c) => c.updateDisplay());
          changed();
          say('Заводские настройки');
        },
      },
      'reset',
    ).name('Вернуть заводские');
    this.gui.hide();

    this.telemetry.textContent = '';
    for (let i = 0; i < 4; i++) {
      const box = document.createElement('div');
      box.innerHTML = '<i></i><b></b>';
      this.telemetry.appendChild(box);
      this.cells.push({ load: box.querySelector('i')!, slip: box.querySelector('b')! });
    }
  }

  dispose() {
    if (this.visible) this.toggle();
    this.gui.destroy();
  }

  toggle() {
    this.visible = !this.visible;
    this.gui.show(this.visible);
    this.telemetry.classList.toggle('on', this.visible);
  }

  update(car: Car) {
    if (!this.visible) return;
    const full = (this.config.mass * this.config.gravity) / 2;
    car.wheels.forEach((w, i) => {
      const { load, slip } = this.cells[i];
      load.style.transform = `scaleY(${Math.min(1, w.load / full).toFixed(3)})`;
      // Green = gripping, yellow = at the limit, red = sliding.
      load.style.background = !w.grounded ? '#5b636b' : w.slip < 0.8 ? '#6fae5a' : w.slip < 1.5 ? '#e3b23c' : '#d9502f';
      slip.textContent = w.grounded ? w.slip.toFixed(1) : '–';
    });
  }
}
