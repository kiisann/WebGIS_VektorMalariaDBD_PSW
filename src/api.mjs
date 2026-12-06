const keys = ['rain', 'population', 'density', 'dbd', 'malaria', 'exposureHa', 'phbs'];
const integerKeys = ['population', 'dbd', 'malaria'];
export const fields = keys;

const reply = (body, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

function classify(score) {
  return score < 35 ? 'Rendah' : score <= 60 ? 'Sedang' : 'Tinggi';
}

const weights = { exposureHa: 30, ir: 25, rain: 20, density: 15, phbs: 10 };

function round(value) {
  return Number(value.toFixed(2));
}

function withRate(row) {
  const valid = row.population > 0 && row.dbd !== null && row.malaria !== null;
  return {
    ...row,
    ir: valid ? round(((row.dbd + row.malaria) * 10000) / row.population) : null
  };
}

function analyze(period, qgis, reference) {
  const historical =
    reference &&
    !period.simulation &&
    period.rows.every(row => {
      const base = reference.find(item => item.id === row.id);
      return keys.every(k => row[k] === base[k]);
    });
  const onlyRainChanged =
    reference &&
    !period.simulation &&
    period.rows.every(row => {
      const base = reference.find(item => item.id === row.id);
      return keys.every(k => k === 'rain' || row[k] === base[k]);
    });
  const rainOnly =
    !historical &&
    (onlyRainChanged ||
      period.rows.every(r =>
        ['dbd', 'malaria', 'density', 'phbs', 'population'].every(k => r[k] === null)
      ));
  const baseline = historical || rainOnly;
  const inputs = period.rows.map(row =>
    withRate(
      baseline
        ? { ...qgis[row.id], rain: row.rain, exposureHa: row.exposureHa }
        : row
    )
  );
  const bounds = {};
  for (const key of Object.keys(weights)) {
    const values =
      key === 'rain'
        ? Object.values(qgis).flatMap(x => Object.values(x.rain))
        : inputs.map(x => x[key]);
    bounds[key] = values.every(Number.isFinite)
      ? [Math.min(...values), Math.max(...values)]
      : null;
  }
  const rows = period.rows.map((row, i) => {
    const x = withRate(row);
    x.components = Object.entries(weights).map(([key, weight]) => {
      const value = inputs[i][key];
      let level = null;
      if (Number.isFinite(value) && bounds[key]) {
        const [min, max] = bounds[key];
        const diff = key === 'phbs' ? max - value : value - min;
        level = max === min ? 0 : Math.max(0, Math.min(100, (100 * diff) / (max - min)));
      }
      return {
        key,
        value,
        weight,
        level,
        contribution: level === null ? null : (weight * level) / 100
      };
    });
    x.missingFields = keys.filter(k => x[k] === null);
    x.score = null;
    x.priority = 'Data belum lengkap';
    x.sensitivity = null;
    const missing = x.components.filter(c => c.level === null);
    const sum = x.components.reduce((acc, c) => acc + (c.contribution ?? 0), 0);
    if (historical) {
      x.score = qgis[x.id].score[period.year];
      x.priority = period.year === 2025 ? qgis[x.id].priority : classify(x.score);
    } else if (!missing.length) {
      x.score = round(sum);
      x.priority = classify(x.score);
    } else if (missing.length === 1 && missing[0].key === 'phbs') {
      const scores = [0, 5, 10].map(add => round(sum + add));
      const classes = scores.map(classify);
      const stable = classes[0] === classes[2];
      x.sensitivity = { scores, classes, stable };
      x.priority = stable ? classes[0] : classes[0] + '–' + classes[2];
    }
    return x;
  });
  return {
    ...period,
    rows,
    model: historical ? 'QGIS' : rainOnly ? 'Skenario hujan' : 'Min–Max'
  };
}

function validate(p, ids) {
  if (!p || !Number.isInteger(p.year) || p.year < 1900 || p.year > 2200) {
    return 'Tahun harus antara 1900 dan 2200.';
  }
  if (
    typeof p.source !== 'string' ||
    !p.source.trim() ||
    p.source.length > 250 ||
    typeof p.simulation !== 'boolean'
  ) {
    return 'Sumber dan status data wajib diisi.';
  }
  if (
    !Array.isArray(p.rows) ||
    p.rows.length !== ids.length ||
    new Set(p.rows.map(x => x?.id)).size !== ids.length
  ) {
    return 'Diperlukan satu baris untuk masing-masing kecamatan.';
  }
  for (const x of p.rows) {
    if (!x || !ids.includes(x.id)) return 'Kode kecamatan tidak dikenal.';
    for (const k of keys) {
      const v = x[k];
      if (v === null) continue;
      if (
        !Number.isFinite(v) ||
        v < 0 ||
        v > 1e9 ||
        (k === 'phbs' && v > 100) ||
        (k === 'population' && v === 0) ||
        (integerKeys.includes(k) && !Number.isInteger(v))
      ) {
        return 'Nilai ' + k + ' tidak valid pada ' + x.id + '.';
      }
    }
  }
  if (!p.rows.some(x => keys.some(k => x[k] !== null))) {
    return 'Isi sedikitnya satu nilai pengamatan.';
  }
  return null;
}

export function createApi(seed, layers, updates = [], cases = {}, ctps = { data: [] }, qgis) {
  const ids = layers.districts.features.map(f => f.properties.id);
  const references = new Map();
  for (const period of seed) {
    const year = period.year;
    const update = updates.find(u => u.year === year);
    const rows = period.rows.map(row => {
      const q = qgis[row.id];
      const merged = {
        ...row,
        ...update?.rows.find(r => r.id === row.id),
        ...cases[year]?.[row.id]
      };
      return { ...merged, exposureHa: q.exposureHa, rain: q.rain[year] };
    });
    references.set(year, rows);
  }

  let initializing;
  function init(db) {
    if (!initializing) {
      initializing = (async () => {
        await db
          .prepare(
            'CREATE TABLE IF NOT EXISTS atlas_period (year INTEGER PRIMARY KEY, payload TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1)'
          )
          .run();
        await db.prepare('CREATE TABLE IF NOT EXISTS atlas_meta (id INTEGER PRIMARY KEY)').run();
        if (!(await db.prepare('SELECT id FROM atlas_meta WHERE id=1').first())) {
          const inserts = seed.map(p =>
            db
              .prepare(
                'INSERT OR IGNORE INTO atlas_period(year,payload) SELECT ?,? WHERE NOT EXISTS(SELECT 1 FROM atlas_meta WHERE id=1)'
              )
              .bind(p.year, JSON.stringify(p))
          );
          await db.batch([...inserts, db.prepare('INSERT OR IGNORE INTO atlas_meta VALUES(1)')]);
        }
        if (!(await db.prepare('SELECT id FROM atlas_meta WHERE id=2').first())) {
          const changes = updates.map(update => {
            const original = seed.find(p => p.year === update.year);
            const rows = original.rows.map(row => ({
              ...row,
              ...update.rows.find(x => x.id === row.id)
            }));
            const updated = {
              ...original,
              source: update.source + ' CHIRPS & buffer ProjectUAP.',
              rows
            };
            return db
              .prepare(
                'UPDATE atlas_period SET payload=?,revision=revision+1 WHERE year=? AND revision=1 AND payload=? AND NOT EXISTS(SELECT 1 FROM atlas_meta WHERE id=2)'
              )
              .bind(JSON.stringify(updated), original.year, JSON.stringify(original));
          });
          await db.batch([...changes, db.prepare('INSERT OR IGNORE INTO atlas_meta VALUES(2)')]);
        }
        if (await db.prepare('SELECT id FROM atlas_meta WHERE id=3').first()) return;
        const backfill = [];
        for (const [year, values] of Object.entries(cases)) {
          const original = seed.find(p => p.year === Number(year));
          const update = updates.find(p => p.year === Number(year));
          const previous = update
            ? {
                ...original,
                source: update.source + ' CHIRPS & buffer ProjectUAP.',
                rows: original.rows.map(r => ({
                  ...r,
                  ...update.rows.find(x => x.id === r.id)
                }))
              }
            : original;
          const revised = {
            ...previous,
            source: (
              'Rekap kelompok DBD & Malaria ' +
              year +
              '; ' +
              previous.source.replace(
                /; malaria tiga kecamatan: Poltekkes TJK, Bab I[.]/,
                '; sumber penduduk seperti tercatat.'
              )
            ).slice(0, 250),
            rows: previous.rows.map(r => ({ ...r, ...values[r.id] }))
          };
          backfill.push(
            db
              .prepare(
                'UPDATE atlas_period SET payload=?,revision=revision+1 WHERE year=? AND revision=? AND payload=? AND NOT EXISTS(SELECT 1 FROM atlas_meta WHERE id=3)'
              )
              .bind(JSON.stringify(revised), Number(year), update ? 2 : 1, JSON.stringify(previous))
          );
        }
        await db.batch([...backfill, db.prepare('INSERT OR IGNORE INTO atlas_meta VALUES(3)')]);
      })().catch(e => {
        initializing = null;
        throw e;
      });
    }
    return initializing;
  }

  return async function api(req, db) {
    const path = new URL(req.url).pathname;
    const m = req.method;
    if (m === 'GET' && path.startsWith('/api/layers/')) {
      const key = path.slice(12);
      return Object.hasOwn(layers, key)
        ? reply(layers[key])
        : reply({ error: 'Layer tidak ditemukan.' }, 404);
    }
    if (!/^\/api\/periods(?:\/\d{4})?$/.test(path)) {
      return reply({ error: 'Endpoint tidak ditemukan.' }, 404);
    }
    await init(db);
    const year = Number(path.split('/')[3]) || null;
    const decode = r => {
      const raw = JSON.parse(r.payload);
      const reference = references.get(raw.year);
      if (raw.exposureVersion !== 3) {
        for (const row of raw.rows) {
          const q = qgis[row.id];
          const original = seed.find(p => p.year === raw.year)?.rows.find(r => r.id === row.id);
          if (!raw.simulation && original && original.rain === row.rain) {
            row.rain = q.rain[raw.year];
          }
          // Legacy percentages cannot be converted to hectares without the settlement area.
          row.exposureHa = q.exposureHa;
          delete row.exposure;
        }
        if (reference && !raw.simulation) {
          raw.source =
            'GeoPackage IK-11 (hujan dan luas paparan) · ' + raw.source.slice(0, 185);
        }
      }
      const period = analyze(raw, qgis, reference);
      const countyCTPS = period.simulation
        ? null
        : ctps.data.find(d => d.tahun === period.year) ?? null;
      return { ...period, countyCTPS, revision: r.revision };
    };
    if (m === 'GET') {
      if (!year) {
        const { results } = await db.prepare('SELECT * FROM atlas_period ORDER BY year').all();
        return reply(results.map(decode));
      }
      const r = await db.prepare('SELECT * FROM atlas_period WHERE year=?').bind(year).first();
      return r ? reply(decode(r)) : reply({ error: 'Periode tidak ditemukan.' }, 404);
    }
    if (req.headers.get('origin') && new URL(req.url).origin !== req.headers.get('origin')) {
      return reply({ error: 'Asal permintaan berbeda.' }, 403);
    }
    if (!['POST', 'PUT', 'DELETE'].includes(m) || (m === 'POST') === Boolean(year)) {
      return reply({ error: 'Metode tidak sesuai.' }, 405);
    }
    const rev = Number(req.headers.get('if-match'));
    if ((m !== 'POST' && !Number.isInteger(rev)) || (m !== 'POST' && rev < 1)) {
      return reply({ error: 'Versi periode diperlukan.' }, 428);
    }
    let stmt;
    if (m === 'DELETE') {
      stmt = db.prepare('DELETE FROM atlas_period WHERE year=? AND revision=?').bind(year, rev);
    } else {
      let p;
      try {
        p = await req.json();
      } catch {
        return reply({ error: 'JSON tidak valid.' }, 400);
      }
      const error = validate(p, ids);
      if (error || (year && year !== p.year)) {
        return reply({ error: error || 'Tahun tidak cocok.' }, 422);
      }
      const payload = JSON.stringify({
        exposureVersion: 3,
        year: p.year,
        source: p.source.trim(),
        simulation: p.simulation,
        rows: p.rows.map(x => Object.fromEntries(['id', ...keys].map(k => [k, x[k]])))
      });
      stmt =
        m === 'POST'
          ? db.prepare('INSERT OR IGNORE INTO atlas_period(year,payload) VALUES(?,?)').bind(p.year, payload)
          : db
              .prepare(
                'UPDATE atlas_period SET payload=?,revision=revision+1 WHERE year=? AND revision=?'
              )
              .bind(payload, year, rev);
    }
    const r = await stmt.run();
    return r.meta.changes
      ? reply({ ok: true }, m === 'POST' ? 201 : 200)
      : reply(
          { error: 'Tahun sudah ada atau data berubah. Muat ulang sebelum melanjutkan.' },
          409
        );
  };
}
