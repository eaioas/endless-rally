// Everything that must be green before a change is finished: types, tests and the build, side by side.
import { spawn } from 'node:child_process';

const jobs = {
  типы: ['npx', ['tsc', '--noEmit']],
  тесты: ['npx', ['vitest', 'run', '--reporter=dot']],
  сборка: ['npx', ['vite', 'build', '--logLevel', 'error']],
  отпечаток: ['node', ['tools/run.mjs', 'fingerprint']],
};

const run = ([name, [cmd, args]]) =>
  new Promise((done) => {
    const start = Date.now();
    let out = '';
    const p = spawn(cmd, args, { env: { ...process.env, FORCE_COLOR: '0' } });
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => done({ name, code, out, seconds: ((Date.now() - start) / 1000).toFixed(1) }));
  });

const results = await Promise.all(Object.entries(jobs).map(run));
for (const r of results) {
  console.log(`${r.code === 0 ? 'ok   ' : 'СБОЙ '} ${r.name}, ${r.seconds} с`);
  if (r.code !== 0) console.log(r.out.split('\n').filter((l) => l.trim()).slice(-45).join('\n'));
}
process.exitCode = results.some((r) => r.code !== 0) ? 1 : 0;
