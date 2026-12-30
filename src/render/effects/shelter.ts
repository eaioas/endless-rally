import { Vector2, Vector3 } from 'three';
import type { World } from '../../world/world';

/** From how far a dry place can be seen, metres along the road: as far as the boxes of rain reach. */
const SEEN = 130;
/** A tunnel bends, a box does not: this much of it behind the mouth is enough. */
const DEEP = 70;

/** Shader part: 0 under a roof, 1 in the open. p counts from the camera, like the drops. */
export const DRY = /* glsl */ `
uniform vec3 dryAt; uniform vec2 dryWay; uniform vec2 dryHalf;
float open_(vec3 p) {
  vec3 d = p - dryAt;
  vec2 over = abs(vec2(d.x * dryWay.x + d.z * dryWay.y, d.x * dryWay.y - d.z * dryWay.x)) - dryHalf;
  return d.y > 0.0 ? 1.0 : smoothstep(-0.8, 0.0, max(over.x, over.y));
}`;

/**
 * The dry room under the nearest overhanging cliff or behind the nearest mouth of a tunnel: a box that stands along the road and is open downwards.
 * Rain and snow leave it out, so it is dry there before the car gets in, and one still sees the rain outside from under the cliff.
 */
export class Shelter {
  /** dryAt = middle of its ceiling, dryWay = sine and cosine of its direction, dryHalf = half its length and width; negative = there is none. */
  readonly uniforms = { dryAt: { value: new Vector3() }, dryWay: { value: new Vector2(0, 1) }, dryHalf: { value: new Vector2(-1, -1) } };
  private readonly at = new Vector3();
  private asked = NaN;

  constructor(private readonly world: World) {}

  update(s: number, camera: Vector3) {
    // The same place for a few metres of road: nothing is looked up in most frames.
    if (!(Math.abs(s - this.asked) < 4)) this.find((this.asked = s));
    this.uniforms.dryAt.value.subVectors(this.at, camera);
  }

  private find(s: number) {
    const { road, crossings, canyon } = this.world.terrain;
    let best = Infinity;
    this.uniforms.dryHalf.value.set(-1, -1);
    for (const l of crossings?.ledgesBetween(s - SEEN, s + SEEN) ?? []) {
      const away = Math.max(l.from - s, s - l.to, 0);
      if (away >= best) continue;
      best = away;
      const hw = road.at(road.halfWidth, (l.from + l.to) / 2);
      // From the wall of rock to the falling water.
      this.set(l.from - 4, l.to + 4, l.side * 1.3, hw + 4.8, 8.6);
    }
    for (const t of canyon.near(s - SEEN, s + SEEN)) {
      const away = Math.max(t.from - s, s - t.to, 0);
      if (away >= best) continue;
      best = away;
      const first = s < (t.from + t.to) / 2;
      this.set(first ? t.from : Math.max(t.from, t.to - DEEP), first ? Math.min(t.to, t.from + DEEP) : t.to, 0, 12, 9);
    }
  }

  /** A box over the road from a to b, its middle moved by u to the left. */
  private set(a: number, b: number, u: number, half: number, high: number) {
    const { road } = this.world.terrain;
    const [ax, az, bx, bz] = [road.at(road.x, a), road.at(road.z, a), road.at(road.x, b), road.at(road.z, b)];
    const long = Math.hypot(bx - ax, bz - az) || 1;
    const { dryWay, dryHalf } = this.uniforms;
    dryWay.value.set((bx - ax) / long, (bz - az) / long);
    dryHalf.value.set(long / 2, half);
    this.at.set((ax + bx) / 2 + dryWay.value.y * u, Math.max(road.at(road.y, a), road.at(road.y, b)) + high, (az + bz) / 2 - dryWay.value.x * u);
  }
}
