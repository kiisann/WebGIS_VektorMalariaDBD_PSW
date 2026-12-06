import { dashboard, exportMap } from './features.js';

const $ = id => document.getElementById(id);
const escapeHtml = v =>
  String(v).replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
const number = (v, digits = 1) =>
  Number.isFinite(v) ? v.toLocaleString('id-ID', { maximumFractionDigits: digits }) : '—';

const fields = {
  rain: 'Hujan (mm/tahun)',
  population: 'Penduduk (jiwa)',
  density: 'Kepadatan (jiwa/km²)',
  dbd: 'DBD (kasus)',
  malaria: 'Malaria (kasus)',
  exposureHa: 'Paparan (ha)',
  phbs: 'CTPS / PHBS (%)'
};

const maps = [
  ['Lokasi', 'Lokasi studi', 'Administrasi dan permukiman'],
  ['Habitat', 'Sebaran habitat', 'Habitat fisik vektor'],
  ['Kepadatan', 'Kepadatan penduduk', 'Penduduk per kilometer persegi'],
  ['Prioritas', 'Prioritas pengendalian', 'Skor berbobot per kecamatan'],
  ['Curah hujan', 'Curah hujan tahunan', 'Variabilitas curah hujan'],
  ['Kasus', 'Sebaran kasus', 'Kasus per kecamatan']
];

const habitatColors = {
  Tambak: '#167a72',
  Empang: '#bb7131',
  Rawa: '#70649e',
  Sungai: '#5088ba',
  'Tambak telantar': '#a33465'
};

const rainColors = ['#d9f0e9', '#9cdbcb', '#56b6ab', '#237e85', '#174b64'];
const denColors = ['#f4e9ca', '#dfcb8d', '#c4a35d', '#92703b', '#59482d'];
const priorities = {
  Rendah: '#74c476',
  Sedang: '#fecc5c',
  Tinggi: '#e31a1c',
  'Data belum lengkap': '#c5cfcb'
};

const state = { periods: [], year: null, mode: 4, id: '18.09.10', geo: {}, editing: null };

const map = L.map('map', {
  zoomControl: false,
  preferCanvas: true,
  scrollWheelZoom: false,
  attributionControl: true
});
L.control.zoom({ position: 'topright' }).addTo(map);
L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);
const osm = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
const basemaps = {
  OpenStreetMap: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: osm
  }),
  'Citra satelit (Esri)': L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    { maxZoom: 19, attribution: 'Tiles © Esri · Maxar, Earthstar Geographics' }
  ),
  'Topografi (OpenTopoMap)': L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
    maxZoom: 17,
    attribution: osm + ' · © <a href="https://opentopomap.org" target="_blank" rel="noopener">OpenTopoMap</a> (CC-BY-SA)'
  }),
  'Jalan (Esri)': L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    { maxZoom: 19, attribution: 'Tiles © Esri' }
  ),
  'Terang (CARTO)': L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: osm + ' · © CARTO'
  }),
  'Gelap (CARTO)': L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: osm + ' · © CARTO'
  }),
  'Tanpa peta dasar': L.layerGroup()
};
basemaps.OpenStreetMap.addTo(map);
L.control.layers(basemaps, null, { position: 'topright', collapsed: true }).addTo(map);
const overlay = L.layerGroup().addTo(map);
let styledLayers = [];

function applyOpacity() {
  const op = Number($('opacity').value);
  for (const item of styledLayers) {
    item.layer.setStyle({ fillOpacity: item.base * op });
  }
}

async function api(path, options) {
  const res = await fetch('/api/' + path, options);
  const text = await res.text();
  let body = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }
  if (!res.ok) throw Error(body?.error || 'Gagal memuat data (kode ' + res.status + ').');
  if (body === null) throw Error('Respons server tidak valid.');
  return body;
}

const selected = () => state.periods.find(p => p.year === state.year);
const districts = () => state.geo.districts.features;
const name = id => districts().find(f => f.properties.id === id)?.properties.name || id;
const focus = () => map.fitBounds(L.geoJSON(state.geo.districts).getBounds(), { padding: [15, 12] });

function view(key) {
  stopPlayback();
  setStatus('');
  if (key === 'summary') drawDashboard();
  if (key === 'compare') renderComparison();
  for (const k of ['summary', 'explore', 'compare', 'manage', 'method']) {
    $(k).hidden = k !== key;
  }
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('active', b.dataset.view === key));
  if (key === 'explore') requestAnimationFrame(() => map.invalidateSize());
}

function drawDashboard() {
  dashboard(state.periods, state.year, name, year => {
    state.year = year;
    render();
    drawDashboard();
  });
}

$('summaryArea').onchange = drawDashboard;
$('summaryYear').onchange = () => {
  state.year = Number($('summaryYear').value);
  render();
  drawDashboard();
};

for (const id of ['png', 'pdf']) {
  $(id).onclick = () => {
    stopPlayback();
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        try {
          exportMap(id === 'pdf');
        } catch (error) {
          notify(error);
        }
      })
    );
  };
}

document.querySelectorAll('nav button').forEach(button => {
  button.onclick = () => view(button.dataset.view);
});

$('maps').innerHTML = maps.map((m, i) => '<button><span>P' + (i + 1) + '</span>' + m[0] + '</button>').join('');
Array.from($('maps').children).forEach((b, i) => {
  b.onclick = () => {
    state.mode = i;
    render();
  };
});

$('fit').onclick = focus;
$('district').onchange = () => {
  state.id = $('district').value;
  render();
};
$('slider').oninput = e => {
  stopPlayback();
  state.year = state.periods[+e.target.value].year;
  render();
};

