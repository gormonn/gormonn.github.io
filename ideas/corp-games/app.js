import { games, formats } from './games.js?v=4';

const $ = selector => document.querySelector(selector);
const icon = name => `<svg class="icon" aria-hidden="true"><use href="icons.svg#${name}"/></svg>`;
const labels = { title: 'Игра', difficulty: 'Сложность', cost: 'Стоимость', types: 'Тип результата' };
const sections = { all: 'Все игры', heart: 'Избранное', trash: 'Удалённые' };
const descriptions = {
  difficulty: [
    'Достаточно общего чата',
    'Раздать роли или собрать ответы',
    'Согласовать шаблон или несколько этапов',
    'Подготовить материалы и смонтировать результат',
    'Точно совместить фрагменты или дорожки',
  ],
  cost: [
    'Только текст',
    'Одна картинка на всех',
    'Несколько картинок или одна аудиозапись',
    'Много картинок, несколько песен или один ролик',
    'Серия видеогенераций',
  ],
};
const pickRanks = new Map(
  games.filter(game => game.authorPick).map((game, index) => [game.id, index + 1])
);
const storageKey = 'corp-games:marks:v1';
const filters = { difficulty: new Set(), cost: new Set(), types: new Set() };
let view = 'all';
let order = null;
let toastTimer;
let exportFormat = 'prompt';
let { favorites, deleted } = readMarks();

function readMarks() {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) || '{}');
    const known = ids => new Set(games.filter(game => ids?.includes(game.id)).map(game => game.id));
    return { favorites: known(data.favorites), deleted: known(data.deleted) };
  } catch {
    $('#storage-warning').hidden = false;
    return { favorites: new Set(), deleted: new Set() };
  }
}

function saveMarks() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ favorites: [...favorites], deleted: [...deleted] }));
  } catch {
    $('#storage-warning').hidden = false;
  }
}

function inSection(game, key) {
  if (key === 'trash') return deleted.has(game.id);
  return !deleted.has(game.id) && (key === 'all' || favorites.has(game.id));
}

function matches(game) {
  return Object.entries(filters).every(([key, values]) =>
    !values.size || [game[key]].flat().some(value => values.has(String(value)))
  );
}

function score(key, value) {
  return `<span class="meter ${key}" aria-label="${labels[key]} — ${value} из 5" role="img">
    <strong>${value}</strong><span class="dots">${'<i></i>'.repeat(value)}${'<i class="off"></i>'.repeat(5 - value)}</span>
  </span>`;
}

function tag(type) {
  return `<span class="tag ${type}">${icon(type)}${formats[type]}</span>`;
}

