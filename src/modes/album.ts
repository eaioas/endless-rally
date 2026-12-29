import { FINDS, type FindKind } from '../world/deeds';
import { AXIS, PRIDES } from '../world/settlement';

export type AlbumGroup = 'finds' | 'places' | 'wonders';
export interface AlbumEntry {
  id: string;
  group: AlbumGroup;
  name: string;
  /** What it is, or where to look for it. */
  hint: string;
}

const FIND_NAMES: Record<FindKind, [name: string, about: string]> = {
  oldBus: ['Последний автобус', 'дальше не поедет'],
  stones: ['Каменный круг', 'старше самой дороги'],
  beacon: ['Маяк без моря', 'светит тем, кто в поле'],
  biplane: ['Жёлтый самолёт', 'присел на минутку'],
  treeHouse: ['Дом на дереве', 'и качели при нём'],
  piano: ['Рояль в поле', 'играет только ветер'],
  giant: ['Спящий великан', 'проезжайте тихо'],
  door: ['Дверь в никуда', 'коврик у порога есть'],
  oldTrain: ['Забытый паровоз', 'рельсы кончились раньше'],
  chair: ['Стул великана', 'хозяин спит неподалёку'],
};
const WONDERS: [string, string, string][] = [
  ['herd', 'Стадо на дороге', 'коровы, овцы, караван верблюдов, слоны или зебры'],
  ['train', 'Поезд', 'там, где рельсы идут рядом с дорогой'],
  ['balloons', 'Воздушные шары', 'ясным утром'],
  ['rainbow', 'Радуга', 'сразу после дождя'],
  ['meteors', 'Звездопад', 'ясной ночью'],
  ['aurora', 'Северное сияние', 'зимней ночью'],
  ['fireworks', 'Салют', 'вечером в деревне, где праздник'],
  ['dust', 'Пыльная буря', 'в степи и у красных скал'],
  ['schooner', 'Парусник во льдах', 'на замёрзшем море, где снег и торосы'],
  ['icebreaker', 'Вмёрзший ледокол', 'на замёрзшем море, где лёд синий'],
  ['bear', 'Белый медведь', 'на замёрзшем море, вдали от людей'],
  ['ferris', 'Колесо обозрения', 'в заброшенном городе, где всё заросло'],
  ['cooler', 'Градирня', 'среди цехов мёртвого завода'],
  ['lastLight', 'Последнее окно', 'ночью в пустом городе кто-то не спит'],
  ['ropeBridge', 'Верёвочный мост', 'доски, канаты и флажки над ущельем'],
  ['steelBridge', 'Красный мост', 'стальные пилоны над рекой'],
  ['veil', 'Водяная завеса', 'перед тоннелем в каньоне, и ехать надо сквозь неё'],
  ['ledge', 'Дорога за водопадом', 'под скалой, которая нависла над дорогой'],
  ['lions', 'Львиная скала', 'в саванне, на груде круглых камней'],
  ['giraffes', 'Жирафы', 'в саванне, выше деревьев'],
  ['baobab', 'Дерево вверх ногами', 'там, где земля красная'],
];

export const GROUPS: Record<AlbumGroup, { title: string; hint: string }> = {
  finds: { title: 'Тайники', hint: 'Ищите у дороги розовый знак с вопросом и сверните по тропинке.' },
  places: { title: 'Посёлки', hint: 'У каждого есть своя гордость.' },
  wonders: { title: 'Встречи и небо', hint: 'Бывают не каждый день.' },
};

/** Everything that can be collected, in the order of the pages. */
export const ALBUM: AlbumEntry[] = [
  ...FINDS.map((id): AlbumEntry => ({ id, group: 'finds', name: FIND_NAMES[id][0], hint: FIND_NAMES[id][1] })),
  ...[...PRIDES, AXIS].map((p): AlbumEntry => ({ id: p.kind, group: 'places', name: p.name, hint: p.about })),
  ...WONDERS.map(([id, name, hint]): AlbumEntry => ({ id, group: 'wonders', name, hint })),
];
export const albumEntry = (id: string) => ALBUM.find((e) => e.id === id)!;