const rowhtml = (label, value) =>
  '<div class="detailrow"><span>' + escapeHtml(label) + '</span><strong>' + escapeHtml(value) + '</strong></div>';

$('weights').innerHTML = [
  ['Permukiman dalam 500 m (ha)', '30%'],
  ['Kasus per 10.000 penduduk', '25%'],
  ['Hujan tahunan', '20%'],
  ['Kepadatan penduduk', '15%'],
  ['CTPS (terbalik)', '10%']
]
  .map(r => rowhtml(...r))
  .join('');

function breaks(values, quantile) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return [];
  return [1, 2, 3, 4].map(n => {
    if (!quantile) return sorted[0] + ((sorted.at(-1) - sorted[0]) * n) / 5;
    const k = ((sorted.length - 1) * n) / 5;
    const low = Math.floor(k);
    return sorted[low] + (sorted[Math.ceil(k)] - sorted[low]) * (k - low);
  });
}

const pondType = 'Tambak telantar';
const isPond = f => f.properties.type === pondType;

function focusPonds() {
  const group = L.geoJSON(state.geo.habitat, { filter: isPond });
  if (group.getBounds().isValid()) {
    map.fitBounds(group.getBounds(), { padding: [24, 24], maxZoom: 17, animate: false });
  }
}

$('pondzoom').onclick = () => {
  state.id = '18.09.10';
  render();
  focusPonds();
};

const bands = ['0–500 m', '>500–1.000 m', '>1.000 m'];
const shades = ['#e48b4a', '#f6cf75', '#b4d8c6'];
for (const id of ['buffers', 'disease', 'measure']) $(id).onchange = render;
$('opacity').oninput = applyOpacity;

function caseValue(row) {
  if (!row) return null;
  const key = $('disease').value;
  let value = row[key];
  if (key === 'both') value = row.dbd === null || row.malaria === null ? null : row.dbd + row.malaria;
  if (value == null) return null;
  return $('measure').value === 'count'
    ? value
    : row.population > 0
      ? (value * 10000) / row.population
      : null;
}

function caseLabel(row) {
  const value = caseValue(row);
  if (value === null) return 'Data belum lengkap';
  return number(value, 2) + ($('measure').value === 'count' ? ' kasus' : ' per 10.000 jiwa');
}

function priorityLabel(row) {
  if (!row?.sensitivity) return row?.priority || 'Data belum lengkap';
  return row.priority + (row.sensitivity.stable ? ' · indikatif stabil' : ' · bergantung CTPS');
}

function rangeLabel(row) {
  const scores = row.sensitivity.scores;
  return number(scores[0], 2) + '–' + number(scores[2], 2);
}

function showCounty(period) {
  const panel = $('ctpsContext');
  const data = period?.countyCTPS;
  panel.hidden = state.mode !== 3 || !data;
  panel.replaceChildren();
  if (panel.hidden) return;
  const label = document.createElement('strong');
  label.textContent = 'CTPS Kabupaten Pesawaran · ' + data.tahun;
  const source = document.createElement('a');
  source.href = data.sumber;
  source.target = '_blank';
  source.rel = 'noopener noreferrer';
  source.textContent = 'Sumber';
  const info =
    data.persen === null
      ? data.catatan
      : number(data.persen, 2) +
        '% (' +
        number(data.kk_ctps) +
        ' dari ' +
        number(data.jumlah_kk) +
        ' KK). Hanya untuk konteks kabupaten.';
  panel.append(label, info + ' ', source);
}

function showDecision(row, rows) {
  const panel = $('decision');
  panel.hidden = state.mode !== 3 || !row;
  if (panel.hidden) return;
  const available = rows.filter(x => x.score !== null);
  const count = row.components.filter(c => c.level !== null).length;
  if (row.sensitivity) {
    const tested = rows.filter(x => x.sensitivity);
    const stable = tested.filter(x => x.sensitivity.stable).length;
    panel.textContent =
      name(row.id) +
      ' · ' +
      priorityLabel(row) +
      ' · Skor ' +
      rangeLabel(row) +
      '. Kelas stabil di ' +
      stable +
      ' dari ' +
      tested.length +
      ' kecamatan yang diuji.';
    return;
  }
  if (row.score === null) {
    const missing = row.missingFields.map(k => fields[k]).join(', ') || 'Data pembanding antarwilayah';
    panel.textContent =
      name(row.id) + ' · ' + count + '/5 parameter siap. ' + missing + ' belum tersedia. ';
    const button = document.createElement('button');
    button.className = 'quiet';
    button.textContent = 'Lihat curah hujan';
    button.onclick = () => $('maps').children[4].click();
    panel.append(button);
    return;
  }
  const rank = 1 + available.filter(x => x.score > row.score).length;
  if (selected()?.model === 'QGIS') {
    panel.textContent =
      name(row.id) +
      ' · Peringkat ' +
      rank +
      ' dari ' +
      available.length +
      ' · ' +
      row.priority +
      ' · Skor QGIS ' +
      number(row.score, 2) +
      ' / 100';
    return;
  }
  const top = Math.max(...row.components.map(c => c.contribution));
  const labels = {
    ir: 'kejadian penyakit',
    exposureHa: 'paparan habitat',
    rain: 'curah hujan',
    density: 'kepadatan',
    phbs: 'CTPS'
  };
  const drivers = row.components.filter(c => c.contribution === top).map(c => labels[c.key]);
  panel.textContent =
    name(row.id) +
    ' · Peringkat ' +
    rank +
    ' dari ' +
    available.length +
    ' kecamatan dengan skor lengkap. Kontribusi terbesar dari ' +
    drivers.join(' dan ') +
    ' (' +
    number(top, 2) +
    ' poin per indikator). ' +
    (row.priority === 'Tinggi'
      ? 'Prioritaskan verifikasi lapangan oleh puskesmas.'
      : 'Tinjau laporan kasus dan kondisi permukiman.');
}

