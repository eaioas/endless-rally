import { hashString } from '../core/rng';
import { freshLayout, loadAlbum, loadPhoto, loadRecord, type Settings, type Stats, type TimeOption } from '../core/save';
import { MAX_SIZE, MIN_SIZE, type ControlId, type TouchControls, type TouchScheme } from '../core/touch';
import { ALBUM, GROUPS, type AlbumGroup } from '../modes/album';
import { MEDAL_LABELS, STAGES, STAGE_START, formatTime, medalTimes, routeMap, type Medal, type StageDef } from '../modes/stage';
import { CAR_GROUPS, carById } from '../physics/cars';
import { looksOf } from '../render/carBodies';
import { SEASON_LABELS, type Season } from '../world/climate';
import { Terrain } from '../world/terrain';

export interface MenuActions {
  startFree(): void;
  startStage(def: StageDef): void;
  resume(): void;
  restart(): void;
  quit(): void;
  /** Called after any setting changes. */
  changed(): void;
  click(): void;
  /** Another screen is open: it may be wider or narrower. */
  opened(): void;
  /** Shows the on-screen buttons for moving them about, or puts them away. */
  arrange(on: boolean): void;
  /** Asks the phone for its tilt; false when it is refused or missing. */
  tilt(): Promise<boolean>;
  /** Lets the co-driver say something. */
  tryVoice(): void;
  /** Lets the chosen rain fall beside the menu for a few seconds. */
  tryRain(): void;
}

export interface Result {
  def: StageDef;
  time: number;
  penalty: number;
  medal: Medal | null;
  par: number;
  best: number | null;
}

type Screen = 'home' | 'garage' | 'free' | 'stages' | 'settings' | 'controls' | 'arrange' | 'album' | 'pause' | 'result';

const SEASON_OPTIONS: [Settings['season'], string][] = [
  ['cycle', 'Меняются в пути'],
  ...(['summer', 'autumn', 'winter', 'spring'] as Season[]).map((s): [Season, string] => [s, SEASON_LABELS[s]]),
];
const TIME_OPTIONS: [TimeOption, string][] = [
  ['cycle', 'Идёт'],
  ['day', 'День'],
  ['sunset', 'Закат'],
  ['night', 'Ночь'],
];
const PIXEL_OPTIONS: [number, string][] = [
  [0, 'Выключены'],
  [540, 'Очень мелкие'],
  [480, 'Мелкие'],
  [360, 'Средние'],
  [240, 'Крупные'],
];

const QUALITY_OPTIONS: [Settings['quality'], string][] = [
  ['auto', 'Сама подберёт'],
  ['high', 'Высокая'],
  ['medium', 'Средняя'],
  ['low', 'Низкая'],
];

