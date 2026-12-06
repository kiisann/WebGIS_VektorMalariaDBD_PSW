import fs from 'node:fs';
import path from 'node:path';

const read = p => fs.readFileSync(p, 'utf8');
const layers = Object.fromEntries(
  ['districts', 'housing', 'habitat', 'rings'].map(k => [
    k,
    JSON.parse(read('data/' + k + '.json'))
  ])
);
const files = {};
for (const name of [
  'index.html',
  'style.css',
  'app.js',
  'features.js',
  'vendor/leaflet.min.js',
  'vendor/leaflet.css'
]) {
  files['/' + name] = read('public/' + name);
}
const code =
  read('src/api.mjs') +
  '\nconst serveAPI=createApi(' +
  read('data/periods.json') +
  ',' +
  JSON.stringify(layers) +
  ',' +
  read('data/pembaruan.json') +
  ',' +
  read('data/kasus-kelompok.json') +
  ',' +
  read('data/ctps.json') +
  ',' +
  read('data/qgis.json') +
  ');\nconst assets=' +
  JSON.stringify(files) +
  ';\n' +
  read('src/worker.txt');

fs.mkdirSync('dist/server', { recursive: true });
fs.mkdirSync('dist/.openai', { recursive: true });
fs.writeFileSync('dist/server/index.js', code);
fs.copyFileSync('.openai/hosting.json', 'dist/.openai/hosting.json');