function row(game) {
  const { id, title, description, types, difficulty, cost, twist } = game;
  const rank = pickRanks.get(id);
  const liked = favorites.has(id);
  const mark = liked ? 'Убрать из избранного' : 'В избранное';
  const actions = view === 'trash'
    ? `<button class="restore" data-action="restore" aria-label="Восстановить «${title}»">${icon('undo')}<span>Вернуть</span></button>`
    : `<button class="circle like" data-action="like" aria-pressed="${liked}" aria-label="${mark} — ${title}" title="${mark}">${icon('heart')}</button>
       <button class="circle remove" data-action="delete" aria-label="Удалить «${title}»" title="Удалить">${icon('trash')}</button>`;
  return `<tr data-id="${id}">
    <td class="game">
      <svg class="drawing" aria-hidden="true" viewBox="0 0 64 64"><use href="drawings.svg#${id}"/></svg>
      <div>
        <div class="game-title">
          <h2>${title}</h2>
          ${rank ? `<span class="author-pick">Мой выбор #${rank}</span>` : ''}
        </div>
        <p>${description}</p>
        ${twist ? `<details class="twist"><summary>Со шпионом ${icon('down')}</summary><p>${twist}</p></details>` : ''}
      </div>
    </td>
    <td class="kinds">${types.map(tag).join('')}</td>
    <td class="rating"><span>Сложность</span>${score('difficulty', difficulty)}</td>
    <td class="rating"><span>Стоимость</span>${score('cost', cost)}</td>
    <td class="actions"><div>${actions}</div></td>
  </tr>`;
}

function render() {
  const section = games.filter(game => inSection(game, view));
  const list = section.filter(matches);
  const active = Object.values(filters).some(values => values.size);
  const expanded = $('.twist')?.open;
  if (order) {
    const { key, direction } = order;
    list.sort((a, b) => direction * (key === 'title' ? a.title.localeCompare(b.title, 'ru') : a[key] - b[key]));
  }
  $('tbody').innerHTML = list.map(row).join('');
  if (expanded && $('.twist')) $('.twist').open = true;
  $('table').hidden = !list.length;
  $('#empty').hidden = !!list.length;
  if (!list.length) {
    const noMatches = section.length > 0;
    $('#empty h2').textContent = noMatches ? 'Нет совпадений' : {
      all: 'Все игры в удалённых', heart: 'В избранном пока пусто', trash: 'Удалённых игр нет',
    }[view];
    $('#empty p').textContent = noMatches ? 'Попробуйте другие значения фильтров.' : {
      all: 'Оттуда можно вернуть любую игру.', heart: 'Нажмите на сердечко рядом с игрой, чтобы сохранить её здесь.',
      trash: 'Здесь появятся игры, которые вы уберёте из списка.',
    }[view];
    $('#empty button').textContent = noMatches ? 'Сбросить фильтры' : view === 'all' ? 'Открыть удалённые' : 'Все игры';
    $('#empty button').onclick = () => {
      if (!noMatches) view = view === 'all' ? 'trash' : 'all';
      resetFilters();
    };
  }
  for (const key of Object.keys(sections)) {
    const button = $(`[data-view="${key}"]`);
    button.setAttribute('aria-pressed', view === key);
    button.querySelector('b').textContent = games.filter(game => inSection(game, key)).length;
  }
  const changes = games.filter(game => favorites.has(game.id) || deleted.has(game.id)).length;
  $('#export b').hidden = !changes;
  $('#export b').textContent = changes;
  $('#results').textContent = `Показано ${list.length} из ${section.length}`;
  $('#selection').hidden = !active;
  $('#matches').textContent = $('#results').textContent;
  $('#chips').replaceChildren();
  for (const [key, values] of Object.entries(filters)) {
    const group = $(`#filter-${key}`);
    group.classList.toggle('applied', values.size > 0);
    group.querySelectorAll('input').forEach(input => { input.checked = values.has(input.value); });
    for (const value of values) {
      const chip = document.createElement('button');
      const name = key === 'types' ? formats[value] : `${labels[key]} ${value}`;
      chip.innerHTML = name + icon('cross');
      chip.setAttribute('aria-label', 'Снять фильтр «' + name + '»');
      chip.onclick = () => {
        values.delete(value);
        render();
        group.querySelector('summary').focus();
      };
      $('#chips').append(chip);
    }
  }
}

function resetFilters() {
  Object.values(filters).forEach(values => values.clear());
  render();
}

function setupToolbar() {
  for (const [key, name] of Object.entries(sections)) {
    const button = document.createElement('button');
    button.dataset.view = key;
    button.innerHTML = `${icon(key)}<span>${name}</span><b></b>`;
    button.onclick = () => {
      view = key;
      render();
    };
    $('#views').append(button);
  }
  for (const [key, values] of Object.entries(filters)) {
    const group = document.createElement('details');
    group.id = 'filter-' + key;
    group.className = 'filter';
    const options = key === 'types' ? Object.keys(formats) : [1, 2, 3, 4, 5];
    group.innerHTML = `<summary>${icon(key)}<span>${labels[key]}</span>${icon('down')}</summary>
      <div class="options" role="group" aria-label="${labels[key]}">${options.map(value =>
        `<label><input type="checkbox" value="${value}" aria-label="${key === 'types' ? formats[value] : labels[key] + ' ' + value}">
          ${key === 'types' ? tag(value) : score(key, value)}</label>`).join('')}
        <button type="button">Сбросить</button>
      </div>`;
    group.onchange = ({ target }) => {
      if (target.checked) values.add(target.value);
      else values.delete(target.value);
      render();
    };
    group.querySelector('button').onclick = () => {
      values.clear();
      group.open = false;
      group.querySelector('summary').focus();
      render();
    };
    $('#filters').append(group);
  }
  const closeOthers = event => {
    document.querySelectorAll('.filter[open]').forEach(group => {
      if (!group.contains(event.target)) group.open = false;
    });
  };
  document.addEventListener('click', closeOthers);
  document.addEventListener('focusin', closeOthers);
  document.addEventListener('keydown', event => {
    const open = $('.filter[open]');
    if (open && event.key === 'Escape') {
      open.open = false;
      open.querySelector('summary').focus();
    }
  });
  $('.reset').onclick = resetFilters;
}

function setupSorting() {
  for (const key of ['title', 'difficulty', 'cost']) {
    const th = $('#' + key);
    th.innerHTML = `<button title="Сортировать">${labels[key]}${icon('sort')}</button>`;
    th.querySelector('button').onclick = () => {
      order = order?.key !== key ? { key, direction: 1 } : order.direction === 1 ? { key, direction: -1 } : null;
      const previous = $('[aria-sort]');
      if (previous) {
        previous.removeAttribute('aria-sort');
        previous.querySelector('use').setAttribute('href', 'icons.svg#sort');
      }
      if (order) {
        th.setAttribute('aria-sort', order.direction === 1 ? 'ascending' : 'descending');
        th.querySelector('use').setAttribute('href', 'icons.svg#arrow');
      }
      render();
    };
  }
}

