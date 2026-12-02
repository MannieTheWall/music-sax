// Music logic for the alto sax sheet. Pure functions, no DOM: imported by the
// page (js/app.js) and by the unit tests (test/music.test.js).
//
// Pitches are MIDI numbers (C4 = 60). "Written" means the note an alto sax
// player reads; "concert" means piano/guitar pitch. Alto sounds a major sixth
// below what is written, so written = concert + 9.

export const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const ALTO_SHIFT = 9;
export const MODES = ['concert', 'alto', 'sargam'];

// Written range of the horn, as MIDI numbers.
export const RANGE = {
  low: 58,      // B♭3, lowest note on the horn
  mainLow: 62,  // D4, lowest note with the six main keys
  mainHigh: 85, // C♯6, highest note before the palm keys
  high: 89,     // F6, top of the normal range
};

const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const G_MAJOR = new Set([7, 9, 11, 0, 2, 4, 6]);

// Sargam as written on the chart: Sa = written G.
export const CHART_SA = 7;
const SARGAM_NAMES = ['Sa', 're', 'Re', 'ga', 'Ga', 'Ma', "Ma'", 'Pa', 'dha', 'Dha', 'ni', 'Ni'];
const SARGAM_OFFSETS = Object.fromEntries(SARGAM_NAMES.map((n, i) => [n, i]));
// Sa, Ma and Pa have no komal form, so lowercase is unambiguous for them.
Object.assign(SARGAM_OFFSETS, { sa: 0, ma: 5, "ma'": 6, pa: 7 });

// Six main keys (left hand top to bottom, then right hand top to bottom) and
// the extra-key label, for written D4–C♯5 by pitch class. D5–C♯6 is the same
// plus the octave key.
const MAIN_FINGERING = {
  2: ['111111', ''],
  3: ['111111', '+ E♭ key (R pinky)'],
  4: ['111110', ''],
  5: ['111100', ''],
  6: ['111010', 'middle finger'],
  7: ['111000', ''],
  8: ['111000', '+ G♯ key (L pinky)'],
  9: ['110000', ''],
  10: ['100000', 'bis key'],
  11: ['100000', ''],
  0: ['010000', ''],
  1: ['000000', 'all open'],
};
const LOW_KEYS = {
  58: 'low B♭ key (L pinky)',
  59: 'low B key (L pinky)',
  60: 'low C key (R pinky)',
  61: 'low C♯ key (L pinky)',
};
const PALM_KEYS = {
  86: 'palm key D',
  87: 'palm keys D + E♭',
  88: 'palm keys + side E',
  89: 'palm keys + high F',
};

export const pc = (m) => ((m % 12) + 12) % 12;

export function noteName(midi, withOctave = false) {
  const n = NAMES[pc(midi)];
  return withOctave ? n + (Math.floor(midi / 12) - 1) : n;
}

export class ParseError extends Error {
  constructor(message, { token, index, start, end }) {
    super(message);
    this.name = 'ParseError';
    this.token = token;
    this.index = index; // 0-based position in the list of notes
    this.start = start; // character offsets in the input text
    this.end = end;
  }
}

