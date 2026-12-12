<img src="assets/pick.svg" width="48" alt="">

# Fretline

Fretline tracks picked notes and chords from a guitar input and highlights likely fingerings on a 3D guitar. It processes audio in the browser without recording or uploading your playing.

## Run locally

Use Node.js 24 or newer and a browser with WebGL 2 and Web Audio support.

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Vite. Select **Play demo** or click a fret to hear an electric guitar recorded through an amp. Each of the 138 positions has its own recording. Alternate tunings shift the playback rate for the selected string.

## Explore a key

Select **Key** or press **K**, then choose a root and **Major** or **Minor** (natural minor). The seven notes appear in scale order. Dark green marks the root, and light green marks the other notes across all six strings. Press **N** for the fretboard and zoom in with **+** to see names on the dots.

Changing the tuning moves the dots. The orange marker still shows the note you play, even outside the key. The key uses the scale's spelling, so a B♭ in F major appears as A♯ on the note monitor.

Press **Esc** to leave a selector, then **K** to hide or show the same key.

## Play through an interface

1. Plug the guitar into the instrument input and select the guitar's tuning in Fretline. The default is E standard with A4 at 440 Hz.
2. Choose **Connect input** and allow microphone access. The browser uses this permission for audio interfaces too.
3. Select the interface and channel. Auto listens to the loudest channel the browser provides. If the browser exposes only one channel, check the interface's input routing.
4. To hear your guitar through the browser, use headphones and enable **Hear live guitar**. Adjust **Monitor volume** or press **M** to toggle monitoring. If you already hear the interface's direct monitor, leave browser monitoring off to avoid doubling.
5. Choose **Auto** and pick a pattern or strum a chord. The noise gate starts at -68 dB to pick up quiet direct signals. Raise it above the idle level if noise triggers notes, or lower it if quiet notes disappear.
6. Choose **Disconnect** to release the input.

Monitoring starts muted on each connection and device change. It plays the selected input through the browser's current audio output. The noise gate only affects detection. For a consistent monitoring channel, select the input your guitar is plugged into.

## Guitar effects

Press **E** or select **Effects** to open the pedalboard. Start with the monitor volume low. The presets boost a quiet direct signal and can sound much louder than the dry input. Use **M** to enable monitoring through headphones and turn off the interface's direct monitor to avoid hearing a second, dry guitar. Without an interface, press **D** to try the effects on the demo.

The pedals run in this order. Click a pedal's name or press its number while the panel is open.

| Key | Pedal | Controls |
| --- | --- | --- |
| 1 | Preamp | Gain, low cut and warmth |
| 2 | Overdrive | Soft clipping with drive, tone and output level |
| 3 | Distortion | Hard clipping with drive, tone and output level |
| 4 | Equalizer | Bass, mid and treble at 150 Hz, 800 Hz and 3.2 kHz |
| 5 | Delay | Echo time, feedback and mix |
| 6 | Reverb | Stereo room decay, tone and mix |

Drag up or right to increase a knob, or hold **Shift** while dragging for finer control. Use **Tab** and the arrow keys to adjust by keyboard. Double-click a knob to restore its default. **B** bypasses the whole board without losing your settings. **Esc** closes the panel and leaves the effects running.

All pedals start off. Selecting a preset replaces the current settings. The browser remembers pedal settings and bypass state between sessions. **Reset all** switches the pedals off and restores their defaults. The tuner, note detection and training always use the original input.

## Playing patterns and chords

Press **0** while connected to use Auto. Let strings ring as you pick the next ones. The orange marker follows the newest attack. Smaller dots mark other ringing notes. **Recent notes** reads left to right and keeps the last six attacks, including repeated picks. The numbers under a note give the string and fret. For example, **6/5** means the sixth string at fret 5.

When multiple pitches are ringing, the pitch meter switches to a chord display. It shows the pitches and names common triads, suspended chords and sevenths, including inversions. Unrecognized combinations show the number of notes. The app looks for a compact fingering with a separate string per pitch. A string lock, the tuner and profile training use single-note detection.

A browser model compares 110 ms of sound with the preceding spectrum. It estimates which pitches are present and which were just picked. To hear a new string over a ringing bass, the detector also subtracts the earlier spectrum and checks whether the new peaks fit the harmonics of one note.

Picks close together in a strum can register in a different order. Fast repeats, quiet notes behind louder notes and distortion can lead to missed or extra detections. Two strings playing the same pitch together register as one pitch.

## Tune before playing

While connected, press **T** or select **Tuner**. The same tuner opens before training. Pluck one open string at a time. Auto selects the nearest string in the current tuning. Select a string or press **1** through **6** to pin the target. Press **0** to return to Auto.

The tuner compares the measured pitch with the open string using A4 at 440 Hz. Each string is marked in tune after staying within 5 cents of its target for 350 ms. Select **Done** to play or **Start training** to calibrate.

## Reading the position

A pitch can occur in several places. For example, E4 can be played on the open first string, at fret 5 of the second string, or at fret 9 of the third string. Auto takes up to about 80 ms to choose a fingering for an ambiguous single note. It shows the pitch first after silence and keeps the previous marker visible between consecutive notes. The display lists the other possible positions.