const SCHEME_OPTIONS: [TouchScheme, string][] = [
  ['wheel', 'Плавный руль'],
  ['buttons', 'Кнопки'],
  ['tilt', 'Наклон'],
  ['auto', 'Автогаз'],
];
const SCHEME_ABOUT: Record<TouchScheme, string> = {
  wheel: 'Ведите большим пальцем влево и вправо: чем дальше, тем круче поворот.',
  buttons: 'Стрелки слева, газ и тормоз справа.',
  tilt: 'Наклоняйте телефон, как руль. Газ и тормоз кнопками.',
  auto: 'Машина едет сама. Касайтесь левой или правой стороны экрана, тормозите кнопкой.',
};
const ASSIST_OPTIONS: [Settings['assists'], string][] = [
  ['easy', 'Легко'],
  ['normal', 'Обычно'],
  ['off', 'Без помощи'],
];
const ASSIST_ABOUT: Record<Settings['assists'], string> = {
  easy: 'Меньше снос, машину почти не развернуть.',
  normal: 'Зад доворачивает в поворот, но машину легко поймать.',
  off: 'Всё сами: без ABS, контроля тяги и защиты от разворота.',
};
const DRIFT_OPTIONS: [Settings['drift'], string][] = [
  ['calm', 'Спокойный'],
  ['obedient', 'Послушный'],
  ['wide', 'Размашистый'],
];
const DRIFT_ABOUT: Record<Settings['drift'], string> = {
  calm: 'Небольшой угол, машину легче всего поймать.',
  obedient: 'Ручник срывает, руль задаёт угол, газ держит занос. Отпустили газ: машина выпрямится.',
  wide: 'Большие углы. В занос уходит и без ручника: просто газ и руль.',
};
const VOICE_OPTIONS: [Settings['voice'], string][] = [
  ['commander', 'Командир'],
  ['bass', 'Бас'],
  ['hoarse', 'Хриплый'],
];
const NOTE_OPTIONS: [Settings['notes'], string][] = [
  ['road', 'Над дорогой'],
  ['top', 'Лентой вверху'],
  ['off', 'Выключены'],
];
const RAIN_OPTIONS: [Settings['rain'], string][] = [
  ['toward', 'Навстречу'],
  ['heavy', 'Ливень'],
  ['fine', 'Мелкий'],
  ['splashes', 'Только брызги'],
];
const RAIN_ABOUT: Record<Settings['rain'], string> = {
  toward: 'На ходу капли летят навстречу и уходят к краям, дорога впереди остаётся чистой.',
  heavy: 'Густые длинные струи.',
  fine: 'Тонкие частые капли.',
  splashes: 'Струй нет: дождь виден по брызгам и кругам на лужах.',
};
const RELIEF_OPTIONS: [Settings['relief'], string][] = [
  ['smooth', 'Накатанная'],
  ['country', 'Живой просёлок'],
  ['rough', 'Суровая'],
];
const RELIEF_ABOUT: Record<Settings['relief'], string> = {
  smooth: 'Мягкие наклоны и волны, без ям.',
  country: 'Наклон в поворотах, колеи, камни и местами ямы.',
  rough: 'Глубокие ямы и крупные камни, ехать труднее.',
};
const CONTROL_NAMES: Record<ControlId, string> = { steer: 'Руль', left: 'Стрелка влево', right: 'Стрелка вправо', gas: 'Газ', brake: 'Тормоз', hand: 'Ручник' };