function setDeleted(game, remove) {
  clearTimeout(toastTimer);
  $('#toast').hidden = !remove;
  if (remove) {
    deleted.add(game.id);
    $('#toast span').textContent = `«${game.title}» в удалённых`;
    $('#undo').onclick = () => setDeleted(game, false);
    toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 6500);
  } else {
    deleted.delete(game.id);
  }
  saveMarks();
  render();
}

$('tbody').onclick = event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const parent = button.closest('tr');
  const id = parent.dataset.id;
  const action = button.dataset.action;
  const index = parent.sectionRowIndex;
  if (action === 'like') {
    if (favorites.has(id)) favorites.delete(id);
    else favorites.add(id);
    saveMarks();
    render();
  } else {
    setDeleted(games.find(game => game.id === id), action === 'delete');
  }
  const rows = $('tbody').rows;
  const nextRow = rows[index] || rows[rows.length - 1];
  const nextButton = nextRow?.querySelector(`[data-action="${action}"]`) || $('#empty button');
  if (action === 'like' && favorites.has(id)) nextButton.classList.add('just-liked');
  nextButton.focus({ preventScroll: true });
};

window.addEventListener('storage', event => {
  if (event.key && event.key !== storageKey) return;
  ({ favorites, deleted } = readMarks());
  $('#toast').hidden = true;
  render();
  if ($('#sharing').open) showExport();
});

function exportData() {
  const marks = key => games.filter(game => inSection(game, key)).map(({ id, title }) => ({ id, title }));
  return {
    source: 'https://gormonn.github.io/ideas/corp-games/',
    favorites: marks('heart'),
    deleted: marks('trash'),
    games: games.filter(game => inSection(game, 'all')).map(game => ({
      ...game, types: game.types.map(type => formats[type]),
    })),
  };
}

function toPrompt(data) {
  const items = rows => rows.map(({ title, id }) => `- «${title}» (${id})`).join('\n');
  if (!data.favorites.length && !data.deleted.length) {
    return `В таблице игр ${data.source} пока нет отметок. Оставь её без изменений.`;
  }
  return [
    `Обнови таблицу игр на странице ${data.source}`,
    data.favorites.length && `Помести избранные игры в начало списка и отметь их как мой выбор.\n${items(data.favorites)}`,
    data.deleted.length && `Удали из таблицы эти игры.\n${items(data.deleted)}`,
    'Остальные игры сохрани в прежнем порядке. Описания, баллы и типы результатов оставь без изменений.',
  ].filter(Boolean).join('\n\n');
}

function showExport() {
  const data = exportData();
  $('#format').querySelectorAll('button').forEach(button => {
    button.setAttribute('aria-pressed', button.dataset.format === exportFormat);
  });
  const json = exportFormat === 'json';
  $('#preview').value = json ? JSON.stringify(data, null, 2) : toPrompt(data);
  $('#preview').classList.toggle('json', json);
  $('#preview').scrollTop = 0;
  $('#copy').innerHTML = icon('copy') + (json ? 'Копировать JSON' : 'Копировать промпт');
  $('#copy-result').textContent = '';
}

function setupDialogs() {
  for (const key of ['difficulty', 'cost']) {
    $('#' + key + '-guide').innerHTML = descriptions[key].map((text, i) =>
      `<div class="legend">${score(key, i + 1)}${text}</div>`).join('');
  }
  document.querySelectorAll('dialog').forEach(dialog => {
    dialog.querySelector('.close').onclick = () => dialog.close();
    dialog.onclick = event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    };
  });
  $('#info').onclick = () => $('#guide').showModal();
  $('#export').onclick = () => {
    showExport();
    $('#sharing').showModal();
  };
  $('#format').onclick = event => {
    if (!event.target.dataset.format) return;
    exportFormat = event.target.dataset.format;
    showExport();
  };
  $('#download').onclick = () => {
    const file = new Blob([JSON.stringify(exportData(), null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = 'corp-games.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  };
  $('#copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('#preview').value);
      $('#copy').innerHTML = icon('check') + 'Скопировано';
      $('#copy-result').textContent = 'Готово, можно вставить в чат.';
    } catch {
      $('#preview').focus();
      $('#preview').select();
      $('#copy-result').textContent = 'Текст выделен. Выберите «Копировать» или нажмите Ctrl+C / ⌘C.';
    }
  };
}

setupToolbar();
setupSorting();
setupDialogs();
render();
