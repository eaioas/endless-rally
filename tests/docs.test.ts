import { expect, it } from 'vitest';
import guide from '../CLAUDE.md?raw';

const sources = Object.keys(import.meta.glob(['../src/**/*.ts', '../tools/*.{ts,mjs}'])).filter((p) => !p.endsWith('.d.ts') && !p.endsWith('/main.ts'));

it('карта в CLAUDE.md называет каждый файл', () => {
  expect(sources.length).toBeGreaterThan(50);
  const missing = sources.filter((p) => !guide.includes(`\`${p.split('/').pop()}\``));
  expect(missing).toEqual([]);
});

it('в CLAUDE.md нет файлов, которых больше нет', () => {
  const names = new Set([...sources.map((p) => p.split('/').pop()!), 'main.ts']);
  const known = (path: string) => names.has(path.split('/').pop()!) || path.startsWith('tests/');
  const mentioned = [...guide.matchAll(/`([\w./-]+\.(?:ts|mjs))`/g)].map((m) => m[1]);
  expect(mentioned.filter((path) => path !== 'helpers.ts' && !known(path))).toEqual([]);
});