const accidental = (s) => (/[#♯]/.test(s) ? 1 : /[b♭]/.test(s) ? -1 : 0);

/** Pitch class of a note name such as "G", "Bb" or "F#". */
export function parsePitchClass(name) {
  const m = String(name).trim().match(/^([A-Ga-g])([#b♯♭]?)$/);
  if (!m) throw new Error(`"${name}" is not a note name. Use letters like G, F#, Bb.`);
  return pc(LETTER_PC[m[1].toUpperCase()] + accidental(m[2]));
}

function tokenize(text) {
  const out = [];
  const re = /\S+/g;
  let m;
  while ((m = re.exec(text))) out.push({ token: m[0], start: m.index, end: m.index + m[0].length });
  return out;
}

// Without an octave number, a note goes to the pitch closest to the note
// before it (down on a tie). The first note goes between F4 and E5.
function nearest(prev, p) {
  if (prev == null) return 60 + p + (p < 5 ? 12 : 0);
  let m = prev - pc(prev - p);
  if (prev - m > 6) m += 12;
  return m;
}

/**
 * Read a line of notes. Returns [{midi, hold, token, start, end}], with midi
 * in the input's own pitch: concert for mode "concert", written for "alto"
 * and "sargam". A trailing "_" holds the note for two beats.
 */
export function parse(text, { mode = 'concert', sa = 'G' } = {}) {
  if (!MODES.includes(mode)) throw new Error(`Unknown mode "${mode}".`);
  const saPc = mode === 'sargam' ? parsePitchClass(sa) : 0;
  const notes = [];
  let prev = null;
  tokenize(String(text ?? '')).forEach(({ token, start, end }, index) => {
    const hold = token.endsWith('_');
    const body = hold ? token.slice(0, -1) : token;
    const where = { token, index, start, end };
    let midi;
    let octaveGiven = false;
    if (mode === 'sargam') {
      const off = SARGAM_OFFSETS[body.replace('’', "'")];
      if (off === undefined) {
        throw new ParseError(
          `Could not read "${token}" (note ${index + 1}). Use Sa Re Ga Ma Pa Dha Ni, lowercase re ga dha ni for komal, Ma' for tivra.`,
          where,
        );
      }
      midi = nearest(prev, pc(saPc + off));
    } else {
      const m = body.match(/^([A-Ga-g])([#b♯♭]?)(\d)?$/);
      if (!m) {
        throw new ParseError(`Could not read "${token}" (note ${index + 1}). Use letters like G, F#, Bb.`, where);
      }
      const p = LETTER_PC[m[1].toUpperCase()] + accidental(m[2]);
      octaveGiven = m[3] !== undefined;
      midi = octaveGiven ? 12 * (Number(m[3]) + 1) + p : nearest(prev, pc(p));
    }
    notes.push({ midi, hold, octaveGiven, token, start, end });
    prev = midi;
  });
  return notes;
}

/** Concert pitch to written alto pitch, before octave placement. */
export const transpose = (midi) => midi + ALTO_SHIFT;

/**
 * Move a melody by whole octaves so it sits on the horn: nothing outside
 * B♭3–F6 if possible, then as little as possible outside D4–C♯6, then
 * centred near D♯5.
 */
export function placeOctave(midis) {
  if (!midis.length) return { notes: [], shift: 0 };
  let best = null;
  for (let shift = -36; shift <= 36; shift += 12) {
    const v = midis.map((n) => n + shift);
    const out = v.filter((n) => n < RANGE.low || n > RANGE.high).length;
    const edge = v.filter((n) => n < RANGE.mainLow || n > RANGE.mainHigh).length;
    const mean = v.reduce((a, b) => a + b, 0) / v.length;
    const score = out * 1000 + edge * 100 + Math.abs(mean - 75);
    if (!best || score < best.score) best = { score, notes: v, shift };
  }
  return { notes: best.notes, shift: best.shift };
}

// Costs for choosing octaves (fitOctaves). Small steps are cheapest; a leap
// wider than a fifth costs extra; notes off the six main keys cost more and
// notes the horn can't play cost the most. The other costs are whole numbers,
// and centre is small enough that it can only break ties (e.g. the same tune
// an octave higher or lower), towards the middle of the horn.
const COST = { bigLeap: 3, lowOrPalm: 12, out: 100, centre: 0.0001 };
const CENTRE = 75; // D♯5

function placementCost(m) {
  if (m < RANGE.low || m > RANGE.high) return COST.out;
  if (m < RANGE.mainLow || m > RANGE.mainHigh) return COST.lowOrPalm;
  return 0;
}
function leapCost(a, b) {
  const d = Math.abs(a - b);
  return d + (d > 7 ? COST.bigLeap : 0);
}

/**
 * Choose an octave for each note of a melody, written for alto (source pitch
 * + k). Notes typed with an octave number are pinned: with pinned = 'exact'
 * they stay exactly as typed, otherwise they keep their octaves relative to
 * each other and the whole melody may move by octaves. The other notes are
 * free. Picks the cheapest whole line: small steps, and every note on the horn
 * if it can be, so one leap can't drag the rest of the tune out of range.
 * notes: [{midi, octaveGiven}] from parse. Returns written MIDI numbers.
 */
export function fitOctaves(notes, k = 0, { pinned = 'relative' } = {}) {
  if (!notes.length) return [];
  let best = null;
  const shifts = pinned === 'exact' ? [0] : [-48, -36, -24, -12, 0, 12, 24, 36, 48];
  for (const shift of shifts) {
    // candidate pitches per note
    const cands = notes.map((n) => {
      if (n.octaveGiven) return [n.midi + k + shift];
      const out = [];
      for (let m = RANGE.low - 12 + pc(n.midi + k - RANGE.low); m <= RANGE.high + 12; m += 12) out.push(m);
      return out;
    });
    // cheapest path through the candidates (Viterbi)
    let cost = cands[0].map((m) => placementCost(m) + COST.centre * Math.abs(m - CENTRE));
    const back = [];
    for (let i = 1; i < cands.length; i++) {
      const prev = cands[i - 1];
      const from = [];
      cost = cands[i].map((m) => {
        let bestJ = 0;
        let bestC = Infinity;
        prev.forEach((p, j) => {
          const c = cost[j] + leapCost(p, m);
          if (c < bestC) {
            bestC = c;
            bestJ = j;
          }
        });
        from.push(bestJ);
        return bestC + placementCost(m) + COST.centre * Math.abs(m - CENTRE);
      });
      back.push(from);
    }
    let j = cost.indexOf(Math.min(...cost));
    const total = cost[j];
    if (best && total >= best.total) continue;
    const path = [cands[cands.length - 1][j]];
    for (let i = cands.length - 2; i >= 0; i--) {
      j = back[i][j];
      path.unshift(cands[i][j]);
    }
    best = { total, path };
  }
  return best.path;
}

/** Notes that are not in written G major, so need an extra key. */
export const countOffChart = (midis) => midis.filter((m) => !G_MAJOR.has(pc(m))).length;

/**
 * Fingering for a written note:
 * {keys: '111000', octave: bool, extra: label, zone: 'low'|'main'|'palm'|'out', harder: bool}
 */
export function fingering(midi) {
  if (midi < RANGE.low || midi > RANGE.high) {
    return { keys: '000000', octave: false, extra: 'out of range (B♭3–F6)', zone: 'out', harder: true };
  }
  if (midi < RANGE.mainLow) {
    return { keys: '111111', octave: false, extra: LOW_KEYS[midi], zone: 'low', harder: false };
  }
  if (midi > RANGE.mainHigh) {
    return { keys: '000000', octave: true, extra: PALM_KEYS[midi], zone: 'palm', harder: true };
  }
  const [keys, extra] = MAIN_FINGERING[pc(midi)];
  return { keys, octave: midi >= RANGE.mainLow + 12, extra, zone: 'main', harder: false };
}

/** Sargam name of a written note, with the chart's Sa = written G. */
export const sargam = (midi) => SARGAM_NAMES[pc(midi - CHART_SA)];

/**
 * The two key choices for a melody (notes from parse, or plain MIDI numbers
 * treated as exact pitches): exact = alto transposition of concert input, or
 * the notes as typed for alto/sargam input; easy = the shift with fewest notes
 * off the G-major chart, preferring the smallest shift. With keepOctaves
 * (alto letters typed with octave numbers), the notes as typed are not moved.
 */
export function keyOptions(source, mode = 'concert', { keepOctaves = false } = {}) {
  const notes = source.map((n) => (typeof n === 'number' ? { midi: n, octaveGiven: true } : n));
  const allGiven = notes.every((n) => n.octaveGiven);
  const make = (k) => {
    let placed;
    if (allGiven && k === 0 && keepOctaves) placed = notes.map((n) => n.midi);
    else if (allGiven) placed = placeOctave(notes.map((n) => n.midi + k)).notes;
    // alto letters as typed: octave numbers mean exactly that note
    else placed = fitOctaves(notes, k, { pinned: k === 0 && mode === 'alto' ? 'exact' : 'relative' });
    return { k, notes: placed, offChart: countOffChart(placed) };
  };
  const exact = make(mode === 'concert' ? ALTO_SHIFT : 0);
  let easy = null;
  let easyScore = Infinity;
  for (let k = 0; k < 12; k++) {
    const o = make(k);
    const score = o.offChart * 10 + Math.min(k, 12 - k);
    if (score < easyScore) {
      easy = o;
      easyScore = score;
    }
  }
  return { exact, easy };
}

/** Concert letters default to the easiest key; alto letters and sargam to the notes as typed. */
export const defaultChoice = (mode) => (mode === 'concert' ? 'easy' : 'exact');

/**
 * Everything the sheet shows, from a song ({notes, lyrics, mode, sa}) and the
 * view settings ({choice: 'easy'|'exact', octave: whole octaves up/down}).
 * The default choice is 'easy' for concert input and 'exact' (as typed) for
 * alto letters and sargam. Throws ParseError for unreadable notes.
 */
export function buildSheet(song, { choice, octave = 0 } = {}) {
  const { notes: text = '', lyrics = '', mode = 'concert', sa = 'G' } = song;
  choice ??= defaultChoice(mode);
  const parsed = parse(text, { mode, sa });
  const words = String(lyrics).trim() ? String(lyrics).trim().split(/\s+/) : [];
  if (!parsed.length) return { notes: [], options: null, summary: null };
  const keepOctaves = mode === 'alto' && parsed.every((n) => n.octaveGiven);
  const options = keyOptions(parsed, mode, { keepOctaves });
  const pick = options[choice] ?? options.easy;
  const notes = pick.notes.map((m, i) => {
    const midi = m + 12 * octave;
    return {
      midi,
      name: noteName(midi),
      hold: parsed[i].hold,
      fingering: fingering(midi),
      sargam: sargam(midi),
      lyric: words[i] === '-' ? '' : words[i] ?? '', // "-" leaves a note without a word
      sounding: midi - ALTO_SHIFT,
    };
  });
  const summary = {
    offChart: countOffChart(notes.map((n) => n.midi)),
    harder: notes.filter((n) => n.fingering.zone === 'palm').length,
    outOfRange: notes.filter((n) => n.fingering.zone === 'out').length,
    lyricDiff: words.length - notes.length,
  };
  return { notes, options, summary };
}
