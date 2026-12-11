<img src="assets/pick.svg" width="48" alt="">

# Fretline

Fretline reads single notes from a guitar input and highlights the corresponding string and fret on a 3D guitar. Audio is processed in the browser. The app does not record, upload, or play back the live input.

## Run locally

Use Node.js 24 or newer and a browser with WebGL 2 and Web Audio support.

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Vite. Select **Play demo** to hear a synthesized phrase, or click a string on the fretboard to preview a note.

## Play through an interface

1. Plug the guitar into the instrument input and select the guitar's tuning in Fretline. The default is E standard with A4 at 440 Hz.
2. Choose **Connect input** and allow microphone access. The browser uses this permission for audio interfaces too.
3. Select the interface and channel. Auto listens to the loudest channel the browser provides. If the browser exposes only one channel, check the interface's input routing.
4. Play one note at a time. Start with a direct signal and mute unused strings. Lower the noise gate if quiet notes disappear, or raise it if idle noise triggers notes.
5. Choose **Disconnect** to release the input.

## Reading the position

A pitch can occur in several places. For example, E4 can be played on the open first string, at fret 5 of the second string, or at fret 9 of the third string. Auto starts at the lowest available fret, then favors positions near the last one. The display lists other possible positions.

Press **1** through **6** to lock to a known string while connected. String 1 is the thinnest and fret 0 means open. Press **0** to return to Auto. The fret calculation assumes the selected tuning and a normally fretted note. Bends, harmonics, and chords can give misleading readings.

## Keyboard

Use **Cmd+K** or **Ctrl+K** for commands and **?** for all shortcuts. Press **N** for the fretboard or **G** for the full guitar. Arrow keys rotate, **+** and **-** zoom, and **R** resets the view. In demo mode, Shift with the arrow keys moves between frets and strings.

## Verification

```sh
npm test
npx playwright install chromium --only-shell
npm run test:ui
```

The unit tests cover pitch detection and position selection. The browser tests build the app, then exercise the controls and a synthetic stereo audio stream in headless Chromium. Run `npm run build` separately to type-check and bundle without the browser tests.
