// Page wiring: reads the inputs, asks music.js for the sheet, draws it.

import { buildSheet, noteName, NAMES, ParseError } from './music.js';
import {
  createStore, createSharedCache, exportLibrary, findConflicts, loadSharedSongs, mergeSongs,
  parseLibraryFile, songFileName, songFileText,
} from './library.js';
import { createPlayer } from './audio.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const DRAFT_KEY = 'sax-sheets:draft';

const store = createStore(localStorage);
const sharedCache = createSharedCache(localStorage);
const player = createPlayer();
const view = { choice: 'easy', octave: 0 };
let sheet = null;
// Shared songs from the repo's songs/ folder; status: loading | ok | cached | failed
const shared = { songs: [], status: 'loading', message: '' };

// Sa choices, written alto notes, plain ASCII values so they save cleanly.
const SA_VALUES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
$('sa').innerHTML = SA_VALUES.map((v, i) => `<option value="${v}">${NAMES[i]}${v === 'G' ? ' (chart)' : ''}</option>`).join('');

function currentSong() {
  return {
    title: $('title').value.trim(),
    mode: $('mode').value,
    sa: $('sa').value,
    notes: $('notes').value,
    lyrics: $('lyrics').value,
  };
}

// Concert letters default to the easiest key; alto letters and sargam were
// typed for the horn already, so they default to the notes as typed.
function resetView() {
  view.choice = $('mode').value === 'concert' ? 'easy' : 'exact';
  view.octave = 0;
}

function setSong(song) {
  $('title').value = song.title ?? '';
  $('mode').value = song.mode ?? 'concert';
  $('sa').value = SA_VALUES.includes(song.sa) ? song.sa : 'G';
  $('notes').value = song.notes ?? '';
  $('lyrics').value = song.lyrics ?? '';
  resetView();
  render();
}

const PLACEHOLDERS = {
  concert: 'G F# E D E E_',
  alto: 'E D# C# B C# C#_',
  sargam: 'Sa Re Ga Ma Pa_',
};

function dots(f) {
  let s = '<svg viewBox="0 0 60 150" aria-hidden="true">';
  if (f.octave) s += '<circle cx="12" cy="14" r="6" fill="currentColor"/>';
  [...f.keys].forEach((k, i) => {
    const y = i < 3 ? 16 + i * 24 : 92 + (i - 3) * 24;
    s += k === '1'
      ? `<circle cx="34" cy="${y}" r="10" fill="currentColor"/>`
      : `<circle cx="34" cy="${y}" r="9" fill="none" stroke="currentColor" stroke-width="2.5"/>`;
  });
  return s + '<line x1="14" y1="78" x2="54" y2="78" stroke="currentColor" stroke-width="2"/></svg>';
}

