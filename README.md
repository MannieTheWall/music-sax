# Sax Song Sheet

Type a song's notes and get a practice sheet for alto sax: transposed letters,
six-dot fingering diagrams with the octave key, extra-key labels, sargam and
lyric cues. Plays the tune at real alto pitch and prints to A4. See
[SPEC.md](SPEC.md) for the full plan; this is stage 1.

## Use it

- **Notes are written as**: concert letters (piano, guitar, most online
  notation), alto sax letters, or sargam with your chosen Sa.
- Separate notes with spaces. Sharps and flats: `F#`, `Bb` (or `♯`, `♭`).
  Add `_` after a note to hold it for two beats.
- **Octaves**: without octave numbers, the app picks octaves for the whole
  tune: small steps, every note on the horn, no low or palm keys if it can
  avoid them. Letters alone can't say whether a big leap goes up or down, so
  where your chart leaps (say D4 up to D5), add octave numbers to those notes,
  e.g. `E F D4 D5 B D G4`. In alto letters, a note with an octave number is
  played exactly there and the rest follow it.
- **Lyrics**: one word per note; `-` for a note with no word.
- **Pick a key**: "Easiest on your chart" keeps the most notes on the written
  G-major chart; "Exact transposition" matches the record.
- **Song library** has two parts:
  - **Shared songs** come from the `songs/` folder in this repo, so they show
    on every device. The site remembers the last list it loaded, so it still
    works offline.
  - **On this device**: "Save on this device" keeps a song in this browser
    only, for trying out edits. Export writes all of them to one JSON file and
    Import reads it back, for example on another device.

## Add a song to the shared library

1. Enter the song in the app and press **Download song file**. You get a file
   such as `ae-watan.json`:

   ```json
   {
     "title": "Ae Watan",
     "mode": "concert",
     "sa": "G",
     "notes": "G F# E D E E_",
     "lyrics": "one word per note"
   }
   ```

   `mode` is `concert`, `alto` or `sargam`; `sa` is only used for sargam.
2. Put the file in the `songs/` folder.
3. List it in `songs/index.json`. The site can't list a folder on GitHub
   Pages, so it reads this file to know which songs exist. Either run
   `npm run songs`, which rewrites the index from the folder and checks every
   song, or add the file name to the list by hand.
4. Commit and push. Pages republishes in a minute or two.

Adding through github.com works too: **Add file → Upload files** in `songs/`,
then edit `songs/index.json` to add the file name. `npm test` fails if a song
file is broken or missing from the index.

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
sargam, We Will Rock You, the song library, and every file in `songs/`.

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
- `songs/`: shared song library, one JSON file per song, listed in `songs/index.json`
- `scripts/songs-index.js`: `npm run songs`, checks songs and rewrites the index
- `test/`: unit tests, including a check of the real `songs/` folder
