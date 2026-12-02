# Alto Sax Note Translator — Spec

Name a song, get a rehearsal sheet for alto sax: transposed notes, six-dot fingering diagrams, sargam and lyric cues, in the same style as Manjul's hand-written practice sheets.

## Decisions

- Static web app (HTML/CSS/JavaScript, no backend), hosted on GitHub Pages so it works on a phone or tablet at the music stand.
- Build stages 1 and 2 now. Stage 3 (song name to notes) is done for now by asking Claude in a chat, then pasting the notes into the app.
- `prototype.html` is a working mock-up from the planning chat. Use it as the starting point for look and logic.

## Music rules

- Alto sax is in E-flat: written note = concert note + 9 semitones (major sixth up), then moved by octaves to fit the horn. Piano, guitar and most online letter notation are concert pitch.
- Concert → alto written: C→A, D→B, E→C#, F→D, G→E, A→F#, Bb→G, B→G#.
- Sargam: Sa = written G (concert Bb), as on the chart. Sa Re Ga Ma Pa Dha Ni = G A B C D E F#. Komal shown lowercase (re ga dha ni), tivra Ma as Ma'. Sa must be configurable for input.
- Fingering: six main keys (top three = left hand, bottom three = right hand) plus octave key (small dot top-left). Low register D4–C#5 written; D5–C#6 = same fingering + octave key.
  - D 111111, E 111110, F 111100, F# 111010 (middle finger), G 111000, A 110000, B 100000, C 010000, C# 000000
  - Extra-key labels: D#/Eb = D + right pinky; G# = G + left pinky; Bb = bis key; below D4 = low C#/C/B/Bb keys; above C#6 = palm keys.
- Range: written Bb3 to F6. Flag anything outside; treat above C#6 as harder.

## Stage 1: typed notes to dot charts

- Input: song title, a line of notes and a line of lyric cues (one word per note). Modes: concert letters, alto letters, or sargam with chosen Sa. `_` after a note holds it for two beats.
- Process: parse, transpose (skip if already alto), choose octave, look up fingering.
- Output: sheet with, per note: letter, six-dot diagram, octave-key mark, extra-key label, sargam, lyric. Play button (Web Audio, at true alto sounding pitch = written − 9 semitones) highlights each note. Prints cleanly to A4.
- Library: save songs (JSON in localStorage, plus export/import of a JSON file) so the ~20 current tunes are entered once.
- Done when: Ae Watan entered from the 2022 sheet matches the hand-written chart, and We Will Rock You gives G F# E D E E with octave key in the "easiest" key.

## Stage 2: real-world notation

- Accept sharps/flats, octave numbers (C4), sargam in Latin or Devanagari with komal/tivra and octave marks.
- Guitar tab: string + fret to pitch. Chord-only sheets have no melody: say so.
- Key choice: show "Exact transposition" (matches the record) and "Easiest on your chart" (fewest notes outside written G major, i.e. fewest extra keys). Octave up/down buttons.
- Clear errors pointing at the exact token that couldn't be read.
- Done when: the same song typed as letters, sargam and tab gives the same sheet.

## Stage 3: song name to notes (manual for now)

- Ask Claude in a chat: "Find public notes for <song> and give them in sax-sheets format" (one line of concert letters, one line of lyric cues). Paste into the app. Covered by the Pro subscription.
- Later, if automated: Claude Console account (billed separately from Pro), prepaid credit with monthly spend limit, a key for this tool only, kept in a Cloudflare Worker that calls the Claude API with web search. Never put the key in the Pages code.

## Testing

- Unit tests for the music logic (transpose table above, every fingering, octave placement, range edges, parser errors), using a lightweight JS test runner (e.g. `node --test`).
- Test songs: We Will Rock You, Ae Watan, plus a few more of the current tunes.
