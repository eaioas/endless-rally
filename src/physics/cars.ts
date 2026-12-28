import { DEFAULT_CAR, type CarConfig } from './carConfig';

export interface EngineSpec {
  /** Total ratios including the final drive. */
  gears: number[];
  reverse: number;
  maxRpm: number;
  /** Share of peak torque by rpm. */
  curve: [rpm: number, share: number][];
  /** How much of the torque comes from the turbo, 0..1, and how slowly it wakes up, seconds. */
  turbo: number;
  lag: number;
}

export interface CarSpec {
  id: string;
  name: string;
  /** One line for the garage. */
  about: string;
  layout: string;
  power: number;
  config: CarConfig;
  engine: EngineSpec;
  /** Ignition pulses per crank turn, roughness and turbo whistle for the sound. */
  sound: { fire: number; grit: number; whistle: number };
}

/** Springs, dampers and roll bars grow with the mass, so every car sits and breathes alike. */
function build(mass: number, changes: Partial<CarConfig>): CarConfig {
  const k = mass / DEFAULT_CAR.mass;
  return {
    ...DEFAULT_CAR,
    mass,
    spring: Math.round(DEFAULT_CAR.spring * k),
    dampBump: Math.round(DEFAULT_CAR.dampBump * k),
    dampRebound: Math.round(DEFAULT_CAR.dampRebound * k),
    antiRollFront: Math.round(DEFAULT_CAR.antiRollFront * k),
    antiRollRear: Math.round(DEFAULT_CAR.antiRollRear * k),
    inertiaPitch: Math.round(DEFAULT_CAR.inertiaPitch * k),
    inertiaRoll: Math.round(DEFAULT_CAR.inertiaRoll * k),
    ...changes,
  };
}

/**
 * The first car carries the handling agreed with the player: grippy, honest wheel, tail swings into corners.
 * The others are original designs in the spirit of mid-eighties rallying: own names, own shapes.
 */
