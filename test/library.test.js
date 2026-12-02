import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeSong, parseLibraryFile, exportLibrary, findConflicts, mergeSongs, createStore, STORAGE_KEY,
  songFileName, songFileText, parseIndex, indexText, loadSharedSongs, createSharedCache,
} from '../js/library.js';

const fakeStorage = () => {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    raw: data,
  };
};

const song = (title, notes = 'G A B') => ({ title, mode: 'concert', sa: 'G', notes, lyrics: '' });

describe('library', () => {
  test('normalizeSong fills defaults and rejects bad songs', () => {
    assert.deepEqual(normalizeSong({ title: ' X ', notes: 'G' }), { title: 'X', mode: 'concert', sa: 'G', notes: 'G', lyrics: '' });
    assert.throws(() => normalizeSong({ notes: 'G' }), /title/);
    assert.throws(() => normalizeSong({ title: 'X' }), /notes/);
    assert.throws(() => normalizeSong({ title: 'X', notes: 'G', mode: 'tab' }), /mode/);
    assert.throws(() => normalizeSong({ title: 'X', notes: 'G', sa: 'Q' }));
    assert.throws(() => normalizeSong(null));
  });

  test('export then import gives the same songs', () => {
    const songs = [song('One'), { ...song('Two', 'Sa Re Ga'), mode: 'sargam', sa: 'D', lyrics: 'a b c' }];
    assert.deepEqual(parseLibraryFile(exportLibrary(songs)), songs);
  });

  test('import accepts a bare array', () => {
    assert.deepEqual(parseLibraryFile(JSON.stringify([song('A')])), [song('A')]);
  });

  test('import rejects bad files with a clear message', () => {
    assert.throws(() => parseLibraryFile('not json'), /not valid JSON/);
    assert.throws(() => parseLibraryFile('{"x":1}'), /no list of songs/);
    assert.throws(() => parseLibraryFile(JSON.stringify([song('A'), { title: '' }])), /Song 2/);
  });

  test('merge: adds new, replaces or skips same title (case-insensitive)', () => {
    const existing = [song('Ae Watan', 'C'), song('B')];
    const incoming = [song('ae watan', 'D'), song('C')];
    assert.deepEqual(findConflicts(existing, incoming), ['ae watan']);
    const keep = mergeSongs(existing, incoming);
    assert.deepEqual(keep.added, ['C']);
    assert.deepEqual(keep.skipped, ['ae watan']);
    assert.equal(keep.songs[0].notes, 'C');
    const repl = mergeSongs(existing, incoming, { replace: true });
    assert.deepEqual(repl.replaced, ['ae watan']);
    assert.equal(repl.songs[0].notes, 'D');
    assert.equal(repl.songs.length, 3);
  });

  test('store starts empty, saves, replaces and removes', () => {
    const st = createStore(fakeStorage());
    assert.deepEqual(st.list(), []);
    st.save(song('One'));
    st.save(song('Two'));
    st.save(song('one', 'D E'));
    assert.deepEqual(st.list().map((s) => s.notes), ['D E', 'G A B']);
    assert.ok(st.has('ONE'));
    st.remove('One');
    assert.deepEqual(st.list().map((s) => s.title), ['Two']);
  });

  test('store and shared cache use separate keys', () => {
    const storage = fakeStorage();
    createSharedCache(storage).set([song('Shared')]);
    assert.deepEqual(createStore(storage).list(), []);
    assert.deepEqual(createSharedCache(storage).get(), [song('Shared')]);
    assert.equal(createSharedCache(fakeStorage()).get(), null);
  });

  test('store survives broken data', () => {
    const storage = fakeStorage();
    storage.setItem(STORAGE_KEY, '{oops');
    assert.deepEqual(createStore(storage).list(), []);
    storage.setItem(STORAGE_KEY, JSON.stringify([song('Good'), { title: 'Bad' }]));
    assert.deepEqual(createStore(storage).list().map((s) => s.title), ['Good']);
  });
});

describe('shared songs (songs/ folder)', () => {
  test('song file names', () => {
    assert.equal(songFileName('We Will Rock You'), 'we-will-rock-you.json');
    assert.equal(songFileName('  Ae Watan, Ae Watan! '), 'ae-watan-ae-watan.json');
    assert.equal(songFileName('Café Señor'), 'cafe-senor.json');
    assert.equal(songFileName('ऐ वतन'), 'song.json');
  });

  test('a song file reads back as the same song', () => {
    const s = { ...song('Ae Watan', 'Sa Re Ga'), mode: 'sargam', sa: 'D', lyrics: 'ae wa tan' };
    assert.deepEqual(normalizeSong(JSON.parse(songFileText(s))), s);
  });

  test('index: read, write, reject bad entries', () => {
    assert.deepEqual(parseIndex(indexText(['b.json', 'a.json'])), ['a.json', 'b.json']);
    assert.deepEqual(parseIndex('["a.json"]'), ['a.json']);
    assert.throws(() => parseIndex('nope'), /not valid JSON/);
    assert.throws(() => parseIndex('{}'), /no "songs" list/);
    for (const bad of ['../x.json', 'x.txt', 'index.json', 3]) {
      assert.throws(() => parseIndex(JSON.stringify([bad])), /not a song file name/);
    }
  });

  const fakeFetch = (files) => {
    const calls = [];
    const fn = async (url, opts) => {
      calls.push({ url, opts });
      const name = decodeURIComponent(url.replace(/^songs\//, ''));
      return name in files
        ? { ok: true, status: 200, text: async () => files[name] }
        : { ok: false, status: 404, text: async () => '' };
    };
    fn.calls = calls;
    return fn;
  };

  test('loads every song in the index, bypassing stale caches', async () => {
    const f = fakeFetch({
      'index.json': indexText(['a.json', 'b.json']),
      'a.json': songFileText(song('A')),
      'b.json': songFileText(song('B')),
    });
    const r = await loadSharedSongs(f);
    assert.deepEqual(r.songs.map((s) => s.title), ['A', 'B']);
    assert.deepEqual(r.errors, []);
    assert.ok(f.calls.every((c) => c.opts.cache === 'no-cache'));
  });

  test('one bad song file is skipped and reported', async () => {
    const r = await loadSharedSongs(fakeFetch({
      'index.json': indexText(['a.json', 'broken.json', 'gone.json', 'notitle.json']),
      'a.json': songFileText(song('A')),
      'broken.json': '{oops',
      'notitle.json': '{"notes":"G"}',
    }));
    assert.deepEqual(r.songs.map((s) => s.title), ['A']);
    assert.deepEqual(r.errors, [
      'broken.json: not valid JSON',
      'gone.json: could not load songs/gone.json (HTTP 404)',
      'notitle.json: missing title',
    ]);
  });

  test('missing index throws', async () => {
    await assert.rejects(loadSharedSongs(fakeFetch({})), /songs\/index\.json \(HTTP 404\)/);
  });
});
