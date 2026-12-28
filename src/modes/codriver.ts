import type { PaceNote } from './paceNotes';

/** Everything the co-driver can say. Bends: side and tightness, 1 = hairpin; a plus = right after the one before. */
export const WORDS = {
  L1: 'Шпилька влево!',
  L2: 'Левый два!',
  L3: 'Левый три!',
  L4: 'Левый четыре!',
  L5: 'Левый пять!',
  R1: 'Шпилька вправо!',
  R2: 'Правый два!',
  R3: 'Правый три!',
  R4: 'Правый четыре!',
  R5: 'Правый пять!',
  'L1+': 'Сразу шпилька влево!',
  'L2+': 'Сразу левый два!',
  'L3+': 'Сразу левый три!',
  'L4+': 'Сразу левый четыре!',
  'L5+': 'Сразу левый пять!',
  'R1+': 'Сразу шпилька вправо!',
  'R2+': 'Сразу правый два!',
  'R3+': 'Сразу правый три!',
  'R4+': 'Сразу правый четыре!',
  'R5+': 'Сразу правый пять!',
  jump: 'Трамплин!',
  ford: 'Брод!',
  drift: 'Участок заноса!',
  radar: 'Радар! Полный газ!',
  leap: 'Дальний прыжок!',
  train: 'Поезд рядом! Обгоняй!',
  herd: 'Осторожно! Стадо!',
  treeL: 'Дерево слева! Объезжай!',
  treeR: 'Дерево справа! Объезжай!',
  wash: 'Дорога размыта!',
} as const;
export type Clip = keyof typeof WORDS;

/** Gentle bends and ordinary hills are seen without help: too many words and nobody listens. */
export function worthCalling(n: PaceNote): boolean {
  if (n.kind === 'corner') return n.grade <= 5;
  return n.kind !== 'climb' && n.kind !== 'descent';
}

/** What the co-driver says about one place; `next` = it follows right after another one. */
export function phrase(n: PaceNote, next = false): Clip | null {
  switch (n.kind) {
    case 'corner':
      return `${n.dir > 0 ? 'L' : 'R'}${Math.max(1, Math.min(5, n.grade)) as 1 | 2 | 3 | 4 | 5}${next ? '+' : ''}`;
    case 'jump':
    case 'ford':
      return n.kind;
    case 'deed':
      switch (n.deed) {
        case 'jump':
          return 'leap';
        case 'tree':
          return n.dir > 0 ? 'treeL' : 'treeR';
        case 'drift':
        case 'radar':
        case 'train':
        case 'herd':
        case 'wash':
          return n.deed;
      }
  }
  return null;
}

/** Metres ahead at which a place is announced: about four seconds of driving. */
export const callAhead = (speed: number) => Math.min(210, Math.max(55, speed * 4 + 22));
/** The sign over the road comes at the same time and stays until the place begins. */
export const signAhead = (speed: number) => Math.min(230, Math.max(60, speed * 4.4 + 20));

/** Decides when to speak. Every place is called once, and two that follow closely are called together. */
export class CoDriver {
  private readonly called = new WeakSet<PaceNote>();

  /** notes = what lies ahead, nearest first. Returns what to say, or null when it is time to be silent. */
  update(notes: readonly PaceNote[], s: number, speed: number): Clip[] | null {
    if (speed < 3) return null;
    const list = notes.filter(worthCalling);
    for (let i = 0; i < list.length; i++) {
      const n = list[i];
      if (this.called.has(n)) continue;
      // Too late: it is seen already, and words about it would only confuse.
      if (n.s < s + speed * 0.7) {
        this.called.add(n);
        continue;
      }
      if (n.s - s > callAhead(speed)) return null;
      this.called.add(n);
      const next = list[i + 1];
      if (!next || this.called.has(next) || next.s - n.end > Math.max(22, speed * 1.2)) return [phrase(n)!];
      this.called.add(next);
      return [phrase(n)!, phrase(next, n.kind === 'corner')!];
    }
    return null;
  }

  /** The one place to show over the road right now, and the one after it. */
  sign(notes: readonly PaceNote[], s: number, speed: number): { now: PaceNote; then: PaceNote | null } | null {
    const reach = signAhead(speed);
    let now: PaceNote | null = null;
    for (const n of notes) {
      if (n.s < s - 3 || !worthCalling(n)) continue;
      if (now) return { now, then: n.s - now.end < 60 ? n : null };
      if (n.s - s > reach) return null;
      now = n;
    }
    return now && { now, then: null };
  }
}
