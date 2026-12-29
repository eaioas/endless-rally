import { Matrix4, PerspectiveCamera, Vector3 } from 'three';
import type { Stage } from '../render/stage';
import type { Sight } from './scout';

const WIDE = 288;
const HIGH = 180;
const UP = new Vector3(0, 1, 0);

/** Takes the pictures for the album: one extra look at the world, from a place of its own. */
export class Photographer {
  readonly camera = new PerspectiveCamera(46, 1.6, 0.1, 1400);
  private readonly matrix = new Matrix4();
  private readonly look = new Vector3();

  /**
   * car = where the car is; way = where the usual camera points. The caller draws the usual picture afterwards.
   * The look at the world is taken at once, the photograph is developed later: waiting for it stopped the game for 58 ms.
   */
  take(stage: Stage, sight: Sight, car: Vector3, way: Vector3, ground: (x: number, z: number) => number, blocked: (x: number, z: number) => boolean): Promise<string> {
    const { camera, look } = this;
    const { target, distance } = sight;
    const flat = Math.hypot(way.x, way.z) || 1;
    let [dx, dz] = [way.x / flat, way.z / flat];
    if (sight.from) {
      camera.position.copy(sight.from);
      camera.position.y = Math.max(ground(camera.position.x, camera.position.z) + 1.7, camera.position.y);
      look.copy(target);
    } else if (distance > 0) {
      // From the side one came from, so that everything behind the thing is there too.
      const [tx, tz] = [target.x - car.x, target.z - car.z];
      const d = Math.hypot(tx, tz);
      if (d > 3 && (tx * dx + tz * dz) / d > 0.2) [dx, dz] = [(tx / d + dx) / 2, (tz / d + dz) / 2];
      const l = Math.hypot(dx, dz) || 1;
      // A step closer or back when something grows right in front of the lens.
      for (const step of [1, 0.85, 1.15, 0.72, 1.3, 1]) {
        camera.position.set(target.x - (dx / l) * distance * step, 0, target.z - (dz / l) * distance * step);
        if (!blocked(camera.position.x, camera.position.z)) break;
      }
      camera.position.y = Math.max(ground(camera.position.x, camera.position.z) + 1.7, target.y + distance * 0.08);
      look.copy(target);
    } else {
      camera.position.set(car.x - dx * 8, 0, car.z - dz * 8);
      camera.position.y = Math.max(ground(camera.position.x, camera.position.z) + 1.6, car.y + 1.9);
      look.copy(target);
    }
    const canvas = stage.renderer.domElement;
    camera.fov = sight.lens ?? (distance > 0 ? 46 : 58);
    camera.aspect = canvas.width / Math.max(1, canvas.height);
    camera.updateProjectionMatrix();
    camera.quaternion.setFromRotationMatrix(this.matrix.lookAt(camera.position, look, UP));
    stage.render(camera, look, car);
    // The middle of the picture, in the shape of a photograph.
    const w = Math.min(canvas.width, canvas.height * (WIDE / HIGH));
    const h = w / (WIDE / HIGH);
    return develop(createImageBitmap(canvas, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h));
  }
}

/** A small JPEG as text, made while nobody waits. Empty when the browser refuses: the page of the album counts without it. */
async function develop(look: Promise<ImageBitmap>): Promise<string> {
  try {
    const sheet = Object.assign(document.createElement('canvas'), { width: WIDE, height: HIGH });
    const ctx = sheet.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    const picture = await look;
    ctx.drawImage(picture, 0, 0, WIDE, HIGH);
    picture.close();
    const blob = await new Promise<Blob | null>((done) => sheet.toBlob(done, 'image/jpeg', 0.72));
    if (!blob) return '';
    return await new Promise<string>((done) => {
      const reader = new FileReader();
      reader.onload = () => done(String(reader.result));
      reader.onerror = () => done('');
      reader.readAsDataURL(blob);
    });
  } catch {
    return '';
  }
}
