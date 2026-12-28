import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const files = [
  './',
  './index.html',
  './avatar.jpg',
  './favicon.svg',
  ...readdirSync('dist/assets').map((x) => './assets/' + x),
];
const template = readFileSync('scripts/shell.template.js', 'utf8');
const version = createHash('sha256').update(template);
for (const f of files.slice(1)) version.update(readFileSync('dist/' + f));
writeFileSync(
  'dist/sw.js',
  template
    .replace('__VERSION__', version.digest('hex').slice(0, 16))
    .replace('__FILES__', JSON.stringify(files)),
);