function describeKey(k, mode) {
  if (k === 0) return mode === 'concert' ? 'same letters' : 'as typed';
  if (mode === 'concert' && k === 9) return 'up a major 6th';
  return `shift ${k} semitone${k > 1 ? 's' : ''}`;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function render() {
  const song = currentSong();
  const mode = song.mode;
  $('sarow').hidden = mode !== 'sargam';
  $('notes').placeholder = PLACEHOLDERS[mode];
  $('noteslabel').textContent = {
    concert: 'Notes as piano or guitar plays them. Add _ to hold a note.',
    alto: 'Notes as written for alto sax. Add _ to hold a note.',
    sargam: "Sargam: Sa Re Ga Ma Pa Dha Ni, komal re ga dha ni, tivra Ma'. Add _ to hold.",
  }[mode];
  $('sheettitle').textContent = song.title || 'Saxophone';
  if (song.title || song.notes.trim()) localStorage.setItem(DRAFT_KEY, JSON.stringify(song));
  else localStorage.removeItem(DRAFT_KEY);

  try {
    sheet = buildSheet(song, view);
    $('err').textContent = '';
    $('err').className = 'note';
    $('notes').removeAttribute('aria-invalid');
  } catch (e) {
    $('err').textContent = e.message;
    $('err').className = 'note err';
    $('notes').setAttribute('aria-invalid', 'true');
    if (e instanceof ParseError) return; // keep the last good sheet on screen while typing
    sheet = null;
    return;
  }

  if (!sheet.notes.length) {
    $('cols').innerHTML = '<p class="empty">Type some notes to see the sheet.</p>';
    $('opts').innerHTML = '';
    $('meta').textContent = '';
    $('why').textContent = '';
    return;
  }

  const { options, summary } = sheet;
  $('opts').innerHTML = [
    ['easy', 'Easiest on your chart', options.easy],
    ['exact', mode === 'concert' ? 'Exact transposition' : 'As typed', options.exact],
  ].map(([id, label, o]) => {
    const fit = o.offChart ? `${plural(o.offChart, 'note')} ${o.offChart === 1 ? 'needs an extra key' : 'need extra keys'}` : 'every note on your chart';
    const record = id === 'exact' && mode === 'concert' ? ' · matches the record' : '';
    return `<button type="button" class="opt" data-c="${id}" aria-pressed="${view.choice === id}"><strong>${label}</strong><code>${o.notes.map((m) => noteName(m)).join(' ')}</code><small>${describeKey(o.k, mode)} · ${fit}${record}</small></button>`;
  }).join('');

  $('cols').innerHTML = sheet.notes.map((n, i) => {
    const f = n.fingering;
    const cls = ['col', n.hold && 'hold', f.zone === 'palm' && 'palm', f.zone === 'out' && 'out'].filter(Boolean).join(' ');
    const extra = f.zone === 'palm' ? `${f.extra} (harder)` : f.extra;
    return `<div class="${cls}" id="c${i}"><div class="l"><span>${n.name}</span></div>${dots(f)}<div class="x">${esc(extra)}</div><div class="sg">${n.sargam}</div><div class="ly">${esc(n.lyric)}</div></div>`;
  }).join('');

  const bits = [`alto in E♭`, `first note sounds as concert ${noteName(sheet.notes[0].sounding)}`];
  if (summary.offChart) bits.push(`${plural(summary.offChart, 'note')} with extra keys`);
  if (summary.harder) bits.push(`${plural(summary.harder, 'note')} above C♯6 (harder)`);
  if (summary.outOfRange) bits.push(`${plural(summary.outOfRange, 'note')} out of range`);
  $('meta').textContent = bits.join(' · ');

  if (summary.lyricDiff) {
    const n = sheet.notes.length;
    const w = n + summary.lyricDiff;
    $('err').textContent = `${plural(w, 'lyric word')} for ${plural(n, 'note')}.`;
  }

  const k = (view.choice === 'easy' ? options.easy : options.exact).k;
  $('why').textContent = view.choice === 'easy'
    ? (k === 0
      ? 'Played solo, the key is yours to pick: these letters keep every note you can on your G-major chart, so few or no extra keys are needed. It won’t match the record, which only matters when playing along.'
      : 'This key keeps the most notes on your chart. It won’t match the record, which only matters when playing along.')
    : (mode === 'concert'
      ? 'Exact transposition matches the record, so you can play along. Brass labels show the extra keys it needs.'
      : 'The notes exactly as you typed them for alto. Brass labels show the extra keys they need.');
}

const byTitle = (a, b) => a.title.localeCompare(b.title);
const sameTitle = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

function renderLibrary() {
  const status = {
    loading: '<li class="empty">Loading shared songs…</li>',
    failed: `<li class="empty err">${esc(shared.message)}</li>`,
    cached: `<li class="empty">${esc(shared.message)}</li>`,
  }[shared.status] ?? '';
  const sharedItems = shared.songs.map((s, i) => `<li><button type="button" class="load" data-sh="${i}">${esc(s.title)}</button></li>`);
  if (!shared.songs.length && shared.status === 'ok') sharedItems.push('<li class="empty">No songs in the songs/ folder yet.</li>');
  $('shared').innerHTML = sharedItems.join('') + status;

  const saved = store.list();
  const items = saved.map((s, i) => {
    const edit = shared.songs.some((x) => sameTitle(x.title, s.title)) ? '<small>edited here</small>' : '';
    return `<li><button type="button" class="load" data-s="${i}">${esc(s.title)}${edit}</button><button type="button" class="del" data-d="${i}" aria-label="Delete ${esc(s.title)}">✕</button></li>`;
  });
  if (!saved.length) items.push('<li class="empty">No songs saved on this device.</li>');
  $('lib').innerHTML = items.join('');
}

const libMsg = (t) => { $('libmsg').textContent = t; };

$('shared').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-sh]');
  if (b) setSong(shared.songs[+b.dataset.sh]);
});

$('lib').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const saved = store.list();
  if (b.dataset.s !== undefined) setSong(saved[+b.dataset.s]);
  else if (b.dataset.d !== undefined) {
    const s = saved[+b.dataset.d];
    if (s && confirm(`Delete "${s.title}" from this browser?`)) {
      store.remove(s.title);
      renderLibrary();
      libMsg(`Deleted "${s.title}".`);
    }
  }
});

