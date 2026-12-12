'use strict';
// Раздел «Информационная»: предметы, цены PVP/PVE, рецепты, окупаемость.
// Данные: data/stand-*.json (сборка scripts/build-stand.js).
// Цены обновляются автоматически в main-процессе (src/stand.js), окно только отображает.

(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const fmt = (n) => (n == null ? '—' : Math.round(n).toLocaleString('ru-RU'));
  const fmt1 = (n) => (n == null ? '—' : (Math.round(n * 10) / 10).toLocaleString('ru-RU'));
  const dur = (s) => {
    if (!s) return '—';
    const h = Math.floor(s / 3600);
    const m = Math.round((s % 3600) / 60);
    return (h ? h + ' ч ' : '') + m + ' мин';
  };

  // Типы целей заданий: в источнике objective.items — список допустимых
  // предметов, а objective.count — сколько нужно сдать/найти из этого списка.
  const TASK_TYPES = {
    giveItem: 'Сдать',
    findItem: 'Найти в рейде',
    findQuestItem: 'Найти квестовый предмет',
    giveQuestItem: 'Сдать квестовый предмет',
    plantItem: 'Установить',
    plantQuestItem: 'Установить квестовый предмет',
    buildWeapon: 'Собрать оружие',
    sellItem: 'Продать',
    useItem: 'Использовать',
    shoot: 'Уничтожить'
  };

  const S = {
    open: false,
    data: null,
    prices: null,
    mode: 'pvp',
    tab: 'items',
    q: '',
    cats: new Set(),
    selected: null,
    limit: 240,
    sort: { key: 'pv', dir: -1 },
    craftStation: '',
    profitStation: '',
    refreshTimer: null,
    history: []
  };

  const iconCache = new Map();
  const pendingIcons = new Set();

  function itemIcon(id) {
    if (iconCache.has(id)) return iconCache.get(id);
    if (!pendingIcons.has(id)) {
      pendingIcons.add(id);
      window.api.standIcon(id).then((url) => {
        iconCache.set(id, url || null);
        pendingIcons.delete(id);
        document.querySelectorAll('img[data-icon="' + id + '"]').forEach((img) => {
          if (url) img.src = url;
          else img.style.visibility = 'hidden';
        });
      }).catch(() => pendingIcons.delete(id));
    }
    return null;
  }

  function mkIcon(id, size) {
    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    img.dataset.icon = id;
    if (size) { img.style.width = size + 'px'; img.style.height = size + 'px'; }
    const cached = iconCache.get(id);
    if (cached) img.src = cached;
    else { img.src = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='; itemIcon(id); }
    return img;
  }

  // ---------- цены ----------
  function priceRow(id) {
    const it = S.data && S.data.items[id];
    if (!it) return [null, null, null, null, null];
    const live = S.prices && S.prices[S.mode] && S.prices[S.mode][id];
    if (S.mode === 'pve') {
      const avg = (live && live[0]) || it.pe || null;
      const low = (live && live[1]) || it.pelo || null;
      return [avg, low, null, (live && live[2]) || null, null];
    }
    const avg = (live && live[0]) || it.pv || null;
    const low = (live && live[1]) || it.pvlo || null;
    const high = (live && live[2]) || it.pvhi || null;
    const chg = live && live[3] != null ? live[3] : it.chg;
    const offers = live && live[4] != null ? live[4] : it.of;
    return [avg, low, high, chg, offers];
  }

  function itemPrice(id) {
    const r = priceRow(id);
    return r[0] != null ? r[0] : (r[1] != null ? r[1] : null);
  }

  function pvePrice(id) {
    const live = S.prices && S.prices.pve && S.prices.pve[id];
    const it = S.data && S.data.items[id];
    return (live && live[0]) || (it && it.pe) || null;
  }

  function craftCost(ing) {
    let sum = 0;
    for (const [id, cnt] of ing) {
      const p = itemPrice(id);
      if (p == null) return null;
      sum += p * cnt;
    }
    return sum;
  }

  function craftProfit(c) {
    const cost = craftCost(c[4]);
    const outP = itemPrice(c[5][0]);
    if (cost == null || outP == null) return null;
    const out = outP * c[5][1];
    return { cost, out, profit: out - cost, roi: cost > 0 ? (out - cost) / cost * 100 : null, perHour: c[3] ? (out - cost) / (c[3] / 3600) : null };
  }

  function traderName(tid) {
    return (S.data.traders && S.data.traders[tid]) || tid;
  }
  const itemName = (id) => (S.data.items[id] && S.data.items[id].n) || id;
  const itemShort = (id) => (S.data.items[id] && S.data.items[id].s) || itemName(id);
  const mapName = (k) => (S.data.mapNames && S.data.mapNames[k]) || (S.data.extraNames && S.data.extraNames[k]) || k;

  // ---------- открытие/закрытие раздела ----------
  async function open() {
    if (!$('stand').hidden) return;
    $('stand').hidden = false;
    S.open = true;
    if (!S.data) {
      $('standMain').innerHTML = '<div class="stand-empty">Загрузка данных…</div>';
      try {
        const d = await window.api.standLoad();
        if (d && d.error) {
          $('standMain').innerHTML = '<div class="stand-empty">Не удалось загрузить данные: ' + d.error + '</div>';
          return;
        }
        S.data = d;
        if (d.prices) S.prices = d.prices;
        buildCatChips();
        restoreState();
        render();
        paintUpdated();
        if (!d.prices) refreshPrices(false);
      } catch (e) {
        $('standMain').innerHTML = '<div class="stand-empty">Ошибка загрузки: ' + e.message + '</div>';
      }
    } else {
      render();
    }
    scheduleAutoRefresh();
  }

  function close() {
    if (!$('standItem').hidden) { closeItem(); return; }
    $('stand').hidden = true;
    S.open = false;
    if (S.refreshTimer) { clearInterval(S.refreshTimer); S.refreshTimer = null; }
  }

  function restoreState() {
    try {
      const raw = localStorage.getItem('tme.stand');
      if (raw) {
        const st = JSON.parse(raw);
        if (st.mode === 'pve' || st.mode === 'pvp') S.mode = st.mode;
        if (['items', 'prices', 'crafts', 'profit'].includes(st.tab)) S.tab = st.tab;
      }
    } catch {}
    document.querySelectorAll('#standMode button').forEach((b) => b.classList.toggle('on', b.dataset.mode === S.mode));
    document.querySelectorAll('.stand-tab').forEach((b) => b.classList.toggle('is-active', b.dataset.stab === S.tab));
  }

  function saveState() {
    try { localStorage.setItem('tme.stand', JSON.stringify({ mode: S.mode, tab: S.tab })); } catch {}
  }

  // ---------- фильтры ----------
  function buildCatChips() {
    const counts = new Map();
    for (const it of Object.values(S.data.items)) {
      for (const c of it.c || []) counts.set(c, (counts.get(c) || 0) + 1);
    }
    const list = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 18);
    const box = $('standFilters');
    box.innerHTML = '';
    for (const [name, n] of list) {
      const b = el('button', 'stand-chip', name + ' · ' + n);
      b.onclick = () => {
        if (S.cats.has(name)) S.cats.delete(name); else S.cats.add(name);
        b.classList.toggle('on', S.cats.has(name));
        S.limit = 240;
        render();
      };
      box.appendChild(b);
    }
  }

  function filteredItems() {
    const q = S.q.trim().toLowerCase();
    const out = [];
    for (const [id, it] of Object.entries(S.data.items)) {
      if (S.cats.size) {
        let ok = false;
        for (const c of it.c || []) if (S.cats.has(c)) { ok = true; break; }
        if (!ok) continue;
      }
      if (q) {
        const hay = (it.n + ' ' + it.s + ' ' + (it.c || []).join(' ')).toLowerCase();
        if (!hay.includes(q)) continue;
      }
      out.push([id, it]);
    }
    return out;
  }

  // ---------- рендер разделов ----------
  function render() {
    const main = $('standMain');
    main.scrollTop = 0;
    if (!S.data) return;
    if (S.tab === 'items') renderItems(main);
    else if (S.tab === 'prices') renderPrices(main);
    else if (S.tab === 'crafts') renderCrafts(main);
    else renderProfit(main);
    $('standCount').textContent = 'всего предметов: ' + Object.keys(S.data.items).length;
  }

  function sortValue(id, it, key) {
    if (key === 'name') return it.n;
    if (key === 'chg') return priceRow(id)[3];
    if (key === 'offers') return priceRow(id)[4];
    return itemPrice(id);
  }

  function itemSorter(a, b) {
    const [key, dir] = [S.sort.key, S.sort.dir];
    const av = sortValue(a[0], a[1], key);
    const bv = sortValue(b[0], b[1], key);
    if (key === 'name') return String(av).localeCompare(String(bv), 'ru') * dir;
    const an = av == null ? -Infinity : av;
    const bn = bv == null ? -Infinity : bv;
    return (an - bn) * dir;
  }

  function renderItems(main) {
    main.innerHTML = '';
    const list = filteredItems();
    list.sort(itemSorter);
    const shown = list.slice(0, S.limit);

    const grid = el('div', 'igrid');
    for (const [id, it] of shown) grid.appendChild(itemCard(id, it));
    main.appendChild(grid);

    if (!list.length) { main.appendChild(el('div', 'stand-empty', 'Ничего не найдено')); return; }
    if (list.length > shown.length) {
      const more = el('button', 'btn stand-more', 'Показать ещё (' + (list.length - shown.length) + ')');
      more.onclick = () => { S.limit += 240; render(); };
      main.appendChild(more);
    }
  }

  function itemCard(id, it) {
    const card = el('div', 'icard');
    card.dataset.id = id;
    const imgBox = el('div', 'icard-img');
    imgBox.appendChild(mkIcon(id));
    card.appendChild(imgBox);
    card.appendChild(el('div', 'icard-name', it.n));
    card.appendChild(el('div', 'icard-sub', (it.c && it.c[0]) || (it.t && it.t[0]) || ''));

    const pr = el('div', 'icard-price');
    const price = itemPrice(id);
    pr.appendChild(el('b', '', price == null ? '—' : fmt(price) + ' ₽'));
    const row = priceRow(id);
    if (row[3] != null) pr.appendChild(el('i', row[3] >= 0 ? 'chg-up' : 'chg-dn', (row[3] >= 0 ? '+' : '') + fmt1(row[3]) + '%'));
    card.appendChild(pr);

    card.onclick = () => openItem(id, true);
    return card;
  }

  // ---------- таблица цен ----------
  function renderPrices(main) {
    main.innerHTML = '';
    const list = filteredItems();
    list.sort(itemSorter);
    const shown = list.slice(0, Math.max(S.limit, 300));

    const table = el('table', 'ptable');
    const cols = [
      ['name', 'Предмет', ''],
      ['pv', 'Средняя 24ч', 'num'],
      ['low', 'Нижняя', 'num'],
      ['high', 'Верхняя', 'num'],
      ['chg', 'Изм. 48ч', 'num'],
      ['offers', 'Лотов', 'num']
    ];
    const thead = el('thead');
    const tr = el('tr');
    for (const [key, label, cls] of cols) {
      const th = el('th', cls, label + (S.sort.key === key ? (S.sort.dir < 0 ? ' ↓' : ' ↑') : ''));
      th.onclick = () => {
        if (S.sort.key === key) S.sort.dir = -S.sort.dir;
        else { S.sort.key = key; S.sort.dir = key === 'name' ? 1 : -1; }
        renderPrices(main);
      };
      tr.appendChild(th);
    }
    thead.appendChild(tr);
    table.appendChild(thead);

    const tbody = el('tbody');
    for (const [id, it] of shown) {
      const r = priceRow(id);
      const row = el('tr');
      const tdName = el('td');
      const nm = el('div', 'pname');
      nm.appendChild(mkIcon(id, 34));
      const span = el('span', '', it.n);
      span.title = it.n;
      nm.appendChild(span);
      tdName.appendChild(nm);
      tdName.style.cursor = 'pointer';
      tdName.onclick = () => openItem(id, true);
      row.appendChild(tdName);
      const cell = (val, cls) => { row.appendChild(el('td', cls, val)); };
      cell(r[0] == null ? '—' : fmt(r[0]), 'num price-main');
      cell(r[1] == null ? '—' : fmt(r[1]), 'num');
      cell(r[2] == null ? '—' : fmt(r[2]), 'num');
      row.appendChild(el('td', 'num ' + (r[3] == null ? '' : r[3] >= 0 ? 'chg-up' : 'chg-dn'), r[3] == null ? '—' : (r[3] >= 0 ? '+' : '') + fmt1(r[3]) + '%'));
      cell(r[4] == null ? '—' : fmt(r[4]), 'num');
      tbody.appendChild(row);
    }
    table.appendChild(tbody);
    main.appendChild(table);

    if (list.length > shown.length) {
      const more = el('button', 'btn stand-more', 'Показать ещё (' + (list.length - shown.length) + ')');
      more.onclick = () => { S.limit += 300; renderPrices(main); };
      main.appendChild(more);
    }
  }

  // ---------- рецепты ----------
  function stationList() {
    const ids = new Set(S.data.crafts.map((c) => c[1]));
    return [...ids].map((id) => [id, (S.data.craftStations && S.data.craftStations[id]) || (S.data.stations && S.data.stations[id]) || id]);
  }

  function stationChips(active, onPick) {
    const wrap = el('div', 'stand-filters');
    wrap.style.marginBottom = '12px';
    const all = el('button', 'stand-chip' + (active ? '' : ' on'), 'Все станции');
    all.onclick = () => onPick('');
    wrap.appendChild(all);
    for (const [id, name] of stationList()) {
      const b = el('button', 'stand-chip' + (active === id ? ' on' : ''), name);
      b.onclick = () => onPick(id);
      wrap.appendChild(b);
    }
    return wrap;
  }

  function renderCrafts(main) {
    main.innerHTML = '';
    main.appendChild(stationChips(S.craftStation, (id) => { S.craftStation = id; renderCrafts(main); }));

    const list = S.data.crafts.filter((c) => !S.craftStation || c[1] === S.craftStation);
    const grid = el('div', 'crafts-grid');
    for (const c of list) grid.appendChild(craftCard(c));
    main.appendChild(grid);
    if (!list.length) main.appendChild(el('div', 'stand-empty', 'Нет рецептов'));
  }

  function craftCard(c) {
    const card = el('div', 'craft-card');
    const top = el('div', 'craft-top');
    top.appendChild(el('div', 'craft-station', (S.data.craftStations && S.data.craftStations[c[1]]) || c[1]));
    top.appendChild(el('div', 'craft-time', 'LL' + c[2] + ' · ' + dur(c[3])));
    card.appendChild(top);

    // «Нужно» — ингредиенты и их суммарная стоимость
    const need = el('div', 'craft-block need');
    const needHead = el('div', 'craft-label');
    needHead.appendChild(el('span', '', 'Нужно'));
    const cost = craftCost(c[4]);
    needHead.appendChild(el('b', '', cost == null ? 'цена неизвестна' : fmt(cost) + ' ₽'));
    need.appendChild(needHead);
    for (const [iid, cnt] of c[4]) need.appendChild(craftLine(iid, cnt));
    card.appendChild(need);

    card.appendChild(el('div', 'craft-arrow', '↓'));

    // «Получается» — результат крафта, отдельным выделенным блоком
    const prod = c[5];
    const outBlock = el('div', 'craft-block out');
    const outHead = el('div', 'craft-label');
    outHead.appendChild(el('span', '', 'Получается'));
    const outPrice = itemPrice(prod[0]);
    outHead.appendChild(el('b', '', outPrice == null ? 'цена неизвестна' : fmt(outPrice * prod[1]) + ' ₽'));
    outBlock.appendChild(outHead);
    outBlock.appendChild(craftLine(prod[0], prod[1]));
    card.appendChild(outBlock);

    const p = craftProfit(c);
    const pr = el('div', 'craft-profit');
    if (!p) {
      pr.appendChild(el('span', '', 'Прибыль:'));
      const b = el('b', '', 'нет цен');
      b.title = 'У одного из ингредиентов или у результата нет цены на барахолке';
      pr.appendChild(b);
    } else {
      pr.appendChild(el('span', '', p.profit >= 0 ? 'Прибыль:' : 'Убыток:'));
      pr.appendChild(el('b', p.profit >= 0 ? 'chg-up' : 'chg-dn',
        (p.profit >= 0 ? '+' : '') + fmt(p.profit) + ' ₽' + (p.roi != null ? ' · ' + fmt1(p.roi) + '%' : '')));
      if (p.perHour != null) pr.appendChild(el('span', 'craft-perhour', fmt(p.perHour) + ' ₽/час'));
    }
    card.appendChild(pr);
    return card;
  }

  function craftLine(iid, cnt) {
    const line = el('div', 'craft-line');
    line.appendChild(mkIcon(iid, 30));
    line.appendChild(el('span', 'nm', itemName(iid)));
    line.appendChild(el('span', 'qt', '×' + cnt));
    const p = itemPrice(iid);
    line.appendChild(el('span', 'pr', p == null ? '—' : fmt(p * cnt) + ' ₽'));
    line.onclick = (e) => { e.stopPropagation(); openItem(iid, true); };
    return line;
  }

  // ---------- окупаемость ----------
  function renderProfit(main) {
    main.innerHTML = '';
    main.appendChild(stationChips(S.profitStation, (id) => { S.profitStation = id; renderProfit(main); }));

    const rows = [];
    for (const c of S.data.crafts) {
      if (S.profitStation && c[1] !== S.profitStation) continue;
      const p = craftProfit(c);
      if (p) rows.push({ c, p });
    }
    rows.sort((a, b) => b.p.profit - a.p.profit);

    const table = el('table', 'ptable');
    const thead = el('thead');
    const tr = el('tr');
    for (const [label, cls] of [['Рецепт', ''], ['Станция', ''], ['Себестоимость', 'num'], ['Выход', 'num'], ['Прибыль', 'num'], ['ROI', 'num'], ['В час', 'num']]) {
      tr.appendChild(el('th', cls, label));
    }
    thead.appendChild(tr);
    table.appendChild(thead);
    const tbody = el('tbody');
    for (const { c, p } of rows) {
      const row = el('tr');
      const td = el('td');
      const nm = el('div', 'pname');
      nm.appendChild(mkIcon(c[5][0], 30));
      const span = el('span', '', itemName(c[5][0]) + ' ×' + c[5][1]);
      span.title = span.textContent;
      nm.appendChild(span);
      td.appendChild(nm);
      td.style.cursor = 'pointer';
      td.onclick = () => openItem(c[5][0], true);
      row.appendChild(td);
      row.appendChild(el('td', '', (S.data.craftStations && S.data.craftStations[c[1]]) || c[1]));
      row.appendChild(el('td', 'num', fmt(p.cost) + ' ₽'));
      row.appendChild(el('td', 'num', fmt(p.out) + ' ₽'));
      row.appendChild(el('td', 'num ' + (p.profit >= 0 ? 'chg-up' : 'chg-dn'), (p.profit >= 0 ? '+' : '') + fmt(p.profit) + ' ₽'));
      row.appendChild(el('td', 'num', p.roi == null ? '—' : fmt1(p.roi) + '%'));
      row.appendChild(el('td', 'num', p.perHour == null ? '—' : fmt(p.perHour) + ' ₽'));
      tbody.appendChild(row);
    }
    table.appendChild(tbody);
    main.appendChild(table);
    main.appendChild(el('div', 'dt-note', 'Прибыль = средняя цена выхода минус сумма средних цен ингредиентов в выбранном режиме. Цены обновляются из открытых дампов tarkov.dev автоматически.'));
  }

  // ---------- полноэкранная карточка предмета ----------
  function ensureItemPage() {
    let page = $('standItem');
    if (page) return page;
    page = el('div', 'ipage');
    page.id = 'standItem';
    page.hidden = true;
    page.innerHTML = '<div class="ipage-wrap"><div class="ipage-scroll" id="ipageScroll"></div></div>';
    $('stand').appendChild(page);
    page.addEventListener('click', (e) => { if (e.target === page) closeItem(); });
    return page;
  }

  function openItem(id, push) {
    if (!S.data.items[id]) return;
    if (push !== false) S.history.push(id);
    else if (S.history[S.history.length - 1] !== id) S.history.push(id);
    S.selected = id;
    const page = ensureItemPage();
    page.hidden = false;
    renderItemPage(id);
    $('ipageScroll').scrollTop = 0;
  }

  // Закрывает и карточку, и сам раздел: иначе карта остаётся под оверлеем.
  function hideAll() {
    const page = $('standItem');
    if (page) page.hidden = true;
    $('stand').hidden = true;
    S.open = false;
    S.selected = null;
    S.history = [];
    if (S.refreshTimer) { clearInterval(S.refreshTimer); S.refreshTimer = null; }
  }

  const appMapId = (key) => (S.data && S.data.mapIds && S.data.mapIds[key]) || key;

  function openMap(mapKey, itemId, kind, name) {
    hideAll();
    const id = appMapId(mapKey);
    // Без requestAnimationFrame: в скрытом или перекрытом окне кадр может не
    // прийти, и переход молча не выполнялся.
    if (itemId && window.showItemOnMap) window.showItemOnMap(id, itemId, kind || 'loose', name || '');
    else if (window.selectMapById) window.selectMapById(id);
  }

  function closeItem() {
    const page = $('standItem');
    if (page) page.hidden = true;
    S.selected = null;
    S.history = [];
  }

  function backItem() {
    if (S.history.length > 1) {
      S.history.pop();
      const prev = S.history[S.history.length - 1];
      S.selected = prev;
      renderItemPage(prev);
      $('ipageScroll').scrollTop = 0;
    } else closeItem();
  }

  function renderItemPage(id) {
    const it = S.data.items[id];
    const box = $('ipageScroll');
    box.innerHTML = '';

    const head = el('div', 'ipage-head');
    const back = el('button', 'btn ghost small', '← Назад');
    back.onclick = backItem;
    head.appendChild(back);
    const crumb = el('div', 'ipage-crumb', (it.c || []).slice(0, 2).join(' · '));
    head.appendChild(crumb);
    const spacer = el('div');
    spacer.style.flex = '1';
    head.appendChild(spacer);
    const closeBtn = el('button', 'btn ghost small', 'Закрыть');
    closeBtn.onclick = closeItem;
    head.appendChild(closeBtn);
    box.appendChild(head);

    const hero = el('div', 'ipage-hero');
    const art = el('div', 'ipage-art');
    art.appendChild(mkIcon(id));
    hero.appendChild(art);

    const info = el('div', 'ipage-info');
    const cats = el('div', 'ipage-cats');
    for (const c of it.c || []) cats.appendChild(el('span', 'dt-tag', c));
    if (it.sz) cats.appendChild(el('span', 'dt-tag', it.sz + ' клеток'));
    if (it.w != null) cats.appendChild(el('span', 'dt-tag', fmt1(it.w) + ' кг'));
    if (it.sc != null) cats.appendChild(el('span', 'dt-tag', 'стопка до ' + it.sc));
    info.appendChild(cats);
    info.appendChild(el('h2', 'ipage-name', it.n));
    if (it.s) info.appendChild(el('div', 'ipage-short', it.s));

    const [avg, low, high, chg, offers] = priceRow(id);
    const pr = el('div', 'ipage-prices');
    const tile = (label, val, cls) => {
      const d = el('div', 'ipage-tile ' + (cls || ''));
      d.appendChild(el('span', '', label));
      d.appendChild(el('b', '', val == null ? '—' : fmt(val) + ' ₽'));
      return d;
    };
    pr.appendChild(tile('PVP · средняя 24ч', S.mode === 'pvp' ? avg : (it.pv != null ? it.pv : null), S.mode === 'pvp' ? 'hot' : ''));
    pr.appendChild(tile('PVE · средняя 24ч', pvePrice(id), S.mode === 'pve' ? 'hot pve' : 'pve'));
    pr.appendChild(tile('Нижняя 24ч', low));
    pr.appendChild(tile('Верхняя 24ч', high));
    const chTile = el('div', 'ipage-tile');
    chTile.appendChild(el('span', '', 'Изм. 48ч'));
    chTile.appendChild(el('b', chg == null ? '' : chg >= 0 ? 'chg-up' : 'chg-dn', chg == null ? '—' : (chg >= 0 ? '+' : '') + fmt1(chg) + '%'));
    pr.appendChild(chTile);
    pr.appendChild(tile('База', it.base));
    info.appendChild(pr);
    if (offers != null && offers <= 2) {
      info.appendChild(el('div', 'dt-note', 'Мало лотов (' + offers + ') — цена нерепрезентативна.'));
    }

    const actions = el('div', 'dt-actions');
    if (it.wk) {
      const wiki = el('button', 'btn small', 'Открыть вики');
      wiki.onclick = () => window.api.openExternal(it.wk);
      actions.appendChild(wiki);
    }
    const copy = el('button', 'btn ghost small', 'Копировать название');
    copy.onclick = () => navigator.clipboard && navigator.clipboard.writeText(it.n);
    actions.appendChild(copy);
    const toMap = el('button', 'btn ghost small', 'Показать на карте');
    const findMaps = findList(id);
    toMap.disabled = !findMaps.length;
    toMap.title = findMaps.length ? 'Открыть карту, где встречается предмет' : 'Для этого предмета нет точек на картах';
    toMap.onclick = () => openMap(findMaps[0].key, id, findMaps[0].kind, it.n);
    actions.appendChild(toMap);
    info.appendChild(actions);
    hero.appendChild(info);
    box.appendChild(hero);

    const cols = el('div', 'ipage-cols');

    if (it.d) {
      cols.appendChild(section('Описание', [el('div', 'dt-desc', it.d)]));
    }

    // торговцы
    if ((it.buy && it.buy.length) || (it.sell && it.sell.length)) {
      const nodes = [];
      if (it.buy && it.buy.length) {
        nodes.push(el('div', 'ipage-h5', 'Купить у торговцев'));
        for (const [tid, price, lvl] of it.buy) {
          nodes.push(row([el('span', 'nm', traderName(tid) + (lvl ? ' · LL' + lvl : '')), el('span', 'v', fmt(price) + ' ₽')]));
        }
      }
      if (it.sell && it.sell.length) {
        nodes.push(el('div', 'ipage-h5', 'Продать выгоднее всего'));
        for (const [tid, price] of it.sell) {
          nodes.push(row([el('span', 'nm', traderName(tid)), el('span', 'v', fmt(price) + ' ₽')]));
        }
      }
      cols.appendChild(section('Торговцы', nodes));
    }

    // где найти: собственные точки контейнеров на картах + свободный лут
    const containers = Object.entries(S.data.containers[id] || {}).sort((a, b) => b[1] - a[1]);
    const loose = Object.entries(S.data.loose[id] || {}).sort((a, b) => b[1] - a[1]);

    if (containers.length || loose.length) {
      const nodes = [];
      if (containers.length) {
        nodes.push(el('div', 'ipage-h5', 'Точки контейнеров на картах'));
        for (const [mapKey, cnt] of containers) {
          nodes.push(row([
            el('span', 'nm', mapName(mapKey)),
            el('span', 'v', cnt + ' шт.'),
            mapLink('На карту', mapKey, 'container', id)
          ]));
        }
      }
      if (loose.length) {
        nodes.push(el('div', 'ipage-h5', 'Свободный лут на картах'));
        for (const [mapKey, cnt] of loose) {
          nodes.push(row([
            el('span', 'nm', mapName(mapKey)),
            el('span', 'v', cnt + ' точек'),
            mapLink('На карту', mapKey, 'loose', id)
          ]));
        }
      }
      cols.appendChild(section('Где искать в рейде', nodes));
    }

    // крафты
    const useList = S.data.craftUse[id] || [];
    if (useList.length) {
      const nodes = [];
      const craftsById = new Map(S.data.crafts.map((c) => [c[0], c]));
      for (const [cid, role] of useList) {
        const c = craftsById.get(cid);
        if (!c) continue;
        const pr2 = craftProfit(c);
        nodes.push(row([
          mkIcon(c[5][0], 26),
          el('span', 'nm', itemName(c[5][0]) + ' ×' + c[5][1]),
          el('span', 'v', role === 'out' ? 'получается' : 'нужен в рецепт'),
          el('span', 'v ' + (pr2 && pr2.profit >= 0 ? 'chg-up' : ''), pr2 ? (pr2.profit >= 0 ? '+' : '') + fmt(pr2.profit) + ' ₽' : '')
        ], () => openItem(c[5][0])));
      }
      cols.appendChild(section('Крафты · ' + useList.length, nodes, true));
    }

    // обмены
    const barUse = S.data.barterUse[id] || [];
    if (barUse.length) {
      const nodes = [];
      const barsById = new Map(S.data.barters.map((x) => [x[0], x]));
      for (const [bid, role] of barUse) {
        const bar = barsById.get(bid);
        if (!bar) continue;
        const other = role === 'get' ? bar[4] : [bar[5]];
        nodes.push(row([
          el('span', 'nm', traderName(bar[1]) + ' · ' + (role === 'get' ? 'получается' : 'нужен')),
          el('span', 'v', other.map(([iid, c2]) => c2 + '× ' + itemShort(iid)).join(', '))
        ], () => openItem(other[0][0])));
      }
      cols.appendChild(section('Обмены у торговцев', nodes, true));
    }

    // задания
    const tuse = S.data.tasks[id] || [];
    if (tuse.length) {
      const uniq = new Map();
      for (const rec of tuse) {
        const key = rec[0] + ':' + rec[1] + ':' + rec[2] + ':' + rec[4];
        if (!uniq.has(key)) uniq.set(key, rec);
      }
      const nodes = [];
      let shownTasks = 0;
      for (const [tid, count, alts, optional, type] of uniq.values()) {
        if (shownTasks >= 40) break;
        shownTasks++;
        const badges = [];
        badges.push(el('span', 'v', (TASK_TYPES[type] || 'Требуется') + ' ×' + count));
        if (alts > 1) badges.push(el('span', 'ipage-badge', 'любой из ' + alts));
        if (optional) badges.push(el('span', 'ipage-badge opt', 'необязательно'));
        nodes.push(row([el('span', 'nm', S.data.taskNames[tid] || tid), ...badges]));
      }
      if (uniq.size > shownTasks) nodes.push(el('div', 'dt-note', 'и ещё ' + (uniq.size - shownTasks) + ' заданий'));
      cols.appendChild(section('Задания · ' + uniq.size, nodes, true));
    }

    // убежище
    const huse = S.data.hideoutUse[id] || [];
    if (huse.length) {
      const byStation = new Map();
      for (const [sid, cnt] of huse) byStation.set(sid, (byStation.get(sid) || 0) + cnt);
      const nodes = [];
      for (const [sid, cnt] of byStation) {
        nodes.push(row([el('span', 'nm', (S.data.stations && S.data.stations[sid]) || sid), el('span', 'v', '×' + cnt)]));
      }
      cols.appendChild(section('Убежище', nodes));
    }

    box.appendChild(cols);
    box.appendChild(el('div', 'dt-note', 'Источник данных: tarkov.dev (предметы, цены PVP/PVE, крафты, бартеры, задания, карты).'));
  }

  function section(title, nodes, scrollable) {
    const s = el('section', 'ipage-sec');
    s.appendChild(el('h4', '', title));
    const list = el('div', 'dt-list' + (scrollable ? ' scroll' : ''));
    for (const n of nodes) list.appendChild(n);
    s.appendChild(list);
    return s;
  }

  function row(children, onclick) {
    const r = el('div', 'dt-row' + (onclick ? ' link' : ''));
    for (const c of children) { if (c) r.appendChild(c); }
    if (onclick) r.onclick = onclick;
    return r;
  }

  function mapLink(text, mapKey, kind, itemId) {
    // Карты-варианты (ночь, 21+, тёмная лаборатория) не имеют своей карты в
    // приложении, но имеют mapIds → базовую карту, поэтому ссылка тоже нужна.
    const known = (S.data.mapNames && S.data.mapNames[mapKey]) || (S.data.mapIds && S.data.mapIds[mapKey]);
    if (!known) return null;
    const b = el('button', 'btn ghost small ipage-maplink', text);
    b.onclick = (e) => {
      e.stopPropagation();
      openMap(mapKey, itemId, kind, itemName(itemId));
    };
    return b;
  }

  function findList(id) {
    const loose = Object.entries(S.data.loose[id] || {})
      .map(([k, v]) => ({ key: k, n: v, kind: 'loose' }))
      .sort((a, b) => b.n - a.n);
    const cont = Object.entries(S.data.containers[id] || {})
      .filter(([k]) => !loose.some((x) => x.key === k))
      .map(([k, v]) => ({ key: k, n: v, kind: 'container' }))
      .sort((a, b) => b.n - a.n);
    return [...loose, ...cont];
  }

  // ---------- цены: отображение и обновление ----------
  function paintUpdated() {
    const box = $('standUpdated');
    if (!S.prices || !S.prices.at) { box.textContent = 'цены: загрузка…'; box.classList.remove('live'); return; }
    const d = new Date(S.prices.at);
    box.textContent = 'цены: ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) + ' · ' + (S.mode === 'pve' ? 'PVE' : 'PVP');
    box.classList.add('live');
  }

  async function refreshPrices(force) {
    const box = $('standUpdated');
    box.textContent = 'обновление цен…';
    box.classList.remove('live');
    try {
      const p = await window.api.standPrices(!!force);
      if (p && !p.error) {
        S.prices = p;
        paintUpdated();
        if (S.open) render();
        if (S.selected) renderItemPage(S.selected);
      } else {
        box.textContent = 'цены: ' + ((p && p.error) || 'ошибка') + (S.prices && S.prices.at ? ' · кэш' : '');
      }
    } catch (e) {
      box.textContent = 'цены: ошибка сети';
    }
  }

  function scheduleAutoRefresh() {
    if (S.refreshTimer) clearInterval(S.refreshTimer);
    // main-процесс обновляет дампы раз в 10 минут; здесь обновляем отображение.
    S.refreshTimer = setInterval(() => { if (S.open) refreshPrices(false); }, 3 * 60 * 1000);
  }

  // ---------- события ----------
  function hook() {
    const btn = $('btnStand');
    if (btn) btn.onclick = open;
    $('standClose').onclick = close;
    document.querySelectorAll('.stand-tab').forEach((t) => {
      t.onclick = () => {
        S.tab = t.dataset.stab;
        document.querySelectorAll('.stand-tab').forEach((x) => x.classList.toggle('is-active', x === t));
        saveState();
        render();
      };
    });
    document.querySelectorAll('#standMode button').forEach((b) => {
      b.onclick = () => {
        S.mode = b.dataset.mode;
        document.querySelectorAll('#standMode button').forEach((x) => x.classList.toggle('on', x === b));
        saveState();
        paintUpdated();
        render();
        if (S.selected) renderItemPage(S.selected);
      };
    });
    $('standRefresh').onclick = () => refreshPrices(true);
    let tmr = null;
    $('standSearch').oninput = (e) => {
      clearTimeout(tmr);
      tmr = setTimeout(() => {
        S.q = e.target.value;
        S.limit = 240;
        render();
      }, 180);
    };
    document.addEventListener('keydown', (e) => {
      if (!S.open) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (!$('standItem').hidden) closeItem();
        else if (!$('standDetail').hidden) $('standDetail').hidden = true;
        else close();
      }
      if (e.key.toLowerCase() === 'f' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        $('standSearch').focus();
      }
    });
  }

  document.addEventListener('DOMContentLoaded', hook);
  if (document.readyState !== 'loading') hook();
})();
