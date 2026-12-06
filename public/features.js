export function dashboard(periods, year, name, choose) {
  const get = id => document.getElementById(id);
  const menu = get('summaryYear');
  menu.replaceChildren(
    ...periods.map(p => new Option(p.year + (p.simulation ? ' · Simulasi' : ''), p.year))
  );
  menu.value = year;
  const district = get('summaryArea').value;
  const current = periods.find(p => p.year === year);
  get('modelLabel').textContent = current ? 'P4 · ' + current.model + ' · ' + year + '.' : '';
  const rows = p => p.rows.filter(r => !district || r.id === district);

  function total(p, key) {
    const list = rows(p);
    if (!list.length || list.some(r => r[key] === null)) return null;
    return list.reduce((sum, r) => sum + r[key], 0);
  }

  const format = n => (n === null ? 'Belum lengkap' : n.toLocaleString('id-ID'));
  const cards = get('totals');
  cards.replaceChildren();
  const trend = get('caseTrends');
  trend.replaceChildren();
  get('ranking').replaceChildren();

  if (!current) {
    cards.textContent = 'Belum ada periode.';
    return;
  }

  for (const [key, label] of [
    ['dbd', 'DBD'],
    ['malaria', 'Malaria']
  ]) {
    const card = document.createElement('article');
    card.className = 'panel';
    card.innerHTML =
      '<span>' +
      label +
      ' · ' +
      year +
      '</span><strong>' +
      format(total(current, key)) +
      '</strong><small>Kasus tercatat</small>';
    cards.append(card);

    const section = document.createElement('article');
    section.className = 'panel';
    const amounts = periods.map(p => total(p, key));
    const max = Math.max(1, ...amounts.filter(Number.isFinite));
    section.innerHTML = '<h2>Tren ' + label + '</h2>';
    periods.forEach((p, i) => {
      const bar = document.createElement('button');
      bar.className = 'trendBar ' + key;
      bar.setAttribute('aria-pressed', p.year === year);
      const n = amounts[i];
      bar.innerHTML =
        '<span>' +
        p.year +
        (p.simulation ? ' · Uji' : '') +
        '</span><span class="track"><i style="width:' +
        (n === null ? 0 : (n / max) * 100) +
        '%"></i></span><b>' +
        (n === null ? '—' : format(n)) +
        '</b>';
      bar.onclick = () => choose(p.year);
      section.append(bar);
    });
    trend.append(section);
  }

  const ranking = get('ranking');
  const sorted = rows(current).sort(
    (a, b) => (b.score ?? -1) - (a.score ?? -1) || name(a.id).localeCompare(name(b.id))
  );
  for (const r of sorted) {
    const line = document.createElement('tr');
    const rank = r.score === null ? '—' : 1 + current.rows.filter(x => x.score > r.score).length;
    const score = r.sensitivity
      ? [r.sensitivity.scores[0], r.sensitivity.scores[2]].map(format).join('–')
      : format(r.score);
    for (const value of [
      rank,
      name(r.id),
      score,
      r.priority + (r.sensitivity ? ' · indikatif' : '')
    ]) {
      const cell = document.createElement('td');
      cell.textContent = value;
      line.append(cell);
    }
    ranking.append(line);
  }
}

export function exportMap(print) {
  const get = id => document.getElementById(id);
  const host = get('map');
  const rect = host.getBoundingClientRect();
  const layer = host.querySelector('.leaflet-overlay-pane canvas');
  if (!layer || !rect.width) throw Error('Tunggu hingga peta selesai dimuat.');

  const image = document.createElement('canvas');
  const ctx = image.getContext('2d');
  const width = 1200;
  const scale = Math.min(width / rect.width, 1450 / rect.height);
  const offset = (width - rect.width * scale) / 2;
  const height = Math.round(rect.height * scale);
  const lines = [];

  function wrap(text) {
    let line = '';
    ctx.font = '19px Arial';
    for (const word of text.split(/\s+/)) {
      if (ctx.measureText(line + ' ' + word).width > 1140) {
        lines.push(line);
        line = '';
      }
      line += (line ? ' ' : '') + word;
    }
    lines.push(line);
  }

  const items = [...get('legend').querySelectorAll('span')];
  const rowCount = Math.ceil(items.length / 2);
  wrap(get('carto').textContent);

  image.width = width;
  image.height = height + 215 + rowCount * 34 + lines.length * 26;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, image.height);
  ctx.fillStyle = '#123d36';
  ctx.font = 'bold 32px Arial';
  ctx.fillText(get('maptitle').textContent + ' · Pesawaran', 26, 43, 1140);
  ctx.font = '20px Arial';
  const detail = get('caseTools').hidden
    ? ''
    : get('disease').selectedOptions[0].text + ' · ' + get('measure').selectedOptions[0].text;
  ctx.fillText(
    [
      get('mapcode').textContent,
      get('yeartext').textContent,
      get('legend').querySelector('strong')?.textContent,
      detail
    ]
      .filter(Boolean)
      .join('   /   '),
    26,
    82,
    1140
  );

  ctx.save();
  ctx.translate(0, 104);
  ctx.fillStyle = '#edf3ef';
  ctx.fillRect(0, 0, width, height);
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.clip();
  const box = layer.getBoundingClientRect();
  ctx.drawImage(
    layer,
    offset + (box.left - rect.left) * scale,
    (box.top - rect.top) * scale,
    box.width * scale,
    box.height * scale
  );
  ctx.fillStyle = '#143f36';
  ctx.font = 'bold 24px Arial';
  ctx.fillText('U', 1140, 36);
  ctx.fillText('▲', 1137, 62);
  const ruler = host.querySelector('.leaflet-control-scale-line');
  if (ruler) {
    const length = ruler.getBoundingClientRect().width * scale;
    ctx.fillStyle = 'white';
    ctx.fillRect(18, height - 52, length + 18, 44);
    ctx.fillStyle = '#123d36';
    ctx.font = '19px Arial';
    ctx.fillText(ruler.textContent, 27, height - 26);
    ctx.fillRect(27, height - 18, length, 3);
  }
  ctx.restore();

  items.forEach((item, i) => {
    const x = 26 + (i % 2) * 580;
    const y = height + 142 + Math.floor(i / 2) * 34;
    ctx.fillStyle = item.querySelector('i').style.backgroundColor;
    ctx.fillRect(x, y - 17, 22, 18);
    ctx.fillStyle = '#123d36';
    ctx.fillText(item.textContent, x + 32, y, 525);
  });

  ctx.font = '19px Arial';
  lines.forEach((line, i) => ctx.fillText(line, 26, height + 165 + rowCount * 34 + i * 26, 1140));
  ctx.fillText('Atlas Vektor · IK-11  /  Layer tematik tanpa peta dasar', 26, image.height - 19);

  const uri = image.toDataURL('image/png');
  if (print) {
    const preview = get('printImage');
    if (preview.src === uri && preview.complete) {
      window.print();
    } else {
      preview.onload = () => window.print();
      preview.src = uri;
    }
  } else {
    const link = document.createElement('a');
    link.href = uri;
    link.download =
      'Pesawaran-' + get('mapcode').textContent.split(' ')[0] + '-' + get('yearpill').textContent + '.png';
    link.click();
  }
}