function render() {
  const p = selected();
  const rows = p?.rows || [];
  const m = state.mode;
  const idx = state.periods.indexOf(p);
  $('yearpill').textContent = p?.year || '—';
  $('yeartext').textContent = p
    ? (p.simulation ? 'Simulasi ' : 'Pengamatan ') + p.year
    : 'Belum ada periode';
  $('play').disabled = state.periods.length < 2;

  const slider = $('slider');
  slider.max = Math.max(0, state.periods.length - 1);
  slider.value = Math.max(0, idx);
  slider.disabled = state.periods.length < 2;

  $('ticks').innerHTML = state.periods
    .map(
      (x, i) =>
        '<span>' +
        (state.periods.length <= 8 || i === 0 || i === idx || i === state.periods.length - 1
          ? x.year
          : '') +
        '</span>'
    )
    .join('');

  [...$('maps').children].forEach((b, i) => {
    b.classList.toggle('active', i === m);
    b.setAttribute('aria-pressed', i === m);
  });

  $('mapcode').textContent =
    'P' +
    (m + 1) +
    ' / ' +
    (p?.simulation
      ? 'SIMULASI'
      : m === 3 && rows.some(x => x.sensitivity)
        ? 'SENSITIVITAS CTPS'
        : m === 3
          ? p?.model || 'PRIORITAS'
          : 'PETA TEMATIK');
  $('maptitle').textContent = maps[m][1];
  $('district').value = state.id;

  const cuts = breaks(
    m === 2 ? rows.map(x => x.density) : state.periods.flatMap(x => x.rows.map(v => v.rain)),
    m === 2
  );
  const buffers = m === 1 && $('buffers').checked;
  $('caseTools').hidden = m !== 5;
  const values = rows.map(caseValue).filter(Number.isFinite);
  const maximum = Math.max(0, ...values);
  const colors = m === 2 ? denColors : rainColors;

  function fill(r) {
    if (m === 5) return caseValue(r) === null ? '#c5cfcb' : '#eaf2ed';
    if (m < 2) return '#d4e4d5';
    if (m === 3 && r?.sensitivity && !r.sensitivity.stable) return '#9168af';
    if (m === 3) return priorities[r?.priority] || '#c5cfcb';
    const v = m === 2 ? r?.density : r?.rain;
    if (!Number.isFinite(v)) return '#c5cfcb';
    const n = cuts.findIndex(k => v <= k);
    return colors[n < 0 ? 4 : n];
  }

  overlay.clearLayers();
  styledLayers = [];
  const op = Number($('opacity').value);
  const zoneBaseOpacity = m === 3 ? 1 : m < 2 ? 0.5 : 0.86;
  const zones = L.geoJSON(state.geo.districts, {
    style: f => ({
      color: '#567269',
      weight: 1.2,
      dashArray: m === 3 && rows.find(x => x.id === f.properties.id)?.sensitivity ? '5 4' : null,
      fillColor: fill(rows.find(x => x.id === f.properties.id)),
      fillOpacity: zoneBaseOpacity * op
    }),
    onEachFeature: (f, l) => {
      const id = f.properties.id;
      const r = rows.find(x => x.id === id);
      const v =
        m === 5
          ? caseLabel(r)
          : m === 3
            ? priorityLabel(r)
            : m === 2
              ? number(r?.density) + ' jiwa/km²'
              : m === 4
                ? number(r?.rain) + ' mm/tahun'
                : '';
      l.bindTooltip(escapeHtml(name(id)) + (v ? ' · ' + escapeHtml(v) : ''), { sticky: true });
      l.on('click', () => {
        state.id = id;
        render();
      });
    }
  }).addTo(overlay);
  styledLayers.push({ layer: zones, base: zoneBaseOpacity });

  if (buffers) {
    const ringLayer = L.geoJSON(state.geo.rings, {
      interactive: false,
      style: f => ({ stroke: false, fillOpacity: 0.64 * op, fillColor: shades[f.properties.band] })
    }).addTo(overlay);
    styledLayers.push({ layer: ringLayer, base: 0.64 });
    const bufferHousing = L.geoJSON(state.geo.housing, {
      interactive: false,
      style: { color: '#604f44', weight: 0.4, fillOpacity: 0.7 * op }
    }).addTo(overlay);
    styledLayers.push({ layer: bufferHousing, base: 0.7 });
  }

  if (m === 5) {
    for (const f of districts()) {
      const id = f.properties.id;
      const row = rows.find(x => x.id === id);
      const value = caseValue(row);
      if (value === null) continue;
      const radius = value === 0 ? 3 : Math.max(3, 26 * Math.sqrt(value / maximum));
      const marker = L.circleMarker(f.properties.anchor, {
        radius,
        color: '#692455',
        weight: 1.5,
        fillColor: value ? '#bd477c' : 'white',
        fillOpacity: 0.78 * op
      })
        .bindTooltip(escapeHtml(name(id) + ' · ' + caseLabel(row)))
        .on('click', () => {
          state.id = id;
          render();
        })
        .addTo(overlay);
      styledLayers.push({ layer: marker, base: 0.78 });
    }
  }

  $('pondtools').hidden = m !== 1;
  if (m < 2) {
    const baseOverlay = L.geoJSON(m === 0 ? state.geo.housing : state.geo.habitat, {
      filter: f => m === 0 || !isPond(f),
      interactive: false,
      style: f => ({
        color: m === 0 ? '#896e49' : habitatColors[f.properties.type],
        weight: f.properties.type === 'Sungai' ? 1.1 : 0.55,
        fillOpacity: 0.85 * op
      })
    }).addTo(overlay);
    styledLayers.push({ layer: baseOverlay, base: 0.85 });
  }

  const current = districts().find(f => f.properties.id === state.id);
  if (current) {
    L.geoJSON(current, {
      interactive: false,
      style: { color: '#163e35', weight: 2.8, fill: false }
    }).addTo(overlay);
  }

  if (m === 1) {
    const ponds = L.geoJSON(state.geo.habitat, {
      filter: isPond,
      style: { color: '#781145', weight: 3, fillColor: '#df4789', fillOpacity: 0.78 * op },
      onEachFeature: (f, l) => {
        const label = escapeHtml(f.properties.name || pondType);
        l.bindTooltip(label);
        l.bindPopup(
          '<strong>' +
            label +
            '</strong><br>Tambak telantar · Teluk Pandan<br>Sumber: digitasi mandiri Kelompok IK-11'
        );
      }
    }).addTo(overlay);
    styledLayers.push({ layer: ponds, base: 0.78 });
    $('pondzoom').textContent = 'Lihat ' + ponds.getLayers().length + ' tambak';
  }

  const legend =
    m === 5
      ? [
          [
            maximum > 0
              ? 'Lingkaran terbesar · ' +
                number(maximum, 2) +
                ($('measure').value === 'count' ? ' kasus' : ' per 10.000 jiwa')
              : values.length
                ? 'Semua nilai tersedia nol'
                : 'Belum ada nilai',
            '#bd477c'
          ],
          ['Lingkaran putih · nol', '#fff'],
          ['Data belum lengkap', '#c5cfcb']
        ]
      : m === 0
        ? [
            ['Kecamatan', '#d4e4d5'],
            ['Permukiman', '#896e49']
          ]
        : m === 1
          ? Object.entries(habitatColors).map(([label, c]) => [
              label === pondType ? label + ' · digitasi mandiri' : label,
              c
            ])
          : m === 3
            ? Object.entries(priorities).map(([key, color]) => [
                { Rendah: 'Rendah (<35)', Sedang: 'Sedang (35–60)', Tinggi: 'Tinggi (>60)' }[key] ||
                  key,
                color
              ])
            : !cuts.length
              ? [['Data belum lengkap', '#c5cfcb']]
              : cuts[0] === cuts[3]
                ? [
                    ['Nilai seragam · ' + number(cuts[0]), colors[0]],
                    ['Tanpa data', '#c5cfcb']
                  ]
                : [
                    ...colors.map((c, i) => [
                      i === 0
                        ? '≤ ' + number(cuts[0])
                        : i === 4
                          ? '> ' + number(cuts[3])
                          : '> ' + number(cuts[i - 1]) + ' – ' + number(cuts[i]),
                      c
                    ]),
                    ['Tanpa data', '#c5cfcb']
                  ];

  if (m === 3 && rows.some(x => x.sensitivity)) {
    if (rows.some(x => x.sensitivity && !x.sensitivity.stable)) {
      legend.push(['Kelas bergantung CTPS', '#9168af']);
    }
    legend.push(['Batas putus-putus · hasil indikatif', '#567269']);
  }
  if (buffers) {
    legend.push(...bands.map((b, i) => [b, shades[i]]), ['Permukiman', '#604f44']);
  }

  $('legend').innerHTML =
    (m === 2 || m === 4 ? '<strong>' + (m === 2 ? 'jiwa/km²' : 'mm/tahun') + '</strong>' : '') +
    legend
      .map(([txt, c]) => '<span><i class="swatch" style="background:' + c + '"></i>' + escapeHtml(txt) + '</span>')
      .join('');

  const meta = [
    'Batas kecamatan dan permukiman · kategori nominal · tanpa satuan. Batas kecamatan GeoPackage IK-11, permukiman RBI 1:50.000 dari proyek (tahun survei tidak tercantum).',
    'Jenis habitat · kategori nominal · tanpa satuan. RBI 1:50.000 dan digitasi kelompok, 26 poligon tambak telantar. Tanggal citra digitasi dan tahun survei RBI belum tercantum dalam berkas kelompok.',
    'Kepadatan (jiwa/km²) · kuantil lima kelas per periode.',
    'Skor 0–100 · tiga kelas manual · lima parameter berbobot. CTPS digunakan sebagai proksi perilaku hidup sehat.',
    'Curah hujan (mm/tahun) · lima interval sama berdasarkan rentang seluruh periode tersimpan.',
    'Luas lingkaran mengikuti nilai relatif pada tahun terpilih (radius minimum 3 piksel). Titik mewakili kecamatan. Gabungan memerlukan kedua penyakit.'
  ][m];

  const baseline =
    p?.source === 'CHIRPS v3.0 tahunan · ProjectUAP · CSV kelompok 2024–2025' && !p.simulation;
  const origin =
    m === 5 && baseline
      ? 'Rekap kelompok IK-11'
      : baseline
        ? {
            2: 'CSV kelompok data_bps_pesawaran_11kecamatan_2024_2025.csv, kolom kepadatan_2025 (tersedia untuk 2025).',
            3: 'CSV kelompok (kasus, penduduk, CTPS), raster CHIRPS v3 dan irisan permukiman dengan buffer 500 m dari ProjectUAP.',
            4: 'Raster CHIRPS v3.0 tahunan dari ProjectUAP; rata-rata berbobot luas piksel per kecamatan.'
          }[m]
        : p?.source;

  $('carto').textContent =
    meta +
    (m >= 2
      ? ' Periode ' + (p?.year || '—') + ' · ' + (origin || 'Sumber belum tersedia')
      : ' Layer dasar bersifat tetap untuk semua periode.');

  if (m === 3 && p) {
    $('carto').textContent =
      'P4 · ' +
      p.year +
      ' · ' +
      p.model +
      ' · Skor 0–100. Rendah <35, sedang 35–60, tinggi >60. ' +
      (p.model === 'QGIS' ? 'kecamatan_analisis_final_v2.gpkg · skor_' + p.year + '.' : p.source);
  }

  const r = rows.find(x => x.id === state.id);
  const metric =
    m === 5
      ? [caseLabel(r), $('disease').selectedOptions[0].textContent]
      : m === 2
        ? [number(r?.density), 'jiwa/km²']
        : m === 3
          ? [
              r?.priority || 'Data belum lengkap',
              r?.sensitivity
                ? 'indikatif · ' + rangeLabel(r)
                : Number.isFinite(r?.score)
                  ? 'skor ' + number(r.score, 2)
                  : ''
            ]
          : m === 4
            ? [number(r?.rain), 'mm/tahun']
            : [number(r?.exposureHa), 'ha terpapar'];

  $('profile').innerHTML =
    '<div class="metric">' +
    metric[0] +
    ' <small>' +
    metric[1] +
    '</small></div>' +
    [
      ['Penduduk', number(r?.population) + ' jiwa'],
      ['Kasus DBD / malaria', number(r?.dbd) + ' / ' + number(r?.malaria)],
      ['Permukiman terpapar', number(r?.exposureHa, 2) + ' ha'],
      ['CTPS / PHBS', r?.phbs == null ? 'Belum tersedia' : number(r.phbs, 2) + '%']
    ]
      .map(x => rowhtml(...x))
      .join('');

  if (buffers) {
    const shares = bands.map((label, i) => {
      const zone = state.geo.rings.features.find(
        f => f.properties.id === state.id && f.properties.band === i
      );
      return rowhtml(label, number(zone?.properties.share ?? 0, 2) + '%');
    });
    $('profile').innerHTML +=
      '<h3>Permukiman per zona</h3>' +
      shares.join('') +
      '<small>Estimasi luas dari geometri web · zona acuan P2.</small>';
  }

  showCounty(p);
  if (r && m === 3) {
    $('profile').innerHTML +=
      '<small>' +
      p.model +
      ' · ' +
      (p.model === 'QGIS'
        ? 'Skor arsip. Kasus dan CTPS di atas mengikuti data tahunan.'
        : p.model === 'Skenario hujan'
          ? 'Indikator pendukung memakai acuan 2025.'
          : 'Hitung ulang dari data periode.') +
      '</small>';
  }

  showDecision(r, rows);
  scoreDetails(r, p);
  chart();
  records();
}

