# Sax Song Sheet

Type a song's notes and get a practice sheet for alto sax: transposed letters,
six-dot fingering diagrams with the octave key, extra-key labels, sargam and
lyric cues. Plays the tune at real alto pitch and prints to A4. See
[SPEC.md](SPEC.md) for the full plan; this is stage 1.

## Use it

- **Notes are written as**: concert letters (piano, guitar, most online
  notation), alto sax letters, or sargam with your chosen Sa.
- Separate notes with spaces. Sharps and flats: `F#`, `Bb` (or `♯`, `♭`).
  Add `_` after a note to hold it for two beats. Octave numbers such as `C4`
  are optional.
- **Pick a key**: "Easiest on your chart" keeps the most notes on the written
  G-major chart; "Exact transposition" matches the record.
- **Song library**: songs you save stay in this browser. Export writes a JSON
  file you can import on another device.

## Run it locally

The page uses JavaScript modules, which browsers will not load from a file
opened by double-click, so serve the folder:

```
python -m http.server 8000
```

then open http://localhost:8000.

## Tests

Needs Node.js 18 or newer, no packages to install:

```
npm test
```

(or `node --test test/`). Tests cover the transposition table, every
fingering from B♭3 to F6, octave placement and range edges, parser errors,
sargam, We Will Rock You, and the song library.

## Publish on GitHub Pages

Push to GitHub, then in the repository's **Settings → Pages** choose
**Deploy from a branch**, branch `main`, folder `/ (root)`. There is no build
step.

## Files

- `index.html`: page and styles
- `js/music.js`: parsing, transposition, octave placement, fingering, sargam
- `js/library.js`: saved songs, export and import
- `js/audio.js`: playback
- `js/app.js`: page wiring
- `js/songs.js`: built-in example songs
- `test/`: unit tests