For ambiguous pitches, a nearest-neighbor classifier checks the relative strength and spacing of up to 14 overtones in a 130 ms window. Auto considers the last five fingerings. When they establish a compact hand position, it takes two consistent timbre matches to move away if the note also fits that position. A pause clears this preference. Adjacent semitones must last at least 70 ms to count as new notes, which can miss very fast chromatic passages.

For a scale in one position, select **Input settings > Position tracking > Frets 5 to 8** or another four-fret range. In the supported tunings, a pitch has at most one fingering in that range. The marker appears as soon as a note is accepted. A pitch outside the range still appears in history without a marker. Press **0** to return to Auto.

Press **1** through **6** to lock to a known string while connected. String 1 is the thinnest and fret 0 means open. Press **0** to return to Auto. The fret calculation assumes the selected tuning and a normally fretted note. Bends and harmonics can give misleading readings.

## Train on your guitar

Connect the interface, select your tuning and input channel, then open **Input settings > Train on my guitar**. Check the tuning and select **Start training**. Use the pickup and picking style you normally play with. Play each requested note once and let it ring until the prompt advances. Use **Redo previous** if you played the right pitch on the wrong string.

The 30 prompts cover open strings and frets 5, 10, 15 and 20. Completing them switches detection to Auto and saves the measurements in this browser for the current device, channel and tuning. Canceling keeps any earlier profile. **Forget profile** restores the built-in examples. Retrain if you switch guitars or pickups.

## Recordings and training data

The app uses [Guitar-TECHS v1](https://doi.org/10.5281/zenodo.14963133) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [credits and modifications](public/guitar/CREDITS.txt). The bundled examples use direct input from players 1 and 2. Playback uses player 1's amplified signal. The polyphonic model uses mixtures from both direct inputs, player 2's amp and synthetic tones. Player 1's amp recordings are reserved for playback and tests.

To reproduce the assets, extract the two single-note archives from the dataset and run these commands from the project root with ffmpeg installed. Replace the paths with the extracted WAV files.

```sh
node scripts/guitar-data.ts samples /path/to/P1_singlenotes/audio/micamp/micamp_allsinglenotes.wav
node scripts/guitar-data.ts train /path/to/P1_singlenotes/audio/directinput/directinput_allsinglenotes.wav /path/to/P2_singlenotes/audio/directinput/directinput_allsinglenotes.wav
node scripts/evaluate.ts
uv run scripts/train-polyphony.py /path/to/P1_singlenotes/audio/directinput/directinput_allsinglenotes.wav /path/to/P2_singlenotes/audio/directinput/directinput_allsinglenotes.wav /path/to/P2_singlenotes/audio/micamp/micamp_allsinglenotes.wav
```

The last command builds the base polyphonic model with uv and PyTorch. Its frame score measures generated mixtures. Playing the app needs neither Python nor the training data.

### Personal recording

The bundled network starts with the base weights. Its final layer was fine-tuned for three epochs on mixtures built from 22 isolated notes, with synthetic tones for pitches beyond their range. The hidden layers stay fixed. During training, the original model also supplies targets on generic mixtures to preserve its responses to other sounds.

In E Standard, Auto supplements the two Guitar-TECHS players with 18 timbre examples from the same take. A saved browser profile still takes precedence for string selection. The four extra E4 plucks had known pitches but unconfirmed strings, so they only contributed to pitch training.

The original take stays outside the repo. To reproduce the personalized assets, set `FRETLINE_TAKE` to its path and run these commands from the project root. Both training commands replace their respective bundled assets.

```sh
base=$(mktemp)
git show da9dc22:src/polyphony.bin > "$base"
node scripts/guitar-data.ts personal "$FRETLINE_TAKE" scripts/isolated-notes.csv
uv run scripts/train-polyphony.py --fine-tune "$base" "$FRETLINE_TAKE" scripts/isolated-notes.csv
node --test tests/replay-recording.ts
```

For a different recording, supply a matching CSV with columns `seconds,midi,string`. Mark the start of each isolated pluck, leave at least 250 ms of audio after it and leave the string blank if unknown. Strings run from 6 (low E) to 1 (high E). The replay tests use the original take's arpeggios, repeats and strums. These passages were used to compare training runs and were excluded from weight updates. A separate take is needed to measure performance on new playing.

The string classifier evaluation uses known pitches and treats each note as an isolated event. It tests each player against the other player's examples and separately against their own 30 calibration notes. The latter run excludes those training frets. The baseline chooses the lowest playable fret. The combined result includes that fallback when the classifier abstains. These checks do not measure live pitch tracking or performance on another instrument.

## Keyboard

Use **Cmd+K** or **Ctrl+K** for commands and **?** for all shortcuts. Press **N** for the fretboard or **G** for the full guitar. Arrow keys rotate, **+** and **-** zoom, and **R** resets the view. In demo mode, Shift with the arrow keys moves between frets and strings.

## Verification

```sh
npm test
npx playwright install chromium --only-shell
npm run test:ui
```

Unit tests cover pitch detection, overlapping notes, chord names and position selection. The browser tests build the app, then exercise the controls, a synthetic stereo input and mixtures of recorded guitar notes in headless Chromium. Run `npm run build` separately to type-check and bundle without the browser tests.