function scoreDetails(r, p) {
  $('why').hidden = state.mode !== 3 || !r;
  if ($('why').hidden) return;
  const labels = {
    ir: 'Kasus / 10.000 jiwa',
    exposureHa: 'Permukiman terpapar (ha)',
    rain: 'Hujan (mm/tahun)',
    density: 'Kepadatan (jiwa/km²)',
    phbs: 'Indikator perilaku (%)'
  };
  const parts = r.components
    .map(
      c =>
        '<tr><td>' +
        labels[c.key] +
        '<br><small>' +
        number(c.value, 2) +
        '</small></td><td>' +
        number(c.level, 2) +
        '</td><td>' +
        c.weight +
        '%</td><td>' +
        number(c.contribution, 2) +
        '</td></tr>'
    )
    .join('');

  const notes = [];
  if (p.model === 'QGIS') {
    notes.push(
      'Skor resmi berkas kelompok dari skor_' +
        p.year +
        '. Rincian di bawah adalah rekonstruksi dengan indikator acuan 2025 dan hujan tahun terpilih.'
    );
  }
  if (p.model === 'Skenario hujan') {
    notes.push(
      'Hanya hujan dan paparan yang digunakan dari periode ini. Indikator lainnya mengikuti acuan 2025.'
    );
  }
  if (r.sensitivity) {
    notes.push('Skenario CTPS kecamatan dengan bobot 10%. Nilai pengamatan tetap kosong.');
    ['Kontribusi 0', 'Kontribusi 5', 'Kontribusi 10'].forEach((band, i) => {
      notes.push(band + ' → ' + number(r.sensitivity.scores[i], 2) + ' (' + r.sensitivity.classes[i] + ')');
    });
  }
  if (r.missingFields.length) {
    notes.push('Data yang perlu dilengkapi: ' + r.missingFields.map(k => fields[k]).join(', ') + '.');
  }
  if (r.score !== null) {
    notes.push('Skor ' + number(r.score, 2) + ' · ' + r.priority + '. Rendah <35, sedang 35–60, tinggi >60.');
  }
  if (!p.simulation && p.year === 2025 && r.id === '18.09.10' && r.malaria === 32904) {
    notes.push(
      'Lembar Malaria, sel F8 pada rekap kelompok mencantumkan 32.904 dengan satuan jumlah kasus (jiwa). Angka BPS dikonfirmasi oleh kelompok IK-11.'
    );
  }

  $('reasons').innerHTML =
    notes.map(n => '<p>' + escapeHtml(n) + '</p>').join('') +
    '<table><thead><tr><th>Indikator / nilai</th><th>Skor</th><th>Bobot</th><th>Hasil</th></tr></thead><tbody>' +
    parts +
    '</tbody></table>';
}

