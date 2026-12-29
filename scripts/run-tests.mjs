// Zero-dependency unit test runner using already-installed esbuild + Node's built-in node:test.
import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const TEST_DIR = path.resolve('tests/unit');
const OUT_DIR = path.resolve('.tmp-unit-tests');

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

const files = fs
  .readdirSync(TEST_DIR)
  .filter((f) => f.endsWith('.test.ts'))
  .sort();

if (files.length === 0) {
  console.error('No *.test.ts files found in', TEST_DIR);
  process.exit(1);
}

const outFiles = [];
for (const file of files) {
  const outfile = path.join(OUT_DIR, file.replace(/\.ts$/, '.mjs'));
  await esbuild.build({
    entryPoints: [path.join(TEST_DIR, file)],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile,
    sourcemap: false,
    logLevel: 'silent',
  });
  outFiles.push(outfile);
}

try {
  execFileSync(process.execPath, ['--test', ...outFiles], { stdio: 'inherit' });
} finally {
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
}
