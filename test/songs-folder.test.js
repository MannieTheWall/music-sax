// Checks the real songs/ folder, so a bad or unlisted song file fails the tests.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { readSongsFolder, SONGS_PATH } from '../scripts/songs-index.js';
import { parseIndex, songFileText } from '../js/library.js';
import { buildSheet } from '../js/music.js';

describe('songs/ folder', () => {
  const folder = readSongsFolder();

  test('every song file is valid, readable and has a unique title', () => {
    assert.deepEqual(folder.problems, []);
  });

  test('songs/index.json lists exactly the song files (run "npm run songs" to fix)', () => {
    const index = parseIndex(readFileSync(join(SONGS_PATH, 'index.json'), 'utf8'));
    assert.deepEqual([...index].sort(), folder.files);
  });

  test('We Will Rock You is in the library and gives G F# E D E E', () => {
    const entry = folder.songs.find((s) => s.song.title === 'We Will Rock You');
    assert.ok(entry);
    assert.equal(buildSheet(entry.song).notes.map((n) => n.name).join(' '), 'G F♯ E D E E');
  });
});

describe('readSongsFolder', () => {
  test('reports bad files and duplicate titles', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sax-songs-'));
    try {
      const s = { title: 'A', mode: 'concert', sa: 'G', notes: 'G A', lyrics: '' };
      writeFileSync(join(dir, 'a.json'), songFileText(s));
      writeFileSync(join(dir, 'a-copy.json'), songFileText({ ...s, title: 'a' }));
      writeFileSync(join(dir, 'bad-notes.json'), songFileText({ ...s, title: 'B', notes: 'G H' }));
      writeFileSync(join(dir, 'broken.json'), '{');
      writeFileSync(join(dir, 'index.json'), '[]');
      writeFileSync(join(dir, 'notes.txt'), 'ignored');
      const r = readSongsFolder(dir);
      assert.deepEqual(r.files, ['a-copy.json', 'a.json', 'bad-notes.json', 'broken.json']);
      assert.equal(r.songs.length, 2);
      assert.equal(r.problems.length, 3);
      assert.match(r.problems.join('\n'), /a\.json: same title as a-copy\.json/);
      assert.match(r.problems.join('\n'), /bad-notes\.json: Could not read "H"/);
      assert.match(r.problems.join('\n'), /broken\.json/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