let timer = null;
function stopPlayback() {
  clearInterval(timer);
  timer = null;
  $('play').textContent = 'Putar waktu';
  $('play').setAttribute('aria-pressed', 'false');
}

$('play').onclick = () => {
  if (timer !== null) {
    stopPlayback();
    return;
  }
  if (state.periods.length < 2) return;
  if (state.year === state.periods.at(-1).year) {
    state.year = state.periods[0].year;
    render();
  }
  $('play').textContent = 'Jeda';
  $('play').setAttribute('aria-pressed', 'true');
  timer = setInterval(() => {
    const next = state.periods[state.periods.findIndex(p => p.year === state.year) + 1];
    if (next) {
      state.year = next.year;
      render();
    }
    if (state.year === state.periods.at(-1)?.year || !next) stopPlayback();
  }, 1400);
};

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopPlayback();
});

function renderComparison() {
  const all = state.periods;
  const from = $('fromYear');
  const to = $('toYear');
  const options = periods =>
    periods
      .map(
        p =>
          '<option value="' +
          p.year +
          '">' +
          p.year +
          (p.simulation ? ' · Simulasi' : ' · Pengamatan') +
          '</option>'
      )
      .join('');
  const oldFrom = Number(from.value);
  const oldTo = Number(to.value);
  from.innerHTML = options(all.slice(0, -1));
  if (all.length < 2) {
    to.innerHTML = '';
    $('compareSummary').textContent = 'Tambahkan sedikitnya dua periode melalui Kelola data.';
    $('compareTable').replaceChildren();
    $('downloadCompare').disabled = true;
    return;
  }
  from.value = all.slice(0, -1).some(p => p.year === oldFrom) ? oldFrom : all.at(-2).year;
  const a = all.find(p => p.year === Number(from.value));
  const later = all.filter(p => p.year > a.year);
  to.innerHTML = options(later);
  to.value = later.some(p => p.year === oldTo) ? oldTo : later.at(-1).year;
  const b = later.find(p => p.year === Number(to.value));

  const entries = districts().map(f => {
    const id = f.properties.id;
    const start = a.rows.find(r => r.id === id);
    const end = b.rows.find(r => r.id === id);
    const delta = (left, right) =>
      Number.isFinite(left) && Number.isFinite(right)
        ? Math.round((right - left) * 100) / 100
        : null;
    return {
      name: name(id),
      start,
      end,
      rain: delta(start?.rain, end?.rain),
      score: delta(start?.score, end?.score)
    };
  });

  const comparable = entries.filter(r => r.score !== null);
  $('compareSummary').textContent =
    'Skor lengkap tersedia pada kedua tahun di ' +
    comparable.length +
    ' dari ' +
    entries.length +
    ' kecamatan. ' +
    (comparable.length
      ? comparable.filter(r => r.start.priority !== r.end.priority).length +
        ' kecamatan berpindah kelas. '
      : '') +
    'Selisih skor hanya dihitung untuk data lengkap. Kelas indikatif berasal dari uji CTPS.' +
    (a.simulation || b.simulation ? ' Perbandingan ini melibatkan data simulasi.' : '');

  const signed = (v, d) => (v === null ? '—' : (v > 0 ? '+' : '') + number(v, d));
  const header = [
    'Kecamatan',
    'Hujan ' + a.year + ' (mm)',
    'Hujan ' + b.year + ' (mm)',
    'Selisih (mm)',
    'Selisih skor',
    'Kelas ' + a.year,
    'Kelas ' + b.year
  ];

  $('compareTable').innerHTML =
    '<thead><tr>' +
    header.map(x => '<th scope="col">' + x + '</th>').join('') +
    '</tr></thead><tbody>' +
    entries
      .map(
        r =>
          '<tr>' +
          [
            r.name,
            number(r.start?.rain),
            number(r.end?.rain),
            signed(r.rain, 1),
            signed(r.score, 2),
            priorityLabel(r.start),
            priorityLabel(r.end)
          ]
            .map(x => '<td>' + escapeHtml(x ?? '—') + '</td>')
            .join('') +
          '</tr>'
      )
      .join('') +
    '</tbody>';

  $('downloadCompare').disabled = false;
  $('downloadCompare').onclick = () => {
    const rows = [
      [
        'kecamatan',
        'tahun_awal',
        'status_awal',
        'tahun_akhir',
        'status_akhir',
        'hujan_awal_mm',
        'hujan_akhir_mm',
        'selisih_hujan_mm',
        'skor_awal',
        'skor_akhir',
        'selisih_skor',
        'kelas_awal',
        'kelas_akhir'
      ],
      ...entries.map(r => [
        r.name,
        a.year,
        a.simulation ? 'Simulasi' : 'Pengamatan',
        b.year,
        b.simulation ? 'Simulasi' : 'Pengamatan',
        r.start?.rain,
        r.end?.rain,
        r.rain,
        r.start?.score,
        r.end?.score,
        r.score,
        priorityLabel(r.start),
        priorityLabel(r.end)
      ])
    ];
    const data = rows
      .map(row => row.map(v => '"' + String(v ?? '').replaceAll('"', '""') + '"').join(','))
      .join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\uFEFF', data], { type: 'text/csv;charset=utf-8' }));
    link.download = 'perbandingan-pesawaran-' + a.year + '-' + b.year + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  };
}

