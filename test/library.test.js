import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeSong, parseLibraryFile, exportLibrary, findConflicts, mergeSongs, createStore, STORAGE_KEY,
} from '../js/library.js';
import { BUILT_IN } from '../js/songs.js';
import { buildSheet } from '../js/music.js';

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
  test('built-in songs are valid and readable', () => {
    for (const s of BUILT_IN) {
      assert.deepEqual(normalizeSong(s), s);
      assert.ok(buildSheet(s).notes.length > 0);
    }
  });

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

  test('store survives broken data', () => {
    const storage = fakeStorage();
    storage.setItem(STORAGE_KEY, '{oops');
    assert.deepEqual(createStore(storage).list(), []);
    storage.setItem(STORAGE_KEY, JSON.stringify([song('Good'), { title: 'Bad' }]));
    assert.deepEqual(createStore(storage).list().map((s) => s.title), ['Good']);
  });
});
