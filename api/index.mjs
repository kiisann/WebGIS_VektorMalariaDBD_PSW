// Vercel Serverless Function: menangani semua permintaan /api/*.
// Database: Turso (libSQL) melalui TURSO_DATABASE_URL & TURSO_AUTH_TOKEN
// (atau <PREFIX>_URL & <PREFIX>_AUTH_TOKEN dari integrasi Vercel, mis. STORAGE_URL).
// Tanpa variabel tersebut, dipakai file SQLite sementara di /tmp (data TIDAK permanen).
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from '@libsql/client';
import { createApi } from '../src/api.mjs';

const readJson = name => JSON.parse(readFileSync(new URL('../data/' + name, import.meta.url), 'utf8'));

const layers = Object.fromEntries(
  ['districts', 'housing', 'habitat', 'rings'].map(k => [k, readJson(k + '.json')])
);

const serveAPI = createApi(
  readJson('periods.json'),
  layers,
  readJson('pembaruan.json'),
  readJson('kasus-kelompok.json'),
  readJson('ctps.json'),
  readJson('qgis.json')
);

// Integrasi Turso di Vercel dapat memakai prefix apa pun (mis. STORAGE_URL / STORAGE_AUTH_TOKEN),
// jadi selain nama standar, cari variabel *_URL yang berisi alamat libsql://.
function tursoConfig(env) {
  if (env.TURSO_DATABASE_URL) {
    return { url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN };
  }
  const urlKey = Object.keys(env).find(k => k.endsWith('_URL') && /^libsql:\/\//.test(env[k]));
  if (!urlKey) return null;
  const prefix = urlKey.slice(0, -'_URL'.length);
  return {
    url: env[urlKey],
    authToken: env[prefix + '_AUTH_TOKEN'] ?? env[prefix + '_TOKEN'] ?? env.TURSO_AUTH_TOKEN
  };
}

const client = createClient(
  tursoConfig(process.env) ?? { url: pathToFileURL(join(tmpdir(), 'atlas-vektor.db')).href }
);

// Adapter dengan antarmuka yang sama seperti D1 / server.mjs (prepare, bind, first, all, run, batch).
function prepare(sql, args = []) {
  return {
    sql,
    args,
    bind: (...values) => prepare(sql, values),
    first: async () => (await client.execute({ sql, args })).rows[0] ?? null,
    all: async () => ({ results: (await client.execute({ sql, args })).rows }),
    run: async () => ({ meta: { changes: (await client.execute({ sql, args })).rowsAffected } })
  };
}

const db = {
  prepare,
  async batch(stmts) {
    const results = await client.batch(
      stmts.map(s => ({ sql: s.sql, args: s.args })),
      'write'
    );
    return results.map(r => ({ meta: { changes: r.rowsAffected } }));
  }
};

async function handle(request) {
  const url = new URL(request.url);
  // vercel.json menulis ulang /api/<path> menjadi /api?__path=<path>
  const rewritten = url.searchParams.get('__path');
  if (rewritten !== null) {
    url.pathname = '/api/' + rewritten;
    url.searchParams.delete('__path');
  }

  let body;
  if (!['GET', 'HEAD'].includes(request.method)) {
    body = await request.arrayBuffer();
    if (body.byteLength > 100000) {
      return Response.json({ error: 'Data terlalu besar.' }, { status: 413 });
    }
  }

  try {
    return await serveAPI(
      new Request(url, { method: request.method, headers: request.headers, body }),
      db
    );
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'Penyimpanan belum tersedia.' }, { status: 503 });
  }
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const DELETE = handle;
