// Runs a TypeScript tool with the project's own Vite, so tools can import the game's modules as they are.
// A tool exports main(args). If it also exports parts(args), a list of argument lists, the parts run
// side by side in their own processes and are printed in order.
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const self = fileURLToPath(import.meta.url);
const [file, ...rest] = process.argv.slice(2);
const alone = rest[0] === '--part';
const args = alone ? rest.slice(1) : rest;
const { module } = await runnerImport(fileURLToPath(new URL(`./${file}.ts`, import.meta.url)), { logLevel: 'error' });

const part = (list) =>
  new Promise((done) => {
    let out = '';
    const p = spawn(process.execPath, [self, file, '--part', ...list]);
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => done({ code, out }));
  });

const parts = alone ? [] : (module.parts?.(args) ?? []);
if (parts.length > 1) {
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < parts.length) {
      const i = next++;
      results[i] = await part(parts[i]);
    }
  };
  // Two cores stay free for the rest of the computer.
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 2) }, worker));
  for (const r of results) process.stdout.write(r.out);
  process.exitCode = results.some((r) => r.code !== 0) ? 1 : 0;
} else process.exitCode = (await module.main(args)) ?? 0;