$('fromYear').onchange = renderComparison;
$('toYear').onchange = renderComparison;

function chart() {
  const values = state.periods.map(p => p.rows.find(x => x.id === state.id)?.rain);
  const valid = values.filter(Number.isFinite);
  if (!valid.length) {
    $('chart').textContent = 'Belum ada data hujan.';
    return;
  }
  const min = Math.min(...valid);
  const max = Math.max(...valid);
  const points = values.map((v, i) =>
    Number.isFinite(v)
      ? [
          values.length === 1 ? 130 : 12 + (i * 236) / (values.length - 1),
          58 - ((v - min) * 44) / (max - min || 1)
        ]
      : null
  );
  let line = '';
  points.forEach((p, i) => {
    if (p) line += (i && points[i - 1] ? 'L' : 'M') + p.join(' ');
  });
  const xLabels =
    state.periods.length === 1
      ? '<text x="130" y="77" text-anchor="middle" font-size="11">' + state.periods[0].year + '</text>'
      : '<text x="12" y="77" font-size="11">' +
        state.periods[0].year +
        '</text><text x="248" y="77" text-anchor="end" font-size="11">' +
        state.periods.at(-1).year +
        '</text>';
  $('chart').innerHTML =
    '<svg viewBox="0 0 260 80" role="img" aria-label="Tren curah hujan ' +
    escapeHtml(name(state.id)) +
    '"><path d="M12 58H248 M12 36H248 M12 14H248" stroke="#e0eae3" fill="none"/><path d="' +
    line +
    '" stroke="#257c67" fill="none" stroke-width="2.6"/>' +
    points
      .map((p, i) =>
        p
          ? '<circle cx="' +
            p[0] +
            '" cy="' +
            p[1] +
            '" r="' +
            (state.periods[i].year === state.year ? 4.8 : 3) +
            '" fill="#166954"><title>' +
            state.periods[i].year +
            ' · ' +
            number(values[i]) +
            ' mm</title></circle>'
          : ''
      )
      .join('') +
    xLabels +
    '</svg>';
}