export const CARS: CarSpec[] = [
  {
    id: 'spark',
    name: 'Искра',
    about: 'Универсал для любой дороги. С неё удобно начинать.',
    layout: 'Полный привод',
    power: 290,
    config: DEFAULT_CAR,
    engine: {
      gears: [14.2, 10.0, 7.5, 5.7, 4.25],
      reverse: 13.5,
      maxRpm: 7300,
      curve: [[900, 0.55], [2000, 0.8], [3400, 1], [5200, 0.98], [6500, 0.86], [7200, 0.6], [7400, 0]],
      turbo: 0,
      lag: 0.1,
    },
    sound: { fire: 2, grit: 0.5, whistle: 0.2 },
  },
  {
    id: 'granite',
    name: 'Гранит',
    about: 'Короткое купе с тяжёлым носом. Любит сброс газа перед поворотом, выстреливает на выходе.',
    layout: 'Мотор спереди, полный привод',
    power: 480,
    config: build(1110, {
      frontAxle: 0.95,
      rearAxle: 1.27,
      halfTrack: 0.79,
      inertiaYaw: 1700,
      driveFront: 0.42,
      engineTorque: 520,
      gripFront: 1.05,
      gripRear: 1.1,
      airDrag: 0.82,
      downforce: 0.55,
      brakeTorque: 5600,
      steerHigh: 0.175,
      turnIn: 3.3,
      turnLift: 1.7,
      turnBrake: 2.3,
      turnAngle: 0.29,
      assistSpin: 18,
      bodyHalf: 0.91,
      bodyNose: 1.72,
      bodyTail: 1.92,
      bodyRoof: 0.84,
    }),
    engine: {
      gears: [13.4, 9.7, 7.3, 5.8, 4.65],
      reverse: 13,
      maxRpm: 7900,
      curve: [[900, 0.4], [2500, 0.62], [3800, 1], [6000, 1], [7400, 0.85], [7900, 0.6], [8100, 0]],
      turbo: 0.42,
      lag: 0.38,
    },
    sound: { fire: 2.5, grit: 0.75, whistle: 0.9 },
  },
  {
    id: 'swift',
    name: 'Стриж',
    about: 'Лёгкий хэтчбек с мотором за сиденьями. Самый быстрый и вёрткий.',
    layout: 'Мотор в центре, полный привод',
    power: 430,
    config: build(930, {
      frontAxle: 1.4,
      rearAxle: 1.14,
      halfTrack: 0.75,
      inertiaYaw: 1330,
      driveFront: 0.34,
      engineTorque: 420,
      gripFront: 1.05,
      gripRear: 1.05,
      steerHigh: 0.185,
      steerRate: 10,
      assistYawDamp: 3.0,
      airDrag: 0.7,
      brakeTorque: 4700,
      turnIn: 3.9,
      driftAngle: 0.7,
      driftRest: 0.5,
      driftRate: 0.9,
      turnAngle: 0.33,
      assistSpin: 15,
      turnLift: 1.6,
      bodyHalf: 0.86,
      bodyNose: 1.98,
      bodyTail: 1.68,
      bodyRoof: 0.86,
    }),
    engine: {
      gears: [13.8, 10.1, 7.7, 6.0, 4.75],
      reverse: 13,
      maxRpm: 7800,
      curve: [[900, 0.45], [2400, 0.68], [3900, 1], [6200, 1], [7300, 0.86], [7800, 0.6], [8000, 0]],
      turbo: 0.34,
      lag: 0.26,
    },
    sound: { fire: 2, grit: 0.7, whistle: 1 },
  },
  {
    id: 'arrow',
    name: 'Стрела',
    about: 'Низкое купе с задним приводом. Живёт в заносе и любит точный газ.',
    layout: 'Мотор в центре, задний привод',
    power: 325,
    config: build(970, {
      frontAxle: 1.36,
      rearAxle: 1.08,
      halfTrack: 0.77,
      inertiaYaw: 1500,
      driveFront: 0,
      centreLock: 0,
      engineTorque: 330,
      gripFront: 1.01,
      gripRear: 1.05,
      steerHigh: 0.18,
      assistCounterSteer: 0.5,
      assistYawDamp: 2.8,
      assistSpin: 15,
      assistTraction: 1,
      tractionFrom: 0.55,
      airDrag: 0.6,
      brakeTorque: 4700,
      mountHeight: 0.33,
      turnIn: 3.2,
      turnLift: 1.6,
      driftAngle: 0.7,
      driftRest: 0.5,
      driftRate: 0.9,
      turnAngle: 0.42,
      bodyHalf: 0.92,
      bodyNose: 2.1,
      bodyTail: 1.78,
      bodyRoof: 0.68,
    }),
    engine: {
      gears: [13.0, 9.3, 7.0, 5.45, 4.35],
      reverse: 12.5,
      maxRpm: 8000,
      curve: [[900, 0.6], [2000, 0.82], [4200, 1], [6300, 0.98], [7500, 0.85], [8000, 0.6], [8200, 0]],
      turbo: 0,
      lag: 0.1,
    },
    sound: { fire: 2, grit: 0.55, whistle: 0.5 },
  },
  {
    id: 'hedgehog',
    name: 'Ёж',
    about: 'Квадратный малыш с большим V6. Ровная тяга, прощает ошибки.',
    layout: 'Мотор в центре, полный привод',
    power: 380,
    config: build(1040, {
      frontAxle: 1.25,
      rearAxle: 1.16,
      halfTrack: 0.8,
      inertiaYaw: 1420,
      driveFront: 0.36,
      engineTorque: 350,
      gripFront: 1.05,
      gripRear: 1.07,
      steerHigh: 0.185,
      assistYawDamp: 3.6,
      airDrag: 1.0,
      downforce: 0.8,
      brakeTorque: 5200,
      turnIn: 3.6,
      driftAngle: 0.7,
      driftRest: 0.5,
      driftRate: 0.9,
      turnAngle: 0.29,
      assistSpin: 17,
      turnLift: 2.0,
      turnBrake: 2.4,
      bodyHalf: 0.92,
      bodyNose: 1.68,
      bodyTail: 1.56,
      bodyRoof: 0.88,
    }),
    engine: {
      gears: [15.2, 11.0, 8.4, 6.7, 5.4],
      reverse: 14,
      maxRpm: 8900,
      curve: [[900, 0.6], [2500, 0.82], [5000, 0.97], [7000, 1], [8300, 0.9], [8900, 0.6], [9100, 0]],
      turbo: 0,
      lag: 0.1,
    },
    sound: { fire: 3, grit: 0.35, whistle: 0 },
  },
];

export const carById = (id: string): CarSpec => CARS.find((c) => c.id === id) ?? CARS[0];
