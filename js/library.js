// Song library: songs saved in the browser (localStorage) plus export/import
// of a JSON file. No DOM here, so the tests can run it with a fake storage.

import { MODES, parsePitchClass } from './music.js';

export const STORAGE_KEY = 'sax-sheets:songs';
export const FILE_FORMAT = 'sax-sheets';

const key = (title) => title.trim().toLowerCase();

/** Check a song object and return a clean copy. Throws with a readable message. */
export function normalizeSong(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('not a song object');
  const title = String(raw.title ?? '').trim();
  if (!title) throw new Error('missing title');
  const mode = raw.mode ?? 'concert';
  if (!MODES.includes(mode)) throw new Error(`unknown mode "${mode}"`);
  const sa = String(raw.sa ?? 'G').trim();
  parsePitchClass(sa);
  if (typeof raw.notes !== 'string') throw new Error('missing notes');
  const lyrics = raw.lyrics == null ? '' : String(raw.lyrics);
  return { title, mode, sa, notes: raw.notes, lyrics };
}

/** Read an exported file (or a bare array of songs). */
export function parseLibraryFile(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  const list = Array.isArray(data) ? data : data?.songs;
  if (!Array.isArray(list)) throw new Error('This file has no list of songs.');
  return list.map((s, i) => {
    try {
      return normalizeSong(s);
    } catch (e) {
      throw new Error(`Song ${i + 1} in the file: ${e.message}.`);
    }
  });
}

export function exportLibrary(songs) {
  return JSON.stringify({ format: FILE_FORMAT, version: 1, songs: songs.map(normalizeSong) }, null, 2);
}

/** Titles in `incoming` that already exist in `existing` (case-insensitive). */
export function findConflicts(existing, incoming) {
  const have = new Set(existing.map((s) => key(s.title)));
  return incoming.filter((s) => have.has(key(s.title))).map((s) => s.title);
}

/** Merge songs by title. Existing songs are replaced only when replace is true. */
export function mergeSongs(existing, incoming, { replace = false } = {}) {
  const byKey = new Map(existing.map((s) => [key(s.title), s]));
  const added = [];
  const replaced = [];
  const skipped = [];
  for (const s of incoming) {
    const k = key(s.title);
    if (!byKey.has(k)) {
      byKey.set(k, s);
      added.push(s.title);
    } else if (replace) {
      byKey.set(k, s);
      replaced.push(s.title);
    } else {
      skipped.push(s.title);
    }
  }
  return { songs: [...byKey.values()], added, replaced, skipped };
}

/** Songs kept in a Storage-like object (localStorage in the browser). */
export function createStore(storage) {
  const list = () => {
    let data;
    try {
      data = JSON.parse(storage.getItem(STORAGE_KEY) ?? '[]');
    } catch {
      return [];
    }
    if (!Array.isArray(data)) return [];
    const out = [];
    for (const s of data) {
      try {
        out.push(normalizeSong(s));
      } catch {
        // drop anything unreadable rather than break the page
      }
    }
    return out;
  };
  const saveAll = (songs) => storage.setItem(STORAGE_KEY, JSON.stringify(songs.map(normalizeSong)));
  return {
    list,
    saveAll,
    has: (title) => list().some((s) => key(s.title) === key(title)),
    save(song) {
      saveAll(mergeSongs(list(), [normalizeSong(song)], { replace: true }).songs);
    },
    remove(title) {
      saveAll(list().filter((s) => key(s.title) !== key(title)));
    },
  };
}