$('save').onclick = () => {
  const song = currentSong();
  if (!song.title) {
    libMsg('Give the song a title first.');
    $('title').focus();
    return;
  }
  if (store.has(song.title) && !confirm(`Replace the song "${song.title}" saved on this device?`)) return;
  store.save(song);
  renderLibrary();
  const isShared = shared.songs.some((s) => sameTitle(s.title, song.title));
  libMsg(`Saved "${song.title}" on this device.${isShared ? ' The shared copy in the repo is unchanged: download the song file to update it.' : ''}`);
};

$('new').onclick = () => {
  setSong({ title: '', mode: $('mode').value, sa: $('sa').value, notes: '', lyrics: '' });
  $('title').focus();
};

function downloadText(name, text) {
  const blob = new Blob([text], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

$('download').onclick = () => {
  const song = currentSong();
  if (!song.title) {
    libMsg('Give the song a title first.');
    $('title').focus();
    return;
  }
  const name = songFileName(song.title);
  downloadText(name, songFileText(song));
  libMsg(`Downloaded ${name}. Put it in the repo's songs/ folder and add "${name}" to songs/index.json (or run npm run songs), then push.`);
};

$('export').onclick = () => {
  const songs = store.list();
  if (!songs.length) {
    libMsg('Nothing to export yet: save a song on this device first.');
    return;
  }
  downloadText('sax-songs.json', exportLibrary(songs));
  libMsg(`Exported ${plural(songs.length, 'song')}.`);
};

$('import').onclick = () => $('importfile').click();
$('importfile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let incoming;
  try {
    incoming = parseLibraryFile(await file.text());
  } catch (err) {
    libMsg(err.message);
    return;
  }
  const existing = store.list();
  const clash = findConflicts(existing, incoming);
  const replace = clash.length > 0 && confirm(`${plural(clash.length, 'song')} already saved: ${clash.join(', ')}. Replace with the imported version?`);
  const r = mergeSongs(existing, incoming, { replace });
  store.saveAll(r.songs);
  renderLibrary();
  const parts = [`Added ${r.added.length}`];
  if (r.replaced.length) parts.push(`replaced ${r.replaced.length}`);
  if (r.skipped.length) parts.push(`kept your ${plural(r.skipped.length, 'existing song')}`);
  libMsg(parts.join(', ') + '.');
});

$('opts').addEventListener('click', (e) => {
  const b = e.target.closest('.opt');
  if (!b) return;
  view.choice = b.dataset.c;
  view.octave = 0;
  render();
});
$('mode').addEventListener('input', () => { resetView(); render(); });
['notes', 'sa'].forEach((id) => $(id).addEventListener('input', () => { view.octave = 0; render(); }));
['title', 'lyrics'].forEach((id) => $(id).addEventListener('input', render));
$('up').onclick = () => { view.octave = Math.min(view.octave + 1, 2); render(); };
$('down').onclick = () => { view.octave = Math.max(view.octave - 1, -2); render(); };
$('print').onclick = () => window.print();

function clearLit() {
  document.querySelectorAll('.col.on').forEach((c) => c.classList.remove('on'));
}
$('play').onclick = async () => {
  if (player.playing) {
    player.stop();
    clearLit();
    $('play').textContent = '▶ Play';
    return;
  }
  if (!sheet?.notes.length) return;
  $('play').textContent = '■ Stop';
  try {
    await player.play(sheet.notes, {
      onNote: (i) => { clearLit(); $('c' + i)?.classList.add('on'); },
      onEnd: () => { clearLit(); $('play').textContent = '▶ Play'; },
    });
  } catch (err) {
    $('play').textContent = '▶ Play';
    $('meta').textContent = err.message;
  }
};

let draft = null;
try {
  draft = JSON.parse(localStorage.getItem(DRAFT_KEY));
} catch {
  // ignore a broken draft
}
const hasDraft = draft && typeof draft === 'object';
if (hasDraft) setSong(draft);
else render();
renderLibrary();

loadSharedSongs(fetch)
  .then(({ songs, errors }) => {
    shared.songs = songs.sort(byTitle);
    shared.status = 'ok';
    sharedCache.set(shared.songs);
    if (errors.length) libMsg(`Some shared song files could not be read: ${errors.join('; ')}.`);
  })
  .catch((err) => {
    const cached = sharedCache.get();
    if (cached) {
      shared.songs = cached.sort(byTitle);
      shared.status = 'cached';
      shared.message = 'Offline: showing the shared songs from your last visit.';
    } else {
      shared.status = 'failed';
      shared.message = `Shared songs not available: ${err.message}.`;
    }
  })
  .finally(() => {
    renderLibrary();
    if (!hasDraft && shared.songs.length) setSong(shared.songs[0]);
  });
