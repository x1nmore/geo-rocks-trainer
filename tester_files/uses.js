/* Общий интерфейс справочника применения: без внешних зависимостей. */
window.geoRenderUses = function geoRenderUses(host, kind, startQuiz) {
  const section = GEO_USES_DATA[kind];
  const el = (tag, cls, value) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (value !== undefined) n.textContent = value;
    return n;
  };
  const root = el('div', 'gu-panel');
  const lead = el('p', 'gu-lead', kind === 'rocks'
    ? 'Чем полезны породы: от щебня и облицовки до сырья для металлов и удобрений. Указаны примеры; пригодность зависит от свойств и состава.'
    : 'Где используют минералы и учебные образцы из каталога. Для руд указано, что из них получают, а историческое применение отмечено отдельно.');
  const controls = el('div', 'gu-controls');
  const searchLabel = el('label', 'gu-field', 'Поиск по названию или применению');
  const query = el('input', 'gu-input');
  query.type = 'search';
  query.autocomplete = 'off';
  query.placeholder = kind === 'rocks' ? 'Например, гранит или цемент' : 'Например, пирит или аккумулятор';
  searchLabel.append(query);
  const scopeLabel = el('label', 'gu-field', 'Область применения');
  const scope = el('select', 'gu-input');
  scope.add(new Option('Все области', 'all'));
  for (const [i, group] of section.groups.entries()) scope.add(new Option(group.title, String(i)));
  scopeLabel.append(scope);
  controls.append(searchLabel, scopeLabel);
  const count = el('p', 'gu-count');
  count.setAttribute('role', 'status');
  const results = el('div', 'gu-results');
  const norm = s => s.toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/[‐‑–—]/g, '-').trim();
  const total = section.groups.reduce((n, g) => n + g.items.length, 0);
  function paint() {
    const keywords = norm(query.value).split(/\s+/).filter(Boolean);
    const blocks = document.createDocumentFragment();
    let shown = 0;
    for (const [i, group] of section.groups.entries()) {
      if (scope.value !== 'all' && i !== Number(scope.value)) continue;
      const matches = group.items.filter(([name, text]) => keywords.every(k => norm(name + ' ' + text + ' ' + group.title).includes(k)));
      if (!matches.length) continue;
      const block = el('section', 'gu-group');
      block.append(el('h2', '', group.title));
      const items = el('dl', 'gu-list');
      for (const [name, text] of matches) {
        const entry = el('div', 'gu-entry');
        entry.append(el('dt', '', name), el('dd', '', text));
        items.append(entry);
        shown++;
      }
      block.append(items);
      blocks.append(block);
    }
    count.textContent = 'Показано: ' + shown + ' из ' + total;
    if (!shown) blocks.append(el('p', 'gu-empty', 'Ничего не найдено. Попробуй другое слово или выбери «Все области».'));
    results.replaceChildren(blocks);
  }
  query.addEventListener('input', paint);
  scope.addEventListener('change', paint);
  query.addEventListener('keydown', e => { if (e.key.length === 1 || e.key === 'Enter') e.stopPropagation(); });
  root.append(lead);
  if (typeof startQuiz === 'function') {
    const start = el('button', 'btn primary gu-start', 'Начать тест по применению');
    start.type = 'button';
    start.addEventListener('click', startQuiz);
    root.append(start);
  }
  root.append(controls, count, results);
  if (section.note) root.append(el('p', 'gu-note', section.note));
  if (section.sources?.length) {
    const refs = el('details', 'gu-sources');
    refs.append(el('summary', '', 'Источники'));
    const list = el('ul');
    for (const [label, url] of section.sources) {
      const row = el('li');
      const link = el('a', '', label);
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      row.append(link);
      list.append(row);
    }
    refs.append(list);
    root.append(refs);
  }
  host.replaceChildren(root);
  paint();
};

/* Варианты из разных областей, чтобы не противопоставлять два верных способа использования. */
const GEO_USE_LOOKUP = Object.fromEntries(
  Object.entries(GEO_USES_DATA).map(([kind, section]) => [kind, new Map(
    section.groups.flatMap((group, i) => group.items.map(([name, text]) => [name, {name, text, group:i}]))
  )])
);
window.geoUseQuestion = function(kind, name, shuffle) {
  const pool = GEO_USE_LOOKUP[kind];
  const target = pool.get(name);
  if (!target) return null;
  const stemKeys = text => new Set((text.toLowerCase().replace(/ё/g,'е').match(/[а-я]{5,}/g)||[]).map(word=>word.slice(0,5)));
  const targetKeys = stemKeys(target.text);
  const related = kind === 'rocks'
    ? [[0,1,2,3], [3,4,8], [5,7], [1,9]]
    : [[0,1,3], [0,2], [1,3], [4,5]];
  const avoids = new Set(related.filter(cluster=>cluster.includes(target.group)).flat());
  avoids.add(target.group);
  const sharesUse = row => [...stemKeys(row.text)].some(k =>
    targetKeys.has(k) && !['исполь','приме','произ','сырье','разно','подхо','некот','может','источ','достат','минер'].includes(k)
  );
  const poolRows = [...pool.values()].filter(row=>row.group!==target.group && row.text!==target.text);
  const seenGroups = new Set();
  const others = [];
  for(const row of [...shuffle(poolRows.filter(row=>!avoids.has(row.group) && !sharesUse(row))), ...shuffle(poolRows.filter(row=>!sharesUse(row)))]) {
    if(seenGroups.has(row.group) || others.includes(row.text)) continue;
    seenGroups.add(row.group);
    others.push(row.text);
    if(others.length===3) break;
  }
  return {correct:target.text, others};
};

