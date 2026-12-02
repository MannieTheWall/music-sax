// Checks the songs/ folder and rewrites songs/index.json to list every song
// file in it. Run after adding, renaming or deleting a song file:
//
//   npm run songs
//
// The site can't list a folder on GitHub Pages, so it reads the index instead.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { INDEX_FILE, indexText, normalizeSong } from '../js/library.js';
import { buildSheet } from '../js/music.js';

export const SONGS_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', 'songs');

/** Read every song file in a folder. Returns {files, songs, problems}. */
export function readSongsFolder(dir = SONGS_PATH) {
  const files = readdirSync(dir).filter((f) => f.endsWith('.json') && f !== INDEX_FILE).sort();
  const songs = [];
  const problems = [];
  const titles = new Map();
  for (const f of files) {
    let song;
    try {
      song = normalizeSong(JSON.parse(readFileSync(join(dir, f), 'utf8')));
      buildSheet(song); // notes must be readable
    } catch (e) {
      problems.push(`${f}: ${e.message}`);
      continue;
    }
    const key = song.title.toLowerCase();
    if (titles.has(key)) problems.push(`${f}: same title as ${titles.get(key)} ("${song.title}")`);
    titles.set(key, f);
    songs.push({ file: f, song });
  }
  return { files, songs, problems };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { files, problems } = readSongsFolder();
  if (problems.length) {
    console.error('Fix these song files first:\n  ' + problems.join('\n  '));
    process.exit(1);
  }
  writeFileSync(join(SONGS_PATH, INDEX_FILE), indexText(files));
  console.log(`songs/${INDEX_FILE}: ${files.length} song${files.length === 1 ? '' : 's'}`);
  for (const f of files) console.log('  ' + f);
}
