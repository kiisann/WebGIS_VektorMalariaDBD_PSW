// Uji handler Vercel (api/index.mjs) tanpa jaringan, memakai SQLite sementara.
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

for (const k of Object.keys(process.env)) {
  if (k === 'TURSO_DATABASE_URL' || /^libsql:\/\//.test(process.env[k])) delete process.env[k];
}
rmSync(join(tmpdir(), 'atlas-vektor.db'), { force: true });

const api = await import('./api/index.mjs');
const base = 'https://atlas.example.vercel.app';

// Mensimulasikan rewrite vercel.json: /api/<path> -> /api?__path=<path>
const call = (path, method = 'GET', body, revision) =>
  api[method](
    new Request(base + '/api?__path=' + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(revision ? { 'If-Match': String(revision) } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    })
  );

const layer = await call('layers/districts');
assert.equal(layer.status, 200);
assert.equal((await layer.json()).features.length, 11);

const periods = await (await call('periods')).json();
assert.equal(periods.length, 5);
assert(periods.every(p => p.model === 'QGIS'));

const demo = { ...periods[4], year: 2026, simulation: true };
assert.equal((await call('periods', 'POST', demo)).status, 201);
assert.equal((await call('periods', 'POST', demo)).status, 409);

demo.rows[0].rain = 1800;
assert.equal((await call('periods/2026', 'PUT', demo, 1)).status, 200);
assert.equal((await call('periods/2026', 'PUT', demo, 1)).status, 409);
assert.equal((await (await call('periods/2026')).json()).rows[0].rain, 1800);

assert.equal((await call('periods/2026', 'DELETE', null, 2)).status, 200);
assert.equal((await call('periods/2026')).status, 404);
assert.equal((await call('session')).status, 404);

console.log('PASS: Vercel handler (layers, periods, CRUD, conflict) OK');
