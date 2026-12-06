import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import worker from './dist/server/index.js';

const sql = new DatabaseSync(process.env.DB_PATH || 'atlas.sqlite');

function prepare(query, args = []) {
  const s = sql.prepare(query);
  return {
    bind: (...a) => prepare(query, a),
    first: () => s.get(...args),
    all: () => ({ results: s.all(...args) }),
    run: () => ({ meta: s.run(...args) })
  };
}

const db = {
  prepare,
  batch(stmts) {
    sql.exec('BEGIN IMMEDIATE');
    try {
      const out = stmts.map(s => s.run());
      sql.exec('COMMIT');
      return out;
    } catch (e) {
      sql.exec('ROLLBACK');
      throw e;
    }
  }
};

const port = Number(process.env.PORT || 8787);

http.createServer(async (req, res) => {
  try {
    if (!['localhost:' + port, '127.0.0.1:' + port].includes(req.headers.host)) {
      res.writeHead(403).end();
      return;
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 100000) {
        res.writeHead(413).end();
        return;
      }
      chunks.push(chunk);
    }
    const response = await worker.fetch(
      new Request('http://' + req.headers.host + req.url, {
        method: req.method,
        headers: req.headers,
        body: chunks.length ? Buffer.concat(chunks) : undefined
      }),
      { DB: db }
    );
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    res.writeHead(500).end();
  }
}).listen(port, '127.0.0.1', () => {
  console.log('Atlas Pesawaran: http://localhost:' + port);
});
