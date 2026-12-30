const byId = id => document.getElementById(id);
const audio = byId('audio');
const play = byId('play');
const progress = byId('progress');
const follow = byId('follow');
const scrollBox = byId('scroll');
const lines = byId('lines');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let following = true;
let activeLine = null;
let activeCue = null;
let frame;
let noticeTimer;

function announce(text, delay = 2600) {
  clearTimeout(noticeTimer);
  byId('notice').textContent = text;
  if (delay) noticeTimer = setTimeout(() => announce('', 0), delay);
}

function label(button, text) {
  button.title = text;
  button.setAttribute('aria-label', text);
}

function clock(seconds) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

async function start() {
  if (audio.error) audio.load();
  try {
    await audio.play();
  } catch (error) {
    if (error.name !== 'AbortError') announce('Не удалось включить песню. Попробуйте ещё раз.');
  }
}

function togglePlayback() {
  if (audio.paused) start();
  else audio.pause();
}

function seek(seconds) {
  audio.currentTime = Math.max(0, Math.min(Number(progress.max), seconds));
  render();
}

const verses = Array.from(lines.querySelectorAll('p'), row => {
  const starts = row.dataset.times.split(' ').map(Number);
  const reference = row.querySelector('#note-ref');
  const button = document.createElement('button');
  button.type = 'button';
  const cues = [];
  let index = 0;
  for (const token of row.textContent.split(/(\s+|—)/)) {
    if (!token || !/[а-яё]/i.test(token)) {
      button.append(token);
      continue;
    }
    const span = document.createElement('span');
    if (reference?.textContent === token) span.append(reference);
    else span.textContent = token;
    const start = starts[index++];
    if (start !== cues[cues.length - 1]?.start) cues.push({ start, elements: [] });
    cues[cues.length - 1].elements.push(span);
    button.append(span);
  }
  button.addEventListener('click', () => {
    seek(starts[0] / 1000);
    if (audio.paused) start();
  });
  if (reference) {
    button.setAttribute('aria-label', button.textContent);
    row.classList.add('noted');
    row.replaceChildren(...button.childNodes, button);
  } else {
    row.replaceChildren(button);
  }
  return { element: row, start: starts[0], end: Number(row.dataset.end), cues };
});

function centerLine(smooth = true) {
  if (!following) return;
  const row = activeLine?.element;
  const top = row ? row.offsetTop + row.offsetHeight / 2 - scrollBox.clientHeight * .4 : 0;
  scrollBox.scrollTo({ top, behavior: smooth && !reducedMotion.matches ? 'smooth' : 'instant' });
}

function setFollowing(value) {
  following = value;
  follow.setAttribute('aria-checked', String(value));
  if (value) centerLine();
}

function syncLyrics(ms) {
  let index = verses.length - 1;
  while (index >= 0 && verses[index].start > ms) index--;
  const line = verses[index];
  if (line !== activeLine) {
    activeLine?.element.classList.remove('current');
    activeLine = line;
    lines.classList.toggle('intro', !line);
    lines.classList.remove('outro');
    line?.element.classList.add('current');
    centerLine();
  }
  const outro = index === verses.length - 1 && ms > line.end + 900;
  if (outro !== lines.classList.contains('outro')) {
    lines.classList.toggle('outro', outro);
    line.element.classList.toggle('current', !outro);
  }
  let cue = null;
  if (line && ms <= line.end + 900) {
    for (const item of line.cues) {
      if (item.start > ms) break;
      cue = item;
    }
  }
  if (cue !== activeCue) {
    activeCue?.elements.forEach(element => element.classList.remove('word'));
    cue?.elements.forEach(element => element.classList.add('word'));
    activeCue = cue;
  }
}

function render() {
  const time = audio.currentTime;
  const formatted = clock(time);
  if (byId('current').textContent !== formatted) {
    byId('current').textContent = formatted;
    progress.setAttribute('aria-valuetext', formatted);
  }
  progress.value = time;
  progress.style.setProperty('--played', (100 * time / progress.max) + '%');
  syncLyrics(Math.round(time * 1000));
}