const escape = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const km = (m: number) => `${(m / 1000).toFixed(1).replace('.', ',')} км`;
const css = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`;

export class Menu {
  private readonly root = document.getElementById('menu')!;
  private screen: Screen | null = null;
  private back: Screen = 'home';
  private result: Result | null = null;
  private paused: 'free' | 'stage' = 'free';
  private readonly maps = new Map<string, string>();
  private custom: StageDef | null = null;
  /** Message under the control schemes, for example when tilt was refused. */
  private note = '';

  constructor(
    private readonly settings: Settings,
    private readonly stats: Stats,
    private readonly touch: TouchControls,
    /** A phone or tablet: different hints and more touch settings. */
    private readonly fingers: boolean,
    private readonly on: MenuActions,
  ) {
    touch.onArrange = () => {
      if (this.screen === 'arrange') this.refresh('', '');
    };
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-do]');
      if (b) this.act(b.dataset.do!, b.dataset.value ?? '');
    });
    this.root.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.name === 'volume') this.settings.volume = Number(t.value) / 100;
      else if (t.name === 'road') this.settings.road = t.value.trim().slice(0, 24);
      else if (t.name === 'codriver') {
        this.settings.codriver = t.checked;
        this.refresh('', '');
      }
      else if (t.name === 'events') this.settings.events = t.checked;
      else if (t.name === 'fps') this.settings.fps = t.checked;
      else if (t.name === 'load') this.settings.load = t.checked;
      else if (t.name === 'sensitivity') this.settings.sensitivity = Number(t.value) / 100;
      else if (t.name === 'opacity') this.settings.opacity = Number(t.value) / 100;
      else if (t.name === 'vibrate') this.settings.vibrate = t.checked;
      else if (t.name === 'size' && this.touch.picked) this.touch.resize(this.touch.picked, Number(t.value) / 100);
      if (t.name !== 'size') this.on.changed();
    });
    this.root.addEventListener('keydown', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('.car');
      const next = card && this.beside(card, e.key);
      if (!next) return;
      e.preventDefault();
      this.act('car', next.dataset.value!);
    });
    this.root.addEventListener('submit', (e) => {
      e.preventDefault();
      this.on.startFree();
    });
  }

  /** Pixels of the window covered by the open screen: from the left, or from below where it lies under the car. */
  get cover(): { left: number; below: number } {
    const { offsetWidth, offsetHeight, offsetTop } = this.root;
    return offsetTop > 0 && this.inGarage ? { left: 0, below: offsetHeight } : { left: offsetWidth, below: 0 };
  }

  get inGarage(): boolean {
    return this.screen === 'garage';
  }

  hide() {
    this.screen = null;
    this.root.className = '';
    this.root.innerHTML = '';
    (document.activeElement as HTMLElement | null)?.blur();
  }

  home() {
    this.show('home');
  }

  pause(kind: 'free' | 'stage') {
    this.paused = kind;
    this.show('pause');
  }

  finish(result: Result) {
    this.result = result;
    this.show('result');
  }

  /** Esc: one step back, or back to driving from the pause screen. */
  escape() {
    if (this.screen === 'pause') this.on.resume();
    else if (this.screen === 'arrange') {
      this.on.arrange(false);
      this.on.changed();
      this.show('controls');
    } else if (this.screen === 'controls') this.show('settings');
    else if (this.screen === 'settings') this.show(this.back);
    else if (this.screen === 'free' || this.screen === 'stages' || this.screen === 'garage' || this.screen === 'album') this.show('home');
  }

  private show(screen: Screen) {
    this.screen = screen;
    this.root.className = `on ${screen}`;
    this.root.innerHTML = this.html(screen);
    this.root.scrollTop = 0;
    this.on.opened();
    this.root.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true });
    this.reveal(true);
  }

  /** The card one comes to with an arrow key. */
  private beside(card: HTMLElement, key: string): HTMLElement | null {
    const cards = [...this.root.querySelectorAll<HTMLElement>('.car')];
    const at = cards.indexOf(card);
    if (key === 'ArrowLeft' || key === 'ArrowRight') return cards[at + (key === 'ArrowLeft' ? -1 : 1)] ?? null;
    if (key !== 'ArrowUp' && key !== 'ArrowDown') return null;
    const way = key === 'ArrowUp' ? -1 : 1;
    const from = card.getBoundingClientRect();
    // The nearest row that way, and in it the nearest card.
    const far = (c: HTMLElement) => {
      const to = c.getBoundingClientRect();
      return (to.top - from.top) * way * 10 + Math.abs(to.left - from.left);
    };
    const there = cards.filter((c) => (c.getBoundingClientRect().top - from.top) * way > 4);
    return there.sort((a, b) => far(a) - far(b))[0] ?? null;
  }

  /** Scrolls the list of the garage to the chosen car: to the middle of it, or only as far as needed. */
  reveal(middle: boolean) {
    const list = this.root.querySelector<HTMLElement>('.list');
    const card = list?.querySelector<HTMLElement>('.car[aria-pressed="true"]');
    if (!list || !card) return;
    const [view, box] = [list.getBoundingClientRect(), card.getBoundingClientRect()];
    // Room for the heading above it and for a part of the next row below it.
    const above = box.top - view.top - 36;
    const below = box.bottom - view.bottom + 28;
    if (middle) list.scrollTop += (box.top + box.bottom - view.top - view.bottom) / 2;
    else if (above < 0) list.scrollTop += above;
    else if (below > 0) list.scrollTop += below;
  }

  private act(what: string, value: string) {
    const { settings } = this;
    this.on.click();
    switch (what) {
      case 'go':
        if (value === 'settings') this.back = this.screen!;
        this.show(value as Screen);
        return;
      case 'back':
        this.escape();
        return;
      case 'free':
        this.on.startFree();
        return;
      case 'stage':
        this.on.startStage(value === 'custom' ? this.custom! : STAGES.find((s) => s.id === value)!);
        return;
      case 'arrange':
        this.show('arrange');
        this.on.arrange(true);
        this.refresh('', '');
        return;
      case 'layout':
        Object.assign(settings.layout, freshLayout());
        this.touch.apply();
        this.on.changed();
        this.refresh(what, value);
        return;
      case 'scheme':
        if (value === 'tilt') {
          void this.on.tilt().then((ok) => {
            this.note = ok ? '' : 'Телефон не дал доступ к наклону. Разрешите движение и ориентацию для этой страницы и выберите «Наклон» ещё раз.';
            if (!ok) settings.scheme = 'wheel';
            this.on.changed();
            if (this.screen === 'controls') this.refresh('scheme', settings.scheme);
          });
        } else this.note = '';
        settings.scheme = value as TouchScheme;
        break;
      case 'assists':
        settings.assists = value as Settings['assists'];
        break;
      case 'drift':
        settings.drift = value as Settings['drift'];
        break;
      case 'notes':
        settings.notes = value as Settings['notes'];
        break;
      case 'voice':
        settings.voice = value as Settings['voice'];
        this.on.changed();
        this.on.tryVoice();
        break;
      case 'tryVoice':
        this.on.tryVoice();
        return;
      case 'rain':
        settings.rain = value as Settings['rain'];
        this.on.changed();
        this.on.tryRain();
        break;
      case 'relief':
        settings.relief = value as Settings['relief'];
        break;
      case 'reroll':
        this.custom = this.randomStage();
        this.refresh('reroll', '');
        return;
      case 'resume':
        this.on.resume();
        return;
      case 'restart':
        this.on.restart();
        return;
      case 'quit':
        this.on.quit();
        return;
      case 'season':
        settings.season = value as Settings['season'];
        break;
      case 'time':
        settings.time = value as TimeOption;
        break;
      case 'pixels':
        settings.pixels = Number(value);
        break;
      case 'car':
        // Every car has its own paint schemes, so the choice starts anew.
        if (value !== settings.car) settings.livery = 0;
        settings.car = value;
        break;
      case 'quality':
        settings.quality = value as Settings['quality'];
        break;
      case 'livery':
        settings.livery = Number(value);
        break;
      case 'dice':
        settings.road = Math.random().toString(36).slice(2, 8);
        break;
    }
    this.on.changed();
    this.refresh(what, value);
  }

  /** Redraws the current screen and keeps the keyboard focus on the same control. */
  private refresh(what: string, value: string) {
    const list = () => this.root.querySelector('.list');
    const [y, inner] = [this.root.scrollTop, list()?.scrollTop ?? 0];
    this.root.innerHTML = this.html(this.screen!);
    this.root.scrollTop = y;
    if (list()) list()!.scrollTop = inner;
    this.root.querySelector<HTMLElement>(`button[data-do="${what}"][data-value="${value}"]`)?.focus({ preventScroll: true });
    if (what === 'car') this.reveal(false);
  }

  private randomStage(): StageDef {
    const seasons = Object.keys(SEASON_LABELS) as Season[];
    const seed = Math.random().toString(36).slice(2, 8);
    return {
      id: `x-${seed}`,
      name: 'Случайная',
      seed,
      season: seasons[Math.floor(Math.random() * 4)],
      weather: 'auto',
      hour: [10, 13, 17.2, 23][Math.floor(Math.random() * 4)],
      length: 3000 + Math.floor(Math.random() * 7) * 500,
    };
  }

  private html(screen: Screen): string {
    switch (screen) {
      case 'home':
        return this.homeHtml();
      case 'garage':
        return this.garageHtml();
      case 'free':
        return this.freeHtml();
      case 'stages':
        return this.stagesHtml();
      case 'settings':
        return this.settingsHtml();
      case 'controls':
        return this.controlsHtml();
      case 'arrange':
        return this.arrangeHtml();
      case 'album':
        return this.albumHtml();
      case 'pause':
        return this.pauseHtml();
      case 'result':
        return this.resultHtml();
    }
  }

  private choice<T extends string | number>(what: string, legend: string, options: [T, string][], current: T): string {
    const items = options
      .map(([v, label]) => `<button type="button" data-do="${what}" data-value="${v}" aria-pressed="${v === current}">${label}</button>`)
      .join('');
    return `<fieldset><legend>${legend}</legend><div class="choice">${items}</div></fieldset>`;
  }

  private homeHtml(): string {
    const s = this.stats;
    const record = s.distance > 100
      ? `<p class="stats">Всего проехали ${km(s.distance)}, самая долгая поездка ${km(s.longest)}, рекорд скорости ${Math.round(s.topSpeed)} км/ч, самый долгий прыжок ${s.jump.toFixed(1).replace('.', ',')} с.${this.deedsText()}</p>`
      : '';
    return `<h1>Бесконечное <br>ралли</h1>
      <button class="board yellow" data-do="go" data-value="free" data-first><b>Свободная езда</b><span>Дорога не кончается, времена года сменяются</span></button>
      <button class="board white" data-do="go" data-value="stages"><b>Из А в Б</b><span>Заезды на время с призраком и медалями</span></button>
      <button class="board white" data-do="go" data-value="garage"><b>Гараж</b><span>Сейчас: ${carById(this.settings.car).name}</span></button>
      <button class="board white" data-do="go" data-value="album"><b>Альбом</b><span>Найдено ${loadAlbum().length} из ${ALBUM.length}</span></button>
      <button class="plain" data-do="go" data-value="settings">Настройки</button>
      ${record}${this.installHint()}`;
  }

  /** The best at the things to do along the road, only those already tried. */
  private deedsText(): string {
    const { slide, radar, leap, parcels, trains } = this.stats;
    const list = [slide > 0 && `занос ${Math.round(slide)} очк.`, radar > 0 && `радар ${Math.round(radar)} км/ч`, leap > 0 && `дальний прыжок ${leap.toFixed(1).replace('.', ',')} м`, parcels > 0 && `посылок доставлено ${parcels}`, trains > 0 && `поездов обогнали ${trains}`].filter(Boolean);
    return list.length ? ` Лучшее в пути: ${list.join(', ')}.` : '';
  }

  /** iPhones only give a page the whole screen when it is opened from the home screen. */
  private installHint(): string {
    const apple = /iPhone|iPad/.test(navigator.userAgent);
    const installed = window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
    return apple && !installed ? '<p class="stats">Чтобы играть на весь экран: «Поделиться», затем «На экран Домой».</p>' : '';
  }

  private albumHtml(): string {
    const found = new Set(loadAlbum());
    const page = (group: AlbumGroup) => {
      const list = ALBUM.filter((e) => e.group === group);
      // Photos first, so that the page does not begin with empty frames.
      const cards = (part?: string) => list
        .filter((e) => e.part === part)
        .sort((a, b) => Number(found.has(b.id)) - Number(found.has(a.id)))
        .map((e) => {
          const photo = found.has(e.id) ? loadPhoto(e.id) : '';
          const picture = photo ? `<img src="${photo}" alt="" />` : `<i aria-hidden="true">${found.has(e.id) ? '✓' : '?'}</i>`;
          // A place keeps its name to itself until somebody has been there.
          const told = found.has(e.id) || group === 'wonders' || group === 'beasts';
          return `<li class="${found.has(e.id) ? 'found' : ''}">${picture}<b>${told ? e.name : 'Не найдено'}</b><span>${told ? e.hint : ''}</span></li>`;
        })
        .join('');
      const parts = [...new Set(list.map((e) => e.part))];
      return `<section><h3>${GROUPS[group].title} <em>${list.filter((e) => found.has(e.id)).length} из ${list.length}</em></h3><p class="hint">${GROUPS[group].hint}</p>${parts.map((p) => `${p ? `<h4>${p}</h4>` : ''}<ul class="photos">${cards(p)}</ul>`).join('')}</section>`;
    };
    return `<h2>Альбом</h2>
      <p>Фотографии появляются сами, когда в свободной езде вы находите что-то новое.</p>
      ${(Object.keys(GROUPS) as AlbumGroup[]).map(page).join('')}
      <button class="plain" data-do="back" data-first>Назад</button>`;
  }

  /** Only the list in the middle scrolls: what the car is like, its paints and the way back stay in sight. */
  private garageHtml(): string {
    const { settings } = this;
    const chosen = carById(settings.car);
    const card = (id: string) => {
      const c = carById(id);
      const on = c === chosen;
      return `<button type="button" class="car" data-do="car" data-value="${id}" aria-pressed="${on}" ${on ? 'data-first' : ''}><b>${c.name}</b><em>${c.power} л. с., ${c.config.mass} кг</em></button>`;
    };
    const groups = CAR_GROUPS.map((g, i) => `<section aria-labelledby="cars-${i}"><h4 id="cars-${i}">${g.title}</h4><div class="cars">${g.cars.map(card).join('')}</div></section>`).join('');
    const looks = looksOf(settings.car);
    const worn = looks[settings.livery] ? settings.livery : 0;
    const paints = looks.map(
      (l, i) =>
        `<button type="button" class="paint" data-do="livery" data-value="${i}" aria-pressed="${i === worn}" aria-label="${l.name}" title="${l.name}" style="--a:${css(l.paint)};--b:${css(l.stripe)};--c:${css(l.second)}"></button>`,
    ).join('');
    return `<header><h2>Гараж</h2><button class="plain" data-do="back">Назад</button></header>
      <div class="list">${groups}</div>
      <footer><p class="about">${chosen.layout}. ${chosen.about}</p>
      <div class="paints" role="group" aria-label="Раскраска">${paints}<span>${looks[worn].name}</span></div></footer>`;
  }

  private freeHtml(): string {
    const s = this.settings;
    return `<h2>Свободная езда</h2>
      <form>
        ${this.choice('season', 'Времена года', SEASON_OPTIONS, s.season)}
        ${this.choice('time', 'Время суток', TIME_OPTIONS, s.time)}
        <fieldset><legend>Название дороги</legend>
          <div class="row"><input name="road" value="${escape(s.road)}" maxlength="24" placeholder="Любое слово" autocomplete="off" spellcheck="false" aria-label="Название дороги" />
          <button type="button" data-do="dice" data-value="">Случайное</button></div>
          <p class="hint">Одно и то же название всегда даёт одну и ту же дорогу.</p>
        </fieldset>
        <button class="board yellow" type="submit" data-first><b>Поехали</b></button>
      </form>
      <button class="plain" data-do="back">Назад</button>`;
  }

  private routeFor(def: StageDef): string {
    let path = this.maps.get(def.seed);
    if (!path) {
      path = routeMap(new Terrain(hashString(def.seed)).road, STAGE_START, STAGE_START + def.length, 150, 48).path;
      this.maps.set(def.seed, path);
    }
    return `<svg viewBox="0 0 150 48" aria-hidden="true"><path d="${path}"/></svg>`;
  }

  private stagesHtml(): string {
    this.custom ??= this.randomStage();
    const card = (d: StageDef, id: string, first: boolean) => {
      const best = loadRecord(d.id);
      const about = `${SEASON_LABELS[d.season as Season]}, ${km(d.length)}${d.hour > 20 ? ', ночь' : ''}`;
      return `<button class="stage ${d.season}" data-do="stage" data-value="${id}" ${first ? 'data-first' : ''}>
        ${this.routeFor(d)}<b>${d.name}</b><span>${about}</span><em>${best ? `${formatTime(best.time)}, ${carById(best.car).name}` : 'не пройдена'}</em></button>`;
    };
    return `<h2>Из А в Б</h2>
      <div class="stages">${STAGES.map((d, i) => card(d, d.id, i === 0)).join('')}${card(this.custom, 'custom', false)}</div>
      <div class="row"><button class="plain" data-do="back">Назад</button><button class="plain" data-do="reroll" data-value="">Другая случайная трасса</button></div>`;
  }

  private settingsHtml(): string {
    const s = this.settings;
    return `<h2>Настройки</h2>
      ${this.choice('pixels', 'Пиксели', PIXEL_OPTIONS, s.pixels)}
      ${this.choice('quality', 'Детализация', QUALITY_OPTIONS, s.quality)}
      <label class="check"><input type="checkbox" name="fps" ${s.fps ? 'checked' : ''} /> Показывать FPS во время езды</label>
      <label class="check"><input type="checkbox" name="load" ${s.load ? 'checked' : ''} /> Подробно: график, процессор, видеокарта, память</label>
      <p class="hint">Проценты показывают, какую часть времени на кадр занимает игра. До 100% она успевает. Без спешки видеокарта сама работает медленнее, поэтому её проценты могут быть высокими и без рывков.</p>
      ${this.choice('drift', 'Занос', DRIFT_OPTIONS, s.drift)}
      <p class="hint">${DRIFT_ABOUT[s.drift]}</p>
      ${this.choice('rain', 'Дождь', RAIN_OPTIONS, s.rain)}
      <p class="hint">${RAIN_ABOUT[s.rain]}</p>
      ${this.choice('relief', 'Дорога', RELIEF_OPTIONS, s.relief)}
      <p class="hint">${RELIEF_ABOUT[s.relief]} Меняется с новой поездкой, в заездах на время всегда «Живой просёлок».</p>
      <fieldset><legend>Громкость</legend><input type="range" name="volume" min="0" max="100" value="${Math.round(s.volume * 100)}" aria-label="Громкость" /></fieldset>
      ${this.choice('notes', 'Знаки поворотов', NOTE_OPTIONS, s.notes)}
      ${this.voiceHtml()}
      <label class="check"><input type="checkbox" name="events" ${s.events ? 'checked' : ''} /> События в свободной езде: задания, встречи на дороге, посылки, тайники</label>
      <button class="board white" data-do="go" data-value="controls"><b>Управление</b><span>Руль, помощники, кнопки на телефоне</span></button>
      <button class="plain" data-do="back" data-first>Назад</button>
      <p class="stats">Голоса птиц, сверчки, ручей и гром: записи Службы национальных парков США. Голос штурмана: открытая модель Qwen3-TTS.</p>`;
  }

  private voiceHtml(): string {
    const { codriver, voice } = this.settings;
    return `<label class="check"><input type="checkbox" name="codriver" ${codriver ? 'checked' : ''} /> Штурман называет повороты голосом</label>
      ${codriver ? `${this.choice('voice', 'Голос штурмана', VOICE_OPTIONS, voice)}<button type="button" class="plain" data-do="tryVoice" data-value="">Послушать штурмана</button>` : ''}`;
  }

  private slider(name: string, legend: string, value: number, low: string, high: string, min = 0, max = 100): string {
    return `<fieldset><legend>${legend}</legend><input type="range" name="${name}" min="${min}" max="${max}" value="${Math.round(value * 100)}" aria-label="${legend}" />
      <p class="ends"><span>${low}</span><span>${high}</span></p></fieldset>`;
  }

  private controlsHtml(): string {
    const s = this.settings;
    return `<h2>Управление</h2>
      ${this.choice('assists', 'Помощь водителю', ASSIST_OPTIONS, s.assists)}
      <p class="hint">${ASSIST_ABOUT[s.assists]}</p>
      ${this.slider('sensitivity', 'Чувствительность руля', s.sensitivity, 'плавно', 'резко')}
      ${this.choice('scheme', 'На телефоне', SCHEME_OPTIONS, s.scheme)}
      <p class="hint">${this.note || SCHEME_ABOUT[s.scheme]}</p>
      ${this.slider('opacity', 'Заметность кнопок', s.opacity, 'еле видны', 'яркие', 10)}
      <label class="check"><input type="checkbox" name="vibrate" ${s.vibrate ? 'checked' : ''} /> Вибрация при ударах, если телефон умеет</label>
      <div class="row"><button class="plain" data-do="arrange">Расставить кнопки</button><button class="plain" data-do="back" data-first>Назад</button></div>
      ${this.fingers ? '' : this.keysHtml()}`;
  }

  private arrangeHtml(): string {
    const id = this.touch.picked;
    const size = id ? this.settings.layout[id].size : 1;
    return `<p>${id ? `<b>${CONTROL_NAMES[id]}</b>` : 'Коснитесь кнопки, чтобы изменить её'}</p>
      <label>Размер <input type="range" name="size" min="${MIN_SIZE * 100}" max="${MAX_SIZE * 100}" value="${Math.round(size * 100)}" ${id ? '' : 'disabled'} aria-label="Размер кнопки" /></label>
      <button class="plain" data-do="layout" data-value="">Как было</button>
      <button class="plain done" data-do="back" data-first>Готово</button>`;
  }

  private keysHtml(): string {
    const keys: [string, string][] = [
      ['WASD или стрелки', 'езда'],
      ['Пробел', 'ручник'],
      ['R', 'вернуться на дорогу'],
      ['C', 'камера'],
      ['P', 'автопилот'],
      ['T', 'настройка машины'],
      ['Esc', 'пауза'],
    ];
    return `<dl class="keys">${keys.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  }

  private pauseHtml(): string {
    return `<h2>Пауза</h2>
      <button class="board yellow" data-do="resume" data-first><b>Продолжить</b></button>
      <button class="board white" data-do="restart"><b>${this.paused === 'stage' ? 'Начать заезд заново' : 'Вернуться в начало дороги'}</b></button>
      <button class="plain" data-do="go" data-value="settings">Настройки</button>
      <button class="plain" data-do="quit">Выйти в меню</button>
      ${this.fingers ? '' : this.keysHtml()}`;
  }

  private resultHtml(): string {
    const r = this.result!;
    const t = medalTimes(r.par);
    const rows = (['gold', 'silver', 'bronze'] as Medal[])
      .map((m) => `<li class="${m} ${r.medal === m ? 'won' : ''}"><b>${MEDAL_LABELS[m]}</b><span>${formatTime(t[m])}</span></li>`)
      .join('');
    const diff = r.best === null ? null : r.time - r.best;
    const note =
      diff === null
        ? 'Первый результат на этой трассе записан.'
        : diff < 0
          ? `Новый рекорд: быстрее на ${Math.abs(diff).toFixed(2).replace('.', ',')} с.`
          : `Рекорд ${formatTime(r.best!)}, отставание ${diff.toFixed(2).replace('.', ',')} с.`;
    return `<h2>${escape(r.def.name)}</h2>
      <p class="time">${formatTime(r.time)}</p>
      <p>${note}${r.penalty ? ` Из них штраф ${r.penalty} с.` : ''}</p>
      <ul class="medals">${rows}</ul>
      <button class="board yellow" data-do="restart" data-first><b>Ещё раз</b></button>
      <button class="board white" data-do="go" data-value="stages"><b>Другая трасса</b></button>
      <button class="plain" data-do="quit">Выйти в меню</button>`;
  }
}