function records() {
  $('records').innerHTML = state.periods.length
    ? state.periods
        .slice()
        .reverse()
        .map(
          p =>
            '<div class="record"><div><strong>' +
            p.year +
            (p.simulation ? ' · Simulasi' : '') +
            ' · ' +
            p.model +
            '</strong><small>' +
            escapeHtml(p.source) +
            ' · ' +
            p.rows.filter(x => x.score !== null).length +
            '/11 skor lengkap · ' +
            p.rows.filter(x => x.sensitivity).length +
            ' hasil sensitivitas</small></div><div><button class="quiet" data-edit="' +
            p.year +
            '">Edit</button><button class="danger" data-del="' +
            p.year +
            '">Hapus</button></div></div>'
        )
        .join('')
    : 'Belum ada periode tersimpan.';
}

async function refresh(year) {
  state.periods = await api('periods');
  state.year = state.periods.some(p => p.year === year) ? year : state.periods.at(-1)?.year;
  render();
}

let statusTimer = null;
function setStatus(message, ok = false) {
  clearTimeout(statusTimer);
  const el = $('status');
  el.textContent = message;
  el.classList.toggle('ok', ok);
  if (message) {
    statusTimer = setTimeout(() => {
      el.textContent = '';
      el.classList.remove('ok');
    }, 5000);
  }
}

let formMessageTimer = null;
function setFormMessage(message, ok = false) {
  clearTimeout(formMessageTimer);
  const el = $('formerror');
  el.textContent = message;
  el.classList.toggle('ok', ok);
  if (message) {
    formMessageTimer = setTimeout(() => {
      el.textContent = '';
      el.classList.remove('ok');
    }, 5000);
  }
}

function notify(error) {
  setStatus(error.message || String(error), false);
}

$('records').onclick = async e => {
  const b = e.target.closest('button');
  if (!b) return;
  const p = state.periods.find(x => x.year === Number(b.dataset.edit || b.dataset.del));
  if (b.dataset.edit) {
    openEditor(p);
    return;
  }
  if (!confirm('Hapus seluruh data periode ' + p.year + '?')) return;
  try {
    await api('periods/' + p.year, {
      method: 'DELETE',
      headers: { 'If-Match': String(p.revision) }
    });
    await refresh(state.year);
    setStatus('Periode dihapus.', true);
  } catch (err) {
    notify(err);
  }
};

const blank = () =>
  districts().map(f =>
    Object.fromEntries([['id', f.properties.id], ...Object.keys(fields).map(k => [k, null])])
  );

function grid(rows) {
  $('inputs').innerHTML =
    '<thead><tr><th>Kecamatan</th>' +
    Object.values(fields)
      .map(v => '<th>' + v + '</th>')
      .join('') +
    '</tr></thead><tbody>' +
    rows
      .map(
        r =>
          '<tr data-id="' +
          r.id +
          '"><td>' +
          escapeHtml(name(r.id)) +
          '</td>' +
          Object.keys(fields)
            .map(
              k =>
                '<td><input aria-label="' +
                escapeHtml(name(r.id) + ' ' + fields[k]) +
                '" type="number" min="' +
                (k === 'population' ? '1' : '0') +
                '" step="' +
                (['dbd', 'malaria', 'population'].includes(k) ? '1' : 'any') +
                '" ' +
                (k === 'phbs' ? 'max="100"' : '') +
                ' data-key="' +
                k +
                '" value="' +
                (r[k] ?? '') +
                '"></td>'
            )
            .join('') +
          '</tr>'
      )
      .join('') +
    '</tbody>';
}

