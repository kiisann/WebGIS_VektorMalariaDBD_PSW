import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

const tmp = mkdtempSync(tmpdir() + '/atlas-');
const url = 'http://127.0.0.1:18878/api/';
let server;

async function start() {
  server = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, PORT: '18878', DB_PATH: tmp + '/db' }
  });
  await once(server.stdout, 'data');
}

async function stop() {
  if (server && server.exitCode === null) {
    const done = once(server, 'exit');
    server.kill();
    await done;
  }
}

const request = (path, method, body, revision) =>
  fetch(url + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(revision ? { 'If-Match': String(revision) } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });

try {
  await start();
  const archive = JSON.parse(readFileSync('data/qgis.json', 'utf8'));
  const periods = await (await request('periods')).json();
  assert.equal(periods.length, 5);

  for (const p of periods) {
    assert.equal(p.model, 'QGIS');
    assert.equal(p.rows.length, 11);
    for (const r of p.rows) {
      const q = archive[r.id];
      assert.equal(r.score, q.score[p.year]);
      assert.equal(r.rain, q.rain[p.year]);
      assert.equal(r.exposureHa, q.exposureHa);
      if (p.year === 2025) assert.equal(r.priority, q.priority);
      assert(Math.abs(r.components.reduce((t, c) => t + c.contribution, 0) - r.score) < 0.02);
    }
  }

  const get = async year => (await request('periods/' + year)).json();
  const edited = structuredClone(periods[0]);
  edited.rows[0].rain = 1800;
  assert.equal((await request('periods/2021', 'PUT', edited, edited.revision)).status, 200);

  const changed = await get(2021);
  assert.equal(changed.model, 'Skenario hujan');
  assert.notEqual(changed.rows[0].score, periods[0].rows[0].score);
  assert.equal((await request('periods/2021', 'PUT', periods[0], changed.revision)).status, 200);
  assert.equal((await get(2021)).model, 'QGIS');

  const demo = { ...periods[4], year: 2026, simulation: true };
  assert.equal((await request('periods', 'POST', demo)).status, 201);
  const newPeriod = await get(2026);
  assert.equal(newPeriod.model, 'Min–Max');
  for (const row of newPeriod.rows) {
    assert.equal(row.score, archive[row.id].score[2025]);
  }

  demo.rows[0].rain = 1800;
  assert.equal((await request('periods/2026', 'PUT', demo, 1)).status, 200);
  assert.equal((await request('periods/2026', 'PUT', demo, 1)).status, 409);

  await stop();
  await start();

  assert.equal((await get(2026)).rows[0].rain, 1800);
  assert.notEqual((await get(2026)).rows[0].score, newPeriod.rows[0].score);
  assert.equal((await request('periods/2026', 'DELETE', null, 2)).status, 200);
  assert.equal((await request('periods/2026')).status, 404);
  assert.equal((await request('session')).status, 404);
  console.log('PASS: 55 QGIS scores, 2025 classes, Min-Max, rain scenario, direct CRUD, conflict and persistence');
} finally {
  await stop();
  rmSync(tmp, { recursive: true, force: true });
}