function tick() {
  render();
  if (!audio.paused) frame = requestAnimationFrame(tick);
}

function updatePlayback() {
  play.classList.toggle('playing', !audio.paused);
  label(play, audio.paused ? 'Слушать' : 'Пауза');
  cancelAnimationFrame(frame);
  tick();
}

function updateDuration() {
  if (Number.isFinite(audio.duration)) {
    progress.max = audio.duration;
    byId('duration').textContent = clock(audio.duration);
  }
  render();
}
audio.addEventListener('durationchange', updateDuration);
audio.addEventListener('play', updatePlayback);
audio.addEventListener('pause', updatePlayback);
audio.addEventListener('ended', updatePlayback);
audio.addEventListener('seeked', render);
audio.addEventListener('waiting', () => {
  if (!audio.paused) announce('Загрузка…', 0);
});
audio.addEventListener('playing', () => announce(''));
audio.addEventListener('pause', () => announce(''));
audio.addEventListener('error', () => announce('Не удалось загрузить песню. Нажмите ▶ для повтора.'));
play.addEventListener('click', togglePlayback);
byId('back').addEventListener('click', () => seek(audio.currentTime - 10));
byId('forward').addEventListener('click', () => seek(audio.currentTime + 10));
byId('repeat').addEventListener('click', () => {
  audio.loop = !audio.loop;
  byId('repeat').setAttribute('aria-pressed', String(audio.loop));
});
byId('sound').addEventListener('click', () => {
  audio.muted = !audio.muted;
  byId('sound').classList.toggle('muted', audio.muted);
  label(byId('sound'), audio.muted ? 'Включить звук' : 'Выключить звук');
});
progress.addEventListener('input', () => seek(Number(progress.value)));
progress.addEventListener('keydown', event => {
  if (!['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  seek(audio.currentTime + (['ArrowRight', 'ArrowUp'].includes(event.key) ? 5 : -5));
});
follow.addEventListener('click', () => setFollowing(!following));
for (const type of ['wheel', 'touchmove']) {
  scrollBox.addEventListener(type, () => setFollowing(false), { passive: true });
}
scrollBox.addEventListener('keydown', event => {
  if (['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', 'Tab'].includes(event.key)) {
    setFollowing(false);
  }
});
document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || document.querySelector('dialog[open]')) return;
  if (event.code === 'Space' && !event.target.closest('button, a')) {
    event.preventDefault();
    if (!event.repeat) togglePlayback();
  }
});
new ResizeObserver(() => centerLine(false)).observe(scrollBox);
document.fonts.ready.then(() => centerLine(false));

const art = byId('art');
byId('cover').addEventListener('click', event => {
  if (!art.showModal || event.metaKey || event.ctrlKey) return;
  event.preventDefault();
  art.showModal();
});
art.addEventListener('click', () => art.close());

const noteDialog = byId('note-dialog');
byId('note-ref').addEventListener('click', event => {
  if (!noteDialog.showModal || event.metaKey || event.ctrlKey) return;
  event.preventDefault();
  byId('note-text').textContent = byId('note').textContent;
  noteDialog.showModal();
});
noteDialog.addEventListener('click', event => {
  if (event.target === noteDialog) noteDialog.close();
});

const share = byId('share');
share.hidden = !navigator.share && !navigator.clipboard;
share.addEventListener('click', async () => {
  const url = location.href.split(/[?#]/)[0];
  try {
    if (navigator.share) await navigator.share({ title: document.title, url });
    else {
      await navigator.clipboard.writeText(url);
      announce('Ссылка скопирована');
    }
  } catch (error) {
    if (error.name !== 'AbortError') window.prompt('Ссылка на песню', url);
  }
});

audio.hidden = true;
byId('controls').hidden = false;
follow.hidden = false;
progress.setAttribute('aria-valuetext', '0:00');
updateDuration();

if ('mediaSession' in navigator && 'MediaMetadata' in window) {
  navigator.mediaSession.metadata = new MediaMetadata({
    title: byId('title').textContent,
    artist: 'gormonn',
    artwork: [{ src: 'cover.jpg', sizes: '1200x1200', type: 'image/jpeg' }]
  });
}
