import { describe, expect, it } from 'vitest';
import { loadAlbum, loadPhoto, saveSight } from '../src/core/save';
import { ALBUM, GROUPS, albumEntry } from '../src/modes/album';
import { SHOTS, SWARMS } from '../src/game/scout';
import { SPECIES } from '../src/render/life/species';
import { propParts } from '../src/render/propShapes';
import { Climate } from '../src/world/climate';
import { FINDS } from '../src/world/deeds';
import { AXIS, festive, PRIDES } from '../src/world/settlement';
import { STRETCH, roadsideProps } from '../src/world/props';
import { World } from '../src/world/world';

describe('альбом', () => {
  it('страниц столько, сколько есть чего найти, и ни одна не повторяется', () => {
    expect(new Set(ALBUM.map((e) => e.id)).size).toBe(ALBUM.length);
    expect(ALBUM.filter((e) => e.group === 'finds').map((e) => e.id)).toEqual([...FINDS]);
    expect(ALBUM.filter((e) => e.group === 'places').map((e) => e.id)).toEqual([...PRIDES.map((p) => p.kind), AXIS.kind]);
    for (const e of ALBUM) {
      expect(GROUPS[e.group].title).toBeTruthy();
      expect(e.name && e.hint).toBeTruthy();
    }
    expect(albumEntry('piano').name).toBe('Рояль в поле');
  });

  it('у зверей свой раздел по краям, и каждую страницу есть кому заполнить', () => {
    const pages = ALBUM.filter((e) => e.group === 'beasts');
    expect(new Set(pages.map((e) => e.part))).toEqual(new Set(['Перелески', 'Степь', 'Озёрный край', 'Тайга', 'Красные скалы', 'Пустыня', 'Джунгли', 'Саванна', 'Каньон', 'Замёрзшее море', 'Заброшенный город', 'Деревни']));
    const shots = Object.values(SHOTS).map(([page]) => page);
    expect(new Set([...shots, ...SWARMS, 'cityCat', 'cityDogs'])).toEqual(new Set(pages.map((e) => e.id)));
    for (const kind of Object.keys(SHOTS)) expect(Object.keys(SPECIES)).toContain(kind);
  });

  it('помнит найденное и фото, а чужие данные вместо фото не показывает', () => {
    expect(loadAlbum()).toEqual([]);
    saveSight('piano', 'data:image/jpeg;base64,AAAA');
    saveSight('door', 'javascript:alert(1)');
    saveSight('piano', 'data:image/jpeg;base64,BBBB');
    expect(loadAlbum()).toEqual(['door', 'piano']);
    expect(loadPhoto('piano')).toBe('data:image/jpeg;base64,BBBB');
    expect(loadPhoto('door')).toBe('');
    expect(loadPhoto('chair')).toBe('');
  });

  it('у каждого тайника есть форма, знак у дороги и тропинка', () => {
    const shapes = new Set(propParts().map((p) => p.kind));
    for (const kind of FINDS) expect(shapes.has(kind)).toBe(true);
    const { terrain } = new World(3, { season: 'summer', weather: 'clear', lively: true, deeds: true });
    terrain.deeds!.ensure(12_000);
    for (const f of terrain.deeds!.finds.slice(0, 5)) {
      const k = Math.floor(f.s / 2 / STRETCH);
      const near = [k - 1, k].flatMap((n) => roadsideProps(terrain, n));
      expect(near.some((p) => p.kind === f.kind)).toBe(true);
      expect(near.some((p) => p.kind === 'findSign')).toBe(true);
      // Over ice and pavement there are no stepping stones, and at the foot of a wall the way is short.
      if (!f.pad.bare) expect(near.filter((p) => p.kind === 'slab').length).toBeGreaterThan(f.kind === 'paintings' ? 0 : 4);
    }
  });
});

describe('небо и праздники', () => {
  it('радуга бывает только после дождя и не зимой, звездопад не каждую ночь', () => {
    let [bows, stars, dry] = [0, 0, 0];
    for (const seed of [1, 2, 3]) {
      const c = new Climate(seed, { season: 'cycle', weather: 'auto', lively: true });
      const w = { fall: 0, fog: 0, cloud: 0, wind: 0, storm: 0, dust: 0 };
      for (let s = 1000; s < 60_000; s += 100) {
        if (c.meteors(s) > 0.5) stars++;
        else dry++;
        if (c.rainbow(s) < 0.5) continue;
        bows++;
        expect(c.weather(s, w).fall).toBeLessThan(0.4);
        expect(Math.max(...[330, 640, 950].map((b) => c.weather(s - b, w).fall))).toBeGreaterThan(0.3);
        expect(c.winter(s)).toBeLessThan(0.31);
      }
    }
    expect(bows).toBeGreaterThan(3);
    expect(stars).toBeGreaterThan(100);
    expect(dry).toBeGreaterThan(100);
    expect(new Climate(1, { season: 'cycle', weather: 'auto' }).rainbow(5000)).toBe(0);
  });

  it('праздник бывает не в каждом посёлке, а в заездах на время не бывает', () => {
    const free = new World(4, { season: 'summer', weather: 'clear', lively: true, deeds: true }).terrain;
    const days = Array.from({ length: 200 }, (_, i) => festive(free, i)).filter(Boolean).length;
    expect(days).toBeGreaterThan(50);
    expect(days).toBeLessThan(110);
    expect(festive(new World(4).terrain, 3)).toBe(false);
  });
});
