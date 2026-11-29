# 🔊 gBlaster

A web audio player PWA using latest Web APIs.

The Angular application lives at the workspace root (`src/`), with Playwright tests in `e2e/`. Nx runs its build, serve, test, and lint targets; production builds are written to `dist/gblaster/`.

Playwright runs against Chromium, Firefox, and WebKit. Install the browsers with `pnpm exec playwright install chromium firefox webkit`, then run `pnpm exec nx run gblaster:e2e`. By default, Playwright starts the development server locally or serves the production build in CI. Set `BASE_URL` to test an already running or deployed application without starting a local server.

![github action](https://github.com/motabass/gblaster/actions/workflows/build.yml/badge.svg)
[![codefactor](https://www.codefactor.io/repository/github/motabass/gblaster/badge)](https://www.codefactor.io/repository/github/motabass/gblaster)
[![GitHub release](https://img.shields.io/github/release/motabass/gblaster.svg)](https://GitHub.com/motabass/gblaster/releases/)
[![gh-pages](https://img.shields.io/badge/github-pages-blue.svg)](https://motabass.github.io/gblaster/)
[![demo](https://img.shields.io/badge/demo-online-green.svg)](https://gblaster-player.firebaseapp.com)

## Features

- 💿 Plays all audio file formats Chrome supports
- 🏷 Uses metadata like title, artist, album and picture from file-tags
- 🔗 Getting metadata from LastFM and MusicBrainz
- 🌈 Extracts colors from cover-art to adjust apps theme-colors
- ⌨ Keyboard input
- 🎮 Gamepad input
- ⏭ Supports browser and OS media-controls, and uses wakelock to screen locking
- 🎚 10 band equalizer
- 📊 Band-Meter and Oscilloscope Visualization
- 🔋 Local cache for all metadata in IndexedDB
- 🧲 Settings persistence in LocalStorage
- 📱 Responsive Layout for Desktop and Mobile
- 💾 Working offline and installable on most OSs

### Editing cover artwork

Open a track's file metadata dialog and expand **Pictures** to search MusicBrainz and Last.fm using the current artist and album fields. Add downloaded PNG or JPEG artwork or remove individual pictures, then save to write the changes to the original file. An explicit search works even when automatic web metadata is disabled.

### Searching track metadata

In the file metadata dialog, use **Search for metadata** under **Common tags** to find tracks on MusicBrainz and Last.fm. The search uses the current title, prioritizing matching artists ahead of matching albums while retaining other results. If the title is empty, it searches the filename without its extension and recognizes names such as `01 - Artist - Title.mp3`. Select a result to replace its available fields in the editor; other fields and pictures remain unchanged. Review the changes and select **Save** to write them to the file.

Saving requires write permission and a supported audio format. Some image servers may block browser downloads, and some formats restrict the number or types of pictures. Saving MPEG, ADTS and WAV files replaces their ID3 tags with the loaded common metadata; native fields not represented in common metadata may be lost.

### Dependencies

[Graph](https://npmgraph.js.org/?q=https%3A%2F%2Fraw.githubusercontent.com%2Fmotabass%2Fgblaster%2Frefs%2Fheads%2Fmain%2Fpackage.json#sizing=&zoom=w)

App-Icon generated with:

[https://android-material-icon-generator.bitdroid.de/#section-material-icons](https://android-material-icon-generator.bitdroid.de/#section-material-icons)

Material Icons:

[https://petershaggynoble.github.io/MDI-Sandbox/](https://petershaggynoble.github.io/MDI-Sandbox/)

Tag Reader:

[music-metadata](https://github.com/Borewit/music-metadata)

Color extraction from cover-art:

[node-vibrant](https://github.com/Vibrant-Colors/node-vibrant)

### CI lint reports

CI runs the Nx lint targets with the RDJSON formatter. The job summary shows up to 200 diagnostics, while reviewdog adds annotations and the `lint-reports` artifact contains the complete per-project reports. A failed lint run still fails CI.
