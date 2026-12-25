import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const www = join(root, 'www');

const files = [
  'index.html',
  'style.css',
  'app.js',
  'manifest.json',
  'service-worker.js'
];

const dirs = [
  'assets'
];

rmSync(www, { recursive: true, force: true });
mkdirSync(www, { recursive: true });

for (const file of files) {
  const src = join(root, file);
  if (!existsSync(src)) {
    throw new Error(`Missing required file: ${file}`);
  }
  cpSync(src, join(www, file));
}

for (const dir of dirs) {
  const src = join(root, dir);
  if (!existsSync(src)) {
    throw new Error(`Missing required directory: ${dir}`);
  }
  cpSync(src, join(www, dir), { recursive: true });
}

console.log('Web assets copied to www/');
