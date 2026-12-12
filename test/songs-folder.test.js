// Checks the real songs/ folder, so a bad or unlisted song file fails the tests.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { readSongsFolder, SONGS_PATH } from '../scripts/songs-index.js';
import { parseIndex, songFileText } from '../js/library.js';
import { buildSheet } from '../js/music.js';

const folder = readSongsFolder();

describe('songs/ folder', () => {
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

describe('Ae Watan (from the hand-written sheet, alto letters)', () => {
  // [lyric group, written notes] as on the sheet; each word goes under the
  // first note of its group.
  const groups = [
    ['Har', 'C5'], ['Karam', 'C5 C5'], ['Apna', 'C5 D5 C5 D5'], ['Karenge', 'B4 A4 A4'],
    ['Ae', 'D5'], ['Watan', 'B4 A4'], ['Tere', 'G4 F4 G4'], ['Liye', 'F4 E4'],
    ['Dil', 'C5 B4'], ['Diya', 'A4 G4 A4'], ['Hai', 'A4'],
    ['Jaan', 'G4'], ['Bhi', 'F4'], ['Denge', 'E4 G4 F4 E4 D4'],
    ['Ae', 'D5 B4'], ['Watan', 'D5 G4'], ['Tere', 'G4 F4 A4'], ['Liye', 'G4 F4 E4'],
    ['Dil', 'C5 B4'], ['Diya', 'A4 G4 A4'], ['Hai', 'A4'],
  ];
  const expected = groups.flatMap(([word, notes]) =>
    notes.split(' ').map((n, i) => ({ note: n, lyric: i === 0 ? word : '' })));
  // Six main keys for each written letter (spec chart); only D5 needs the octave key.
  const KEYS = { D: '111111', E: '111110', F: '111100', G: '111000', A: '110000', B: '100000', C: '010000' };

  const entry = folder.songs.find((s) => s.song.title === 'Ae Watan');
  const sheet = entry && buildSheet(entry.song);

  test('is in songs/ as alto letters', () => {
    assert.ok(entry, 'songs/ae-watan.json missing');
    assert.equal(entry.file, 'ae-watan.json');
    assert.equal(entry.song.mode, 'alto');
  });

  test('notes match the sheet, as typed, with no transposition', () => {
    assert.equal(sheet.notes.length, 47);
    assert.deepEqual(sheet.notes.map((n) => n.name + (Math.floor(n.midi / 12) - 1)), expected.map((e) => e.note));
  });

  test('fingerings match the chart, octave key only on high D', () => {
    sheet.notes.forEach((n, i) => {
      const note = expected[i].note;
      assert.equal(n.fingering.keys, KEYS[note[0]], `note ${i + 1} ${note}`);
      assert.equal(n.fingering.octave, note === 'D5', `octave key, note ${i + 1} ${note}`);
      assert.equal(n.fingering.extra, '', `extra key, note ${i + 1} ${note}`);
      assert.equal(n.fingering.zone, 'main');
    });
    // two in "Apna", one in the first "Ae", two in the second "Ae Watan"
    assert.equal(sheet.notes.filter((n) => n.fingering.octave).length, 5);
  });

  test('each lyric word sits under the first note of its group', () => {
    assert.deepEqual(sheet.notes.map((n) => n.lyric), expected.map((e) => e.lyric));
    assert.equal(sheet.summary.lyricDiff, 0);
  });

  // The same notes typed without octave numbers.
  const plainTokens = expected.map((e) => e.note[0]);
  const plain = (pins = []) => buildSheet({
    ...entry.song,
    notes: plainTokens.map((t, i) => (pins.includes(i + 1) ? expected[i].note : t)).join(' '),
  });

  test('typed without octave numbers, every note stays on the six main keys', () => {
    // Before the octave fit, "Dil Diya Hai" dropped to C4 B3 A3 G3, off the horn.
    const s = plain();
    assert.deepEqual(s.notes.filter((n) => n.fingering.zone !== 'main').map((n) => n.name), []);
    assert.equal(s.notes.slice(0, 11).map((n) => n.midi).join(), sheet.notes.slice(0, 11).map((n) => n.midi).join());
  });

  test('pinning the octave at the four big leaps gives the chart exactly', () => {
    // 12 = B4 (Watan), 31 = D4 (end of Denge), 32 = D5 and 35 = G4 (second Ae Watan)
    assert.deepEqual(plain([12, 31, 32, 35]).notes.map((n) => n.midi), sheet.notes.map((n) => n.midi));
  });

  test('sargam with Sa = written G', () => {
    assert.deepEqual(sheet.notes.slice(0, 10).map((n) => n.sargam),
      ['Ma', 'Ma', 'Ma', 'Ma', 'Pa', 'Ma', 'Pa', 'Ga', 'Re', 'Re']);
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

describe('Vande Mataram (slow, from Manjul\'s hand-written A-major sheet, alto letters)', () => {
  // [lyric group, written notes] as on the sheet.
  const groups = [
    ['Van', 'A4'], ['De', 'B4'], ['Mataram', 'D5 E5 D5 E5 D5 E5 G#5 A5 G#5 A5'],
    ['Suja', 'A5 B5'], ['lam', 'G#5 F#5 E5'], ['Suf', 'E5 F#5 D5'], ['lam', 'C#5 B4'],
    ['Mal', 'B4 E5'], ['Yaj', 'D5 D5'], ['Shi', 'D5 C#5'], ['Ta', 'B4 C#5'], ['Lam', 'A4'],
    ['Sha', 'A4'], ['Say', 'B4'], ['Samala', 'D5 E5 D5 E5'], ['Ma', 'E5 G5'], ['Taram', 'F#5 F#5 E5'],
    ['Van', 'D5'], ['De', 'E5'], ['Maa', 'G#5 A5'], ['Taram', 'G#5 A5'],
  ];
  const expected = groups.flatMap(([word, notes]) =>
    notes.split(' ').map((n, i) => ({ note: n.replace('#', '♯'), lyric: i === 0 ? word : '' })));
  const entry = folder.songs.find((s) => s.song.title === 'Vande Mataram');

  test('is in songs/ as alto letters', () => {
    assert.ok(entry, 'songs/vande-mataram.json missing');
    assert.equal(entry.file, 'vande-mataram.json');
    assert.equal(entry.song.mode, 'alto');
  });

  test('exact key matches the sheet, with lyrics under the first note of each group', () => {
    const sheet = buildSheet(entry.song);
    assert.deepEqual(sheet.notes.map((n) => n.name + (Math.floor(n.midi / 12) - 1)), expected.map((e) => e.note));
    assert.deepEqual(sheet.notes.map((n) => n.lyric), expected.map((e) => e.lyric));
    assert.equal(sheet.summary.lyricDiff, 0);
    assert.equal(sheet.summary.outOfRange, 0);
    // G# is the only extra key in A major
    assert.deepEqual([...new Set(sheet.notes.filter((n) => n.fingering.extra.startsWith('+')).map((n) => n.name))], ['G♯']);
  });

  test('easiest key moves it to G major with no extra keys', () => {
    const sheet = buildSheet(entry.song, { choice: 'easy' });
    assert.equal(sheet.notes.slice(0, 4).map((n) => n.name).join(' '), 'G A C D');
    assert.deepEqual(sheet.notes.filter((n) => n.fingering.extra.startsWith('+')).map((n) => n.name), []);
    assert.equal(sheet.summary.outOfRange + sheet.summary.harder, 0);
  });
});

describe('Saiyaara (title track, concert letters from online piano notes)', () => {
  const entry = folder.songs.find((s) => s.song.title === 'Saiyaara');
  const line = (sheet, from, to) => sheet.notes.slice(from, to).map((n) => n.name + (Math.floor(n.midi / 12) - 1)).join(' ');

  test('is in songs/ as concert letters with a source', () => {
    assert.ok(entry, 'songs/saiyaara.json missing');
    assert.equal(entry.file, 'saiyaara.json');
    assert.equal(entry.song.mode, 'concert');
    assert.match(JSON.parse(readFileSync(join(SONGS_PATH, 'saiyaara.json'), 'utf8')).source, /https:\/\//);
  });

  test('exact key is the record (B major) with lyric cues lined up', () => {
    const sheet = buildSheet(entry.song, { choice: 'exact' });
    assert.equal(sheet.notes.length, 90);
    // Concert D# D# D# B C# -> alto C C C G# A#
    assert.equal(line(sheet, 0, 5), 'C5 C5 C5 G♯4 A♯4');
    assert.equal(sheet.notes[0].lyric, 'Tu');
    assert.equal(sheet.notes[44].lyric, 'Saiyaara');
    assert.equal(sheet.summary.lyricDiff, 0);
    assert.equal(sheet.summary.outOfRange, 0);
  });

  test('easiest key is G major: no extra keys, octave key only on high D', () => {
    const sheet = buildSheet(entry.song);
    assert.equal(line(sheet, 0, 5), 'B4 B4 B4 G4 A4');
    assert.deepEqual([...new Set(sheet.notes.map((n) => n.name))].sort(), ['A', 'B', 'C', 'D', 'E', 'F♯', 'G']);
    assert.deepEqual(sheet.notes.filter((n) => n.fingering.extra.startsWith('+')).map((n) => n.name), []);
    assert.deepEqual(sheet.notes.filter((n) => n.fingering.octave).map((n) => n.name), ['D', 'D']);
    assert.equal(sheet.summary.offChart + sheet.summary.outOfRange + sheet.summary.harder, 0);
    assert.equal(sheet.notes.slice(0, 5).map((n) => n.sargam).join(' '), 'Ga Ga Ga Sa Re');
  });
});

describe('Feliz Navidad (concert letters from online piano notes)', () => {
  const entry = folder.songs.find((s) => s.song.title === 'Feliz Navidad');
  const line = (sheet, from, to) => sheet.notes.slice(from, to).map((n) => n.name + (Math.floor(n.midi / 12) - 1)).join(' ');

  test('is in songs/ as concert letters with a source', () => {
    assert.ok(entry, 'songs/feliz-navidad.json missing');
    assert.equal(entry.file, 'feliz-navidad.json');
    assert.equal(entry.song.mode, 'concert');
    assert.match(JSON.parse(readFileSync(join(SONGS_PATH, 'feliz-navidad.json'), 'utf8')).source, /https:\/\//);
  });

  test('exact key: concert G C B C A -> alto E A G# A F#, lyric cues lined up', () => {
    const sheet = buildSheet(entry.song, { choice: 'exact' });
    assert.equal(sheet.notes.length, 65);
    assert.equal(line(sheet, 0, 5), 'E5 A5 G♯5 A5 F♯5');
    assert.equal(sheet.notes[0].lyric, 'Feliz');
    assert.equal(sheet.notes[25].lyric, 'I');
    assert.equal(sheet.summary.lyricDiff, 0);
    assert.equal(sheet.summary.outOfRange, 0);
  });

  test('easiest key is G major: no extra keys, one open C# passing note', () => {
    const sheet = buildSheet(entry.song);
    assert.equal(line(sheet, 0, 5), 'D5 G5 F♯5 G5 E5');
    assert.deepEqual(sheet.notes.filter((n) => n.fingering.extra.startsWith('+')).map((n) => n.name), []);
    assert.deepEqual(sheet.notes.filter((n) => n.name === 'C♯').length, 1);
    assert.equal(sheet.summary.outOfRange + sheet.summary.harder, 0);
  });
});

describe('Panchayat Theme (instrumental, concert letters from online keyboard notes and guitar tab)', () => {
  const entry = folder.songs.find((s) => s.song.title === 'Panchayat Theme');
  const line = (sheet, from, to) => sheet.notes.slice(from, to).map((n) => n.name + (Math.floor(n.midi / 12) - 1)).join(' ');

  test('is in songs/ as concert letters with a source', () => {
    assert.ok(entry, 'songs/panchayat-theme.json missing');
    assert.equal(entry.file, 'panchayat-theme.json');
    assert.equal(entry.song.mode, 'concert');
    assert.match(JSON.parse(readFileSync(join(SONGS_PATH, 'panchayat-theme.json'), 'utf8')).source, /https:\/\//);
  });

  test('exact key: concert E D# E -> alto C# C C#, section cues lined up', () => {
    const sheet = buildSheet(entry.song, { choice: 'exact' });
    assert.equal(sheet.notes.length, 124);
    assert.equal(line(sheet, 0, 3), 'C♯5 C5 C♯5');
    assert.equal(sheet.notes[0].lyric, 'Intro');
    assert.equal(sheet.notes[72].lyric, 'Theme');
    assert.equal(sheet.summary.lyricDiff, 0);
    assert.equal(sheet.summary.outOfRange, 0);
  });

  test('easiest key: opening is B A# B, extra keys only for the chromatic A# and G#', () => {
    const sheet = buildSheet(entry.song);
    assert.equal(line(sheet, 0, 3), 'B4 A♯4 B4');
    assert.deepEqual([...new Set(sheet.notes.filter((n) => n.fingering.extra.startsWith('+') || n.name === 'A♯').map((n) => n.name))].sort(), ['A♯', 'G♯']);
    assert.equal(sheet.summary.outOfRange + sheet.summary.harder, 0);
  });
});