function openEditor(p) {
  state.editing = p;
  $('formtitle').textContent = p ? 'Edit periode' : 'Tambah periode';
  $('inputyear').value = p?.year || Math.max(2025, ...state.periods.map(x => x.year)) + 1;
  $('inputyear').disabled = !!p;
  $('source').value = p?.source || '';
  $('kind').value = p?.simulation ? 'simulasi' : 'observasi';
  setFormMessage('');
  $('example').hidden = !!p;
  $('csv').value = '';
  grid(
    p?.rows ||
      blank().map(r => ({
        ...r,
        exposureHa: districts().find(f => f.properties.id === r.id)?.properties.exposureHa ?? null
      }))
  );
  $('editor').showModal();
}

$('add').onclick = () => openEditor(null);
$('close').onclick = () => $('editor').close();

$('example').onclick = () => {
  const base = selected() || state.periods.at(-1);
  let rows = blank().map((r, i) => ({
    ...r,
    population: 30000 + i * 1200,
    density: 350 + i * 20,
    dbd: 10 + i,
    malaria: 2 * i,
    exposureHa: 25 + 3 * i,
    phbs: 70 + i,
    rain: i % 2 ? 1400 + 40 * i : 3000 + 60 * i
  }));
  if (base) {
    rows = rows.map(r => ({
      ...r,
      exposureHa: base.rows.find(x => x.id === r.id)?.exposureHa ?? r.exposureHa
    }));
  }
  grid(rows);
  $('kind').value = 'simulasi';
  $('source').value = 'SIMULASI · latihan pembaruan periode Kelompok IK-11';
};

function readGrid() {
  return [...$('inputs').tBodies[0].rows].map(tr =>
    Object.fromEntries([
      ['id', tr.dataset.id],
      ...[...tr.querySelectorAll('input')].map(i => [
        i.dataset.key,
        i.value === '' ? null : Number(i.value)
      ])
    ])
  );
}

$('template').onclick = () => {
  const keys = ['id', ...Object.keys(fields)];
  const data = [keys, ...readGrid().map(r => keys.map(k => r[k] ?? ''))]
    .map(r => r.join(','))
    .join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type: 'text/csv' }));
  a.download = 'pesawaran-periode.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};

$('csv').onchange = async e => {
  try {
    const file = e.target.files[0];
    if (!file) return;
    const lines = (await file.text())
      .replace(/^\uFEFF/, '')
      .trim()
      .split(/\r?\n/)
      .filter(l => l.trim());
    if (!lines.length) throw Error('Berkas CSV kosong.');
    const unquote = s => s.trim().replace(/^"(.*)"$/, '$1').replaceAll('""', '"').trim();
    const sep = lines[0].includes(';') ? ';' : ',';
    const header = lines.shift().split(sep).map(unquote);
    const keys = ['id', ...Object.keys(fields)];
    if (keys.some(k => !header.includes(k))) throw Error('Kolom CSV harus mengikuti templat.');
    const data = lines.map(line => {
      const cells = line.split(sep);
      return Object.fromEntries(
        keys.map(k => {
          const v = unquote(cells[header.indexOf(k)] || '');
          return [k, k === 'id' ? v : v === '' ? null : Number(v.replace(',', '.'))];
        })
      );
    });
    if (
      data.length !== 11 ||
      districts().some(f => !data.some(x => x.id === f.properties.id)) ||
      data.some(r => Object.keys(fields).some(k => r[k] !== null && !Number.isFinite(r[k])))
    ) {
      throw Error('Periksa 11 kode kecamatan dan format angka.');
    }
    grid(data);
    setFormMessage('CSV dimuat. Isi sumber lalu simpan.', true);
  } catch (err) {
    setFormMessage(err.message, false);
  } finally {
    e.target.value = '';
  }
};

$('form').onsubmit = async e => {
  e.preventDefault();
  const existing = state.editing;
  const p = {
    year: Number($('inputyear').value),
    source: $('source').value,
    simulation: $('kind').value === 'simulasi',
    rows: readGrid()
  };
  const submit = e.submitter;
  if (submit) submit.disabled = true;
  try {
    await api('periods' + (existing ? '/' + existing.year : ''), {
      method: existing ? 'PUT' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(existing ? { 'If-Match': String(existing.revision) } : {})
      },
      body: JSON.stringify(p)
    });
    await refresh(p.year);
    $('editor').close();
    view('explore');
    setStatus('Periode ' + p.year + ' tersimpan. Peta dan grafik telah diperbarui.', true);
  } catch (err) {
    setFormMessage(err.message, false);
  } finally {
    if (submit) submit.disabled = false;
  }
};

try {
  const keys = ['districts', 'housing', 'habitat', 'rings'];
  const layers = await Promise.all(keys.map(k => api('layers/' + k)));
  state.geo = Object.fromEntries(keys.map((k, i) => [k, layers[i]]));
  $('district').innerHTML = districts()
    .map(f => '<option value="' + f.properties.id + '">' + escapeHtml(f.properties.name) + '</option>')
    .join('');
  $('summaryArea').innerHTML =
    '<option value="">Semua kecamatan</option>' + $('district').innerHTML;
  focus();
  if (location.hash === '#digitasi-tambak') state.mode = 1;
  await refresh();
  if (location.hash === '#digitasi-tambak') focusPonds();
} catch (err) {
  notify(err);
}
