import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  parse, transpose, placeOctave, fitOctaves, fingering, sargam, keyOptions, buildSheet,
  noteName, parsePitchClass, countOffChart, ParseError, RANGE,
} from '../js/music.js';

// MIDI helper: m('D4') = 62, m('Bb3') = 58, m('F#5') = 78.
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const m = (s) => {
  const [, l, acc, oct] = s.match(/^([A-G])(#|b)?(-?\d)$/);
  return 12 * (+oct + 1) + PC[l] + (acc === '#' ? 1 : acc === 'b' ? -1 : 0);
};
const names = (midis) => midis.map((x) => noteName(x)).join(' ');

describe('transposition table (concert → alto written)', () => {
  const table = {
    C: 'A', 'C#': 'A♯', D: 'B', 'D#': 'C', E: 'C♯', F: 'D',
    'F#': 'D♯', G: 'E', 'G#': 'F', A: 'F♯', Bb: 'G', B: 'G♯',
  };
  for (const [concert, written] of Object.entries(table)) {
    test(`${concert} → ${written}`, () => {
      const [n] = parse(concert);
      assert.equal(noteName(transpose(n.midi)), written);
      assert.equal(transpose(n.midi) - n.midi, 9);
    });
  }
  test('written pitch is a major sixth above concert', () => {
    assert.equal(transpose(m('C4')), m('A4'));
    assert.equal(transpose(m('Bb3')), m('G4'));
  });
});

describe('fingering: every written note B♭3–F6', () => {
  // Spec chart, written D4–C♯5.
  const low = [
    ['D4', '111111', ''],
    ['D#4', '111111', '+ E♭ key (R pinky)'],
    ['E4', '111110', ''],
    ['F4', '111100', ''],
    ['F#4', '111010', 'middle finger'],
    ['G4', '111000', ''],
    ['G#4', '111000', '+ G♯ key (L pinky)'],
    ['A4', '110000', ''],
    ['Bb4', '100000', 'bis key'],
    ['B4', '100000', ''],
    ['C5', '010000', ''],
    ['C#5', '000000', 'all open'],
  ];
  for (const [note, keys, extra] of low) {
    test(`${note}: ${keys}, no octave key`, () => {
      const f = fingering(m(note));
      assert.deepEqual(f, { keys, octave: false, extra, zone: 'main', harder: false });
    });
    const up = note.replace(/\d$/, (d) => +d + 1);
    test(`${up}: same as ${note} plus octave key`, () => {
      const f = fingering(m(note) + 12);
      assert.deepEqual(f, { keys, octave: true, extra, zone: 'main', harder: false });
    });
  }

  for (const [note, extra] of [
    ['Bb3', 'low B♭ key (L pinky)'], ['B3', 'low B key (L pinky)'],
    ['C4', 'low C key (R pinky)'], ['C#4', 'low C♯ key (L pinky)'],
  ]) {
    test(`${note}: all six closed + ${extra}`, () => {
      assert.deepEqual(fingering(m(note)), { keys: '111111', octave: false, extra, zone: 'low', harder: false });
    });
  }

  for (const note of ['D6', 'D#6', 'E6', 'F6']) {
    test(`${note}: palm keys, octave key, marked harder`, () => {
      const f = fingering(m(note));
      assert.equal(f.zone, 'palm');
      assert.equal(f.octave, true);
      assert.equal(f.harder, true);
      assert.match(f.extra, /palm/);
    });
  }

  test('outside B♭3–F6 is out of range', () => {
    for (const note of ['A3', 'F#6', 'C3', 'C7']) {
      const f = fingering(m(note));
      assert.equal(f.zone, 'out', note);
      assert.match(f.extra, /out of range/);
    }
  });

  test('every note in range has a fingering and label', () => {
    for (let x = RANGE.low; x <= RANGE.high; x++) {
      const f = fingering(x);
      assert.match(f.keys, /^[01]{6}$/);
      assert.notEqual(f.zone, 'out');
      assert.equal(typeof f.extra, 'string');
    }
  });
});

describe('octave placement', () => {
  test('melody lands in D4–C♯6 when it fits', () => {
    for (const shift of [-24, -12, 0, 12, 24]) {
      const src = [m('G4'), m('F#4'), m('E4'), m('D4')].map((x) => x + shift);
      const { notes } = placeOctave(src);
      assert.ok(notes.every((x) => x >= RANGE.mainLow && x <= RANGE.mainHigh), names(notes));
    }
  });
  test('prefers the octave nearest the middle of the horn', () => {
    assert.deepEqual(placeOctave([m('G4'), m('F#4'), m('E4'), m('D4')]).notes,
      [m('G5'), m('F#5'), m('E5'), m('D5')]);
    assert.deepEqual(placeOctave([m('C4')]).notes, [m('C5')]);
  });
  test('only moves by whole octaves and keeps the shape', () => {
    const src = [60, 64, 67, 72, 71];
    const { notes, shift } = placeOctave(src);
    assert.equal(shift % 12, 0);
    assert.deepEqual(notes.map((x, i) => x - src[i]), src.map(() => shift));
  });
  test('range edges: B♭3 and F6 accepted, wider melody keeps its edges', () => {
    const { notes } = placeOctave([m('Bb3'), m('F6')]);
    assert.deepEqual(notes, [m('Bb3'), m('F6')]);
    assert.ok(notes.every((x) => fingering(x).zone !== 'out'));
  });
  test('a melody wider than the horn flags the notes that cannot fit', () => {
    const { notes } = placeOctave([m('A3'), m('F6')]);
    assert.equal(notes.filter((x) => fingering(x).zone === 'out').length, 1);
  });
  test('above C♯6 is used only when the melody needs it', () => {
    const { notes } = placeOctave([m('D4'), m('E6')]);
    assert.deepEqual(notes, [m('D4'), m('E6')]);
    assert.equal(fingering(notes[1]).harder, true);
  });
  test('empty melody', () => {
    assert.deepEqual(placeOctave([]), { notes: [], shift: 0 });
    assert.deepEqual(fitOctaves([]), []);
  });
});

describe('octave fit for notes without octave numbers', () => {
  const fit = (text, mode = 'alto', k = 0, pinned) =>
    fitOctaves(parse(text, { mode }), k, { pinned }).map((x) => noteName(x, true)).join(' ');

  test('prefers small steps', () => {
    assert.equal(fit('G A B C D'), 'G4 A4 B4 C5 D5');
    assert.equal(fit('E C'), 'E5 C5');
  });
  test('a leap goes the way that keeps the tune on the horn', () => {
    // "Ae Watan Tere Liye, Dil Diya Hai": the nearest-note reading drifts
    // from E4 down to C4 B3 A3 G3, below the horn; the fit keeps it on the main keys
    const text = 'D B A G F G F E C B A G A A';
    const nearest = parse(text, { mode: 'alto' }).map((n) => n.midi);
    assert.ok(nearest.some((x) => fingering(x).zone === 'out'));
    const s = fit(text);
    assert.ok(s.split(' ').every((n) => fingering(m(n)).zone === 'main'), s);
  });
  test('the same tune an octave apart goes nearer the middle of the horn', () => {
    assert.equal(fit('G F# E D E E'), 'G5 F♯5 E5 D5 E5 E5');
  });
  test('a scale over the whole main range stays in steps', () => {
    assert.equal(fit('C B A G F E D C B A G F E D'), 'C6 B5 A5 G5 F5 E5 D5 C5 B4 A4 G4 F4 E4 D4');
  });
  test('octave numbers pin a note; with pinned exact they are kept as typed', () => {
    assert.equal(fit('D4 F# A', 'alto', 0, 'exact'), 'D4 F♯4 A4');
    assert.equal(fit('A F# D4', 'alto', 0, 'exact'), 'A4 F♯4 D4');
  });
  test('relative pins keep their octaves to each other, the tune may move', () => {
    const s = fit('C2 E G C3', 'concert', 0, 'relative').split(' ');
    assert.deepEqual(s.map((x) => x.slice(0, -1)), ['C', 'E', 'G', 'C']);
    assert.equal(m(s[3]) - m(s[0]), 12);
    assert.ok(s.every((x) => fingering(m(x)).zone !== 'out'));
  });
  test('concert notes are fitted after transposing', () => {
    assert.equal(fit('G F# E D E E', 'concert', 9), 'E5 D♯5 C♯5 B4 C♯5 C♯5');
  });
});

describe('parser', () => {
  test('letters, sharps, flats and holds', () => {
    const n = parse('G F# Eb e bb B♭ C♯ D_');
    assert.deepEqual(n.map((x) => noteName(x.midi)), ['G', 'F♯', 'D♯', 'E', 'A♯', 'A♯', 'C♯', 'D']);
    assert.deepEqual(n.map((x) => x.hold), [false, false, false, false, false, false, false, true]);
  });
  test('each note goes to the nearest octave of the one before', () => {
    assert.deepEqual(parse('C B D').map((x) => x.midi), [72, 71, 74]);
    assert.deepEqual(parse('E A').map((x) => x.midi), [76, 81]);
    assert.deepEqual(parse('A E').map((x) => x.midi), [69, 64]);
  });
  test('octave numbers are exact', () => {
    assert.deepEqual(parse('C4 Bb3 Cb4 B#3').map((x) => x.midi), [60, 58, 59, 60]);
  });
  test('extra spaces and line breaks are fine', () => {
    assert.equal(parse('  G\n F#\t E  ').length, 3);
    assert.deepEqual(parse(''), []);
  });
  test('bad token: error names the token and its position', () => {
    const text = 'G F# H E';
    assert.throws(() => parse(text), (e) => {
      assert.ok(e instanceof ParseError);
      assert.equal(e.token, 'H');
      assert.equal(e.index, 2);
      assert.equal(text.slice(e.start, e.end), 'H');
      assert.match(e.message, /"H" \(note 3\)/);
      return true;
    });
  });
  for (const bad of ['G##', 'X', 'C10', '_', 'Re']) {
    test(`rejects "${bad}" in letter mode`, () => assert.throws(() => parse(bad), ParseError));
  }
  test('sargam with Sa = G reads as written alto notes', () => {
    const n = parse("Sa Re Ga Ma Pa Dha Ni", { mode: 'sargam', sa: 'G' });
    assert.equal(names(n.map((x) => x.midi)), 'G A B C D E F♯');
  });
  test('sargam komal and tivra', () => {
    const n = parse("Sa re ga Ma' dha ni", { mode: 'sargam', sa: 'G' });
    assert.equal(names(n.map((x) => x.midi)), 'G G♯ A♯ C♯ D♯ F');
  });
  test('sargam with a different Sa', () => {
    const n = parse('Sa Re Ga Pa_', { mode: 'sargam', sa: 'D' });
    assert.equal(names(n.map((x) => x.midi)), 'D E F♯ A');
    assert.equal(n[3].hold, true);
  });
  test('sargam bad token points at it', () => {
    assert.throws(() => parse('Sa Re Xa', { mode: 'sargam' }), (e) => e.index === 2 && e.token === 'Xa');
  });
  test('bad Sa and bad mode', () => {
    assert.throws(() => parse('Sa', { mode: 'sargam', sa: 'H' }));
    assert.throws(() => parse('G', { mode: 'banjo' }));
  });
  test('parsePitchClass', () => {
    assert.equal(parsePitchClass('Bb'), 10);
    assert.equal(parsePitchClass('F#'), 6);
    assert.equal(parsePitchClass('c'), 0);
  });
});

describe('sargam display (Sa = written G)', () => {
  const expected = {
    G: 'Sa', 'G#': 're', A: 'Re', Bb: 'ga', B: 'Ga', C: 'Ma', 'C#': "Ma'",
    D: 'Pa', 'D#': 'dha', E: 'Dha', F: 'ni', 'F#': 'Ni',
  };
  for (const [note, name] of Object.entries(expected)) {
    test(`${note} → ${name}`, () => {
      assert.equal(sargam(m(note + '4')), name);
      assert.equal(sargam(m(note + '5')), name);
    });
  }
  test('concert B♭ is Sa', () => {
    assert.equal(sargam(transpose(m('Bb3'))), 'Sa');
  });
});

describe('key options', () => {
  test('counts notes off the G-major chart', () => {
    assert.equal(countOffChart([m('G4'), m('F#4'), m('C#5'), m('Bb4')]), 2);
  });
  test('concert input: exact is +9, easy prefers fewest extra keys', () => {
    const src = parse('C D E F G').map((x) => x.midi);
    const o = keyOptions(src, 'concert');
    assert.equal(o.exact.k, 9);
    assert.equal(names(o.exact.notes), 'A B C♯ D E');
    // C major has F, which is off the chart; up a tone gives D E F♯ G A, all on it.
    assert.equal(o.easy.k, 2);
    assert.equal(o.easy.offChart, 0);
    assert.equal(names(o.easy.notes), 'D E F♯ G A');
  });
  test('alto input: exact is as typed', () => {
    const o = keyOptions(parse('E D# C#').map((x) => x.midi), 'alto');
    assert.equal(o.exact.k, 0);
    assert.equal(names(o.exact.notes), 'E D♯ C♯');
  });
});

describe('songs', () => {
  const wwry = { notes: 'G F# E D E E_', lyrics: 'We will we will rock you', mode: 'concert' };

  test('We Will Rock You, easiest: G F# E D E E, all with octave key', () => {
    const s = buildSheet(wwry, { choice: 'easy' });
    assert.equal(s.notes.map((n) => n.name).join(' '), 'G F♯ E D E E');
    assert.ok(s.notes.every((n) => n.fingering.octave));
    assert.deepEqual(s.notes.map((n) => n.midi), [m('G5'), m('F#5'), m('E5'), m('D5'), m('E5'), m('E5')]);
    assert.deepEqual(s.notes.map((n) => n.fingering.keys), ['111000', '111010', '111110', '111111', '111110', '111110']);
    assert.deepEqual(s.notes.map((n) => n.sargam), ['Sa', 'Ni', 'Dha', 'Pa', 'Dha', 'Dha']);
    assert.deepEqual(s.notes.map((n) => n.lyric), ['We', 'will', 'we', 'will', 'rock', 'you']);
    assert.equal(s.notes[5].hold, true);
    assert.equal(s.summary.offChart, 0); // F♯ is on the G-major chart: no extra keys
    assert.ok(s.notes.every((n) => n.fingering.extra === '' || n.name === 'F♯'));
  });

  test('We Will Rock You, exact: the major-sixth version', () => {
    const s = buildSheet(wwry, { choice: 'exact' });
    assert.equal(s.notes.map((n) => n.name).join(' '), 'E D♯ C♯ B C♯ C♯');
    assert.equal(s.notes[0].sounding, m('G4'));
  });

  test('octave buttons move the whole sheet', () => {
    const s = buildSheet(wwry, { choice: 'easy', octave: -1 });
    assert.equal(s.notes[0].midi, m('G4'));
    assert.ok(s.notes.every((n) => !n.fingering.octave));
  });

  test('"-" leaves a note without a lyric word', () => {
    const s = buildSheet({ notes: 'G A B C', lyrics: 'Dil - Diya -' });
    assert.deepEqual(s.notes.map((n) => n.lyric), ['Dil', '', 'Diya', '']);
    assert.equal(s.summary.lyricDiff, 0);
  });

  test('alto letters with octave numbers stay as typed', () => {
    const typed = buildSheet({ notes: 'D4 E4 F#4', mode: 'alto' });
    assert.deepEqual(typed.notes.map((n) => n.midi), [m('D4'), m('E4'), m('F#4')]);
    // without octave numbers the sheet is placed nearer the middle of the horn
    const placed = buildSheet({ notes: 'D E F#', mode: 'alto' });
    assert.deepEqual(placed.notes.map((n) => n.midi), [m('D5'), m('E5'), m('F#5')]);
  });

  test('lyric count mismatch is reported', () => {
    assert.equal(buildSheet({ notes: 'G A B', lyrics: 'one two' }).summary.lyricDiff, -1);
  });

  test('empty song gives an empty sheet', () => {
    assert.deepEqual(buildSheet({ notes: '   ' }).notes, []);
  });
});
