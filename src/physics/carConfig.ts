/** Every number that shapes the driving feel. The F1/T panel edits this object live. */
export interface CarConfig {
  mass: number;
  inertiaPitch: number;
  inertiaYaw: number;
  inertiaRoll: number;
  gravity: number;

  frontAxle: number;
  rearAxle: number;
  halfTrack: number;
  wheelRadius: number;
  wheelInertia: number;

  /** Suspension mount height above the centre of mass. */
  mountHeight: number;
  /** Mount to wheel centre distance at full droop. */
  suspensionLength: number;
  suspensionTravel: number;
  spring: number;
  dampBump: number;
  dampRebound: number;
  antiRollFront: number;
  antiRollRear: number;

  gripFront: number;
  gripRear: number;
  /** 0 = tyre forces act at the ground (car leans a lot), 1 = at the centre of mass (no lean). */
  rollStability: number;
  pitchStability: number;

  engineTorque: number;
  engineBrake: number;
  driveFront: number;
  /** Coupling between the axles; 0 for a car driven by one axle. */
  centreLock: number;
  brakeTorque: number;
  brakeFront: number;
  handbrakeTorque: number;
  airDrag: number;
  downforce: number;

  /** Body size for collisions, metres from the centre of mass. */
  bodyHalf: number;
  bodyNose: number;
  bodyTail: number;
  bodyRoof: number;

  steerLow: number;
  steerHigh: number;
  steerFadeSpeed: number;
  steerRate: number;
  /** Front tyres are kept within this many peaks of slip: more lock would only make them plough. */
  steerBite: number;
  /** Eagerness to rotate, rad/s²: always, with the throttle closed, and on the brakes. */
  turnIn: number;
  turnLift: number;
  turnBrake: number;
  /** Angle of slide the help above aims for, radians: past it the car is on its own. */
  turnAngle: number;

  /** Command over a slide, 0..1: the wheel sets its angle and the throttle keeps it. 0 = the car straightens by itself. */
  driftHold: number;
  /** Angles of slide, radians: the widest one the wheel asks for, and the widest the throttle alone keeps. */
  driftAngle: number;
  driftRest: number;
  /** How fast the wheel changes the angle, rad/s. */
  driftRate: number;
  /** How far past an ordinary corner a slide begins with the throttle open, radians. */
  driftFrom: number;
  /** Share of the speed lost to sliding that the throttle gives back. */
  driftCarry: number;
  /** How strongly a sliding car is drawn to where its nose points, shares of gravity. */
  driftPull: number;

  assistCounterSteer: number;
  assistYawDamp: number;
  assistSpin: number;
  assistTraction: number;
  /** Wheelspin allowed on a straight before traction control steps in; full steering always allows 1.4. */
  tractionFrom: number;
  assistAbs: number;
  assistAir: number;
}

export const DEFAULT_CAR: CarConfig = {
  mass: 1220,
  inertiaPitch: 1750,
  inertiaYaw: 2000,
  inertiaRoll: 680,
  gravity: 12,

  frontAxle: 1.24,
  rearAxle: 1.32,
  halfTrack: 0.77,
  wheelRadius: 0.33,
  wheelInertia: 1.3,

  mountHeight: 0.3,
  suspensionLength: 0.63,
  suspensionTravel: 0.27,
  spring: 29000,
  dampBump: 1900,
  dampRebound: 2900,
  antiRollFront: 5000,
  antiRollRear: 3500,

  gripFront: 1.04,
  gripRear: 1.06,
  rollStability: 0.15,
  pitchStability: 0.05,

  engineTorque: 430,
  engineBrake: 45,
  driveFront: 0.38,
  centreLock: 24,
  brakeTorque: 5200,
  brakeFront: 0.6,
  handbrakeTorque: 3200,
  airDrag: 0.68,
  downforce: 0.35,

  bodyHalf: 0.87,
  bodyNose: 1.95,
  bodyTail: 1.95,
  bodyRoof: 0.88,

  steerLow: 0.7,
  steerHigh: 0.18,
  steerFadeSpeed: 15,
  steerRate: 9,
  steerBite: 1.25,
  turnIn: 3.2,
  turnLift: 1.2,
  turnBrake: 1.8,
  turnAngle: 0.3,

  driftHold: 1,
  driftAngle: 0.8,
  driftRest: 0.62,
  driftRate: 1.1,
  driftFrom: 0.32,
  driftCarry: 0.5,
  driftPull: 0.6,

  assistCounterSteer: 0.35,
  assistYawDamp: 3.3,
  assistSpin: 18,
  assistTraction: 0.65,
  tractionFrom: 1.4,
  assistAbs: 0.7,
  assistAir: 3.5,
};
