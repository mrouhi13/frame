# AGENTS.md

This file provides guidance to AI coding agents (Claude Code and others) when working with code in this repository.

Frame is an iPhone/iPad PWA. It puts a photo in a frame with its camera details below. It can also slice a photo, or only strip its metadata. There is no build step, no package.json and no npm dependencies: the files in the repo are the files that get served.

## Commands

```bash
python3 -m http.server 8765 --bind 127.0.0.1   # serve locally, open http://127.0.0.1:8765
node test.js                                   # self-check for frame.js
node test-jpeg.js                              # self-check for jpeg.js
```

- The tests are plain `node:assert` scripts with no runner, so there is no way to run a single test. A script stops at its first failing assert.
- `test-jpeg.js` decodes its output with `test/jpeg-decoder.js` (jpeg-js 0.4.4's decoder, as published; tests only, not in `FILES`). Its real-photo checks read every file in `samples/`, which git ignores (put your own camera JPEGs and DNGs there), and print "skipped" when it is empty or missing.
- The service worker registers only over https, so a local server has no offline cache and Settings shows no Version row.
- **Production** is GitHub Pages (https://mrouhi13.github.io/frame/), which serves the root of `main` (legacy build). A push to `main` deploys. There is no other deployment.

## Deploy checklist

- Bump `VERSION` in `sw.js` on every deploy. Without it, installed copies keep serving the old files. Settings → About shows it: `app.js` reads it from the service worker's cache name, so there is no second place to bump.
- A new file the app needs at runtime goes in `FILES` in `sw.js`: `cache.addAll` fails the whole service-worker install if any listed file is missing.
- The service worker answers network first, the cache after 3s; a loading page's own files then come from where the page came from (for 10s), so a weak connection never mixes two deploys.

## Architecture

`index.html` loads plain scripts in this order:
1. React 18 UMD
2. `vendor/bundle.js` (the GR III design system's components, on `window.GR3`)
3. exifr
4. `frame.js` (sets `window.Frame`)
5. `jpeg.js` (sets `window.JPEG`)
6. `app.js`

Each of our files is an IIFE that assigns to the global object, so `test.js` and `test-jpeg.js` can `require` them in Node. There is no JSX: `h = React.createElement`.

- **`frame.js`** has no UI. It holds:
  - EXIF formatting (`fmtCamera`, `fmtSettings`, `fmtDate`, `fmtTime`)
  - crop maths
  - `layout()`, which computes frame geometry
  - `draw()`, which draws on a canvas
  - colour and metadata handling (`jpegICC`, `pngICC`, `iccName`, `cleanJPEG`, `rawPreview` for a RAW file's embedded JPEG)
  - the PNG encoder
  - `exportImage`, and `output()`, what an export carries and what it is called: the one place Remove metadata applies

  Persian text is set in Vazirmatn, in the app (a field, a file's name: next after Inter and JetBrains Mono in `--font-sans`, `--font-mono`, `app.css`) and on the print (next after Inter in `SANS`); from `vendor/fonts`, its Arabic-script subset only. The app loads it only once a caption holds Persian, and draws a line whose first letter is right-to-left with that direction. The photo's corners are smooth, not circular (`smoothRect`, smoothing `K.smooth`, fitted to the owner's reference corner). Every frame size is a percentage of the photo's width (a panorama wider than 16:9 counts as a 16:9 of its height, `WIDEST`), set in `K`. The border and corners were measured from the owner's reference frames: change them only to match the references better.
  `layout()` sets the caption in one of two styles (`style`, Style in the Frame tool, `opts.caption`). Every line is one line, never broken: the app keeps the two typed lines (`d.location`, the place; `d.line`, the byline, "December 2, 2026 · @majid") within `limits()`, the most letters each holds on its line in either style at any border, from the photo's own camera name and exposure. **Label** (the owner's design, December 2026), every line centred: a title in Inter 600 (the place; else the byline), the byline under a place, then the foot in JetBrains Mono, the camera's name and exposure on one line. Missing details close up, and the first line left is in ink. **Rows** (the owner's P), all JetBrains Mono on the line's edges, two rows at most: the camera's name (500, 3%) and the place, then the exposure and the byline; a side missing leaves its place empty, each side's first line in ink, and with no camera details the right side starts at the left edge. Two sides still too wide for their row (a camera's name no limit covers) share it, the shorter keeping its width. Each line carries its own kind, edge (`align`, `x`), ink and widest (`max`), so `draw()` just follows them. The rules are in the comment above `layout()`; `test.js` pins the lines per set of details for both styles, and `fmtWhen`'s phrases.
- **`jpeg.js`** is a baseline JPEG encoder (4:2:0) that takes RGBA strips, plus `exifFrom()`, which rebuilds an EXIF block. The APP1 (EXIF) segment is written before the APP2 (ICC) segments, and `test-jpeg.js` checks that order.
  - A restart marker follows every MCU row (DRI), so each band encodes on its own. `encode` sends 64-row pieces to up to four workers (`jpeg.js` itself, started at the first export and kept: each start fetches it through the network-first service worker), about three times faster than one thread. The bytes are the same however the rows are split, with workers or without (Node, or a second encode while the first has them); `test-jpeg.js` checks that, with fake workers for the first. Each worker is heard from its start: after one fails (its script couldn't load) the page encodes on its own, and no export waits on a job no one answers.
- **`app.js`** is the single screen.
  - **Photo loading** (`readPhoto`): the file is decoded once. The preview draws a copy at most 2048 px on its long side, and `sf` scales `L` (the `layout()` result) to that copy. If the browser can't decode a JPEG (some phones reject Lightroom for Android exports that desktops read), it tries once more with `cleanJPEG`'s metadata-free copy, its orientation put back. A failure's notice quotes the browser's own error. An unset camera clock (0000:00:00, read as 1899) is no date (`F.taken`), and GPS at 0, 0 no location.
  - **A render that throws** (iOS can refuse a canvas when memory runs short) shows `Guard`'s empty screen with Start over, a fresh `App` without the photo, instead of a blank page. `loadSettings` drops any stored value it doesn't recognise.
  - **Preview redraws** happen in `useLayoutEffect` keyed on a JSON `key` of everything that affects the drawing. Keep progress and other UI state out of that key: redrawing on every export-progress render made exports several times slower.
  - **Smoothing while moving:** high-quality smoothing costs a redraw about 23 ms (4 ms plain), so while the photo moves (a finger down, redraws under 150 ms apart, or an ease's frames) it draws with `imageSmoothingQuality = 'low'`, then once more at high 150 ms after it stops.
  - **Rotation**: a ResizeObserver calls `ReactDOM.flushSync` so the canvas repaints in the same frame (this avoids a blink).
  - **Shell**: actions sit by what they act on.
    - **Top band:** the photo's name as the display title (Frame with none open) and the output's size as its mono meta line (`outSize`: W × H, each image's when sliced; Export's sheet keeps the whole readout, format, size and metadata). On the trailing edge, Settings, then with a photo Photo info (the original's metadata and file, in the sheet) and Close (back to the empty screen; the notice offers Undo for 10s, ⌘Z too, the photo held in `held` and freed once it goes; a notice's exit animation is its clock, `onAnimationEnd`, so it waits under a finger, the pointer or focus; it swipes away up, left or right, `swipeAway`). A new photo comes in through Close and the empty state, or a drop.
    - **Preview:** a tap on the framed photo (Enter or Space from the keyboard) shows the output alone, full screen, with one muted line under it ("Tap anywhere to close", a button that takes focus); a tap anywhere or Esc leaves it. `showPreview` wraps the change in a view transition: the canvas (`view-transition-name: print`) travels to the middle while the rest fades; with Motion off or no View Transitions it cuts. `travel()` moves the print between tabs and between Styles (Label, Rows, Slice, None) without one: the canvas animates itself (FLIP with WAAPI, one scale for both sides) and the rest changes at once. Not a view transition, as WebKit snapped the controls changed inside one (the Style marker, the tab bar's pill) instead of sliding them. The tab bar's scrub finds its tab by the buttons' boxes, against `asked` (the tab asked for last). A finger that moves under 6px is a tap and moves nothing (the `tap` ref in `onPointer`); the crop view takes no tap.
    - **Bottom:** the tab bar (Crop and Frame, the current one an inverse pill with its name) and Export beside it, a labelled pill that opens the Export sheet. While a file waits for iOS's fresh tap it reads Share and shares at once.
    - **Frame tool:** its Style is Label, Rows, Slice or None: the print in its frame with that caption on the chosen paper colour (`F.PAPERS`, named in `PAPERS` in `app.js`: White, Slate, Frost, Sky, Mist, keyed `white`, `black`, `paper`, `blue`, `mist` so saved choices still match; each with its ink, one family around Sky and Mist, Pantone 5445 C (#b7c9d3, exactly) and 5523 C), or Slice, the photo alone cut into 2 to 5 columns (3 to start), or None (no style), the photo alone as cropped (uncropped and upright, the original's bytes, only its metadata taken out by Remove metadata), each with its note under it. `look` is `'frame'`, `'slice'` or `'none'`; the caption is a preference (`opts.caption`, `'label'` or `'rows'`, `CAPTIONS`).
    - **A new photo starts fresh** (`open`): Crop tab, Original ratio, centred, upright (`pose`); `look` Frame; border, colour, corners and Fit at their defaults; Remove metadata back on; Slices back to 3; Place empty, then filled from OpenStreetMap as a photo with GPS opens. The caption's other choices and formats stay, as preferences.
    - **One sheet, three faces** (`sheetFor`): Export (the readout, Remove metadata, Format and Quality, and its actions pinned at its foot, each closing the sheet and starting the export: on iOS Share alone, as its sheet saves to Photos and a download only reaches Files; elsewhere Save, a download (what an Android gallery shows), leads, with Share beside it where the browser can share), Photo info (`info`: what the original carries, and its file) and Settings (Appearance; Print, your credit set once; About). Photo info and Settings open at the medium detent and drag up to large; Export fits its content (detent `fit`) and drags only down, to close. A right-hand panel from 740px, or from 560px on its side.
    - **The Home Screen invitation** (`homeHint()`, `invite`): with no photo, in a browser tab (`INSTALLED` false), the dock's place holds one card until it is dismissed or Chromium's prompt is followed (`homeHinted`; Safari can't tell when the steps were followed), held while the first photo opens and hidden on a phone on its side in a tab (no room): Chromium's held `beforeinstallprompt` (caught at the top of `app.js`, so an early one isn't missed; held, so Chrome's own bar doesn't cover the dock) behind an Install button, or on iOS the steps by hand as each browser words them, read from the UA (Safari's own `Version/`, as iOS 26 freezes the OS version).
    - The notice sits under the status bar.
    - **The open photo survives a relaunch** (`kept`, IndexedDB on the device): its file as it opens, its edits (crop, pose, Style, slices, tab, Place, Byline) as they settle; the next launch opens it as it was left (`open(file, was)`), with no new place lookup. Close and Guard's Start over forget it; edits it can't use open the photo fresh, and a file that no longer opens is dropped quietly.
  - **Tools** are bare lines on the canvas, with no cards and no subtitles: each line is a 44px title (`line__title`, at least 4.5em) and its control (segmented, field). There are no sliders, switches or chips: a setting with steps is a segmented control. Shapes to choose from are `Tiles`, each a picture over its name, the chosen one on a springing marker: a crop ratio's picture is the photo itself cut that way (`Thumb`), Fit's a `Glyph` of the paper around the photo.
    - **Crop:** a bar (`crop-bar`): Rotate and Flip as round icon buttons at the start; the box's size in pixels (mono) in the middle, or the custom W:H fields when Custom is chosen (a field at fault edged in red at once, its words under the tiles once focus leaves the two, so retyping one doesn't move the photo); Portrait and Landscape at the end (a preset's way round, or the custom ratio's sides swapped; dimmed for Original and 1:1). Under it the ratio tiles, each the photo cut that way: the chosen one shows the box itself, the others the centred cut a tap gives. Reset crop is a pill on the photo once the box has moved.
    - **Rotate and Flip** (`pose`: `q` quarter turns clockwise, then `flip`, mirrored left to right). `F.turn` gives the turned size and the matrix from the photo's pixels to the turned ones; the crop, `layout()` and the crop view all work in turned pixels, and `draw()` maps the crop back onto the photo (`F.unturn`). Rotate is a quarter turn to the left, the box turning with the photo so it holds what it held. Whole quarter turns only: every pixel lands on one, so the 1:1 rule holds (a straighten would resample).
    - **Frame:** one list, in the owner's order: Style; then, for a frame, the paper (the Fit tiles Off, 1:1, 4:5, 2:3, 9:16; Border and Corners, each in four steps: None/Square, then half the measured, the measured as Medium, half as much again; between them Colour, the paper's, a segmented control of its names (the print shows the colour), dimmed while nothing surrounds the photo) and what it prints (Camera: Off, Model, or Model and exposure, dimmed at Off for a photo with neither; then, last, two fields, Place and Byline: each a field with Clear while it holds words, printed when not empty, at most what `F.limits(photo)` gives (`lim`: 38 and 29 letters for a GR III photo, 38 and 38 for one with no camera details; Inter counted at its capitals' 0.68 em), so neither line is ever broken or cut, a note under a full one saying so; the place is the photo's own, its town named by OpenStreetMap (never the street, the owner's choice; out of town the county, region or country) at most that long, with a locate button that names it again, dimmed for a photo without GPS (the name, given up after 10s, replaces only what the field held when it was asked for); the byline is the photo's own, "{date} · {credit}" (`lineOwn`: its day, `fmtWhen`, no time; its name, `fmtArtist`: its EXIF Artist, else its Copyright, else the one set in Settings; the name left out when the two are longer than the limit), a change in the tool that photo's alone (`lineEdit`), its button (`calendar`) putting the photo's back, dimmed for a photo with neither). With Slice, Slices, then Shape (each image 1:1, 4:5 or 3:4, a carousel's, `SHAPES`: tiles of the photo cut that way; a tap makes the crop Custom, the count times the shape (`toShape`), and a shape chosen holds as the count changes; a tile shows chosen whenever the crop gives that shape, however it was set), and its note. The large surfaces (sheet, panel, groups, tiles, drop zone) draw the print's smooth corner with CSS `corner-shape: squircle` at 1.81 times their radius, inside `@supports` at the end of `app.css`; Safari doesn't draw it yet. Each group (`group`) sits 24px from the next, its lines 12px apart.
    - **Words:** a photo's GPS position is its location; the name printed on the frame is its place. Slices are images. A failure reads "Couldn’t …" and says what to do next. A title is a noun (Slices, Corners); an option doesn't repeat its title (Camera: Model). **None** is a zero amount or no style (Border, Slices), **Off** a feature not applied (Fit, Camera); a corner's zero is Square. British spelling (Colour, Licence).
    - **Panel height:** Frame's panel holds `--tool-h` whatever its Style, so its controls never move under the finger; on a phone the list scrolls (about 280px at 393×852). Crop's (`tool--crop`) hugs its lines and give the photo the rest: the drawing changes between tabs anyway.

## Export rules (the user's hard requirements)

- **Metadata:**
  - "Remove metadata" (`opts.clean`) is on by default, and back on for each new photo; then the export carries no EXIF, XMP or GPS. Under it, Export names what the frame itself prints (`shows`: the place, byline, camera), which the switch can't take out.
  - When it is off, `JPEG.exifFrom(photo.src)` carries the original EXIF over. A PNG's can't be (`photo.carries`): Export and Photo info then say the file stores none.
  - `F.output()` applies the switch, the one place it does, and names the files: only one without metadata is called `-clean`. `test.js` checks both.
- **Colours are never changed:**
  - Pixels are copied 1:1, never upscaled.
  - The canvas `colorSpace` matches the source (display-p3 or srgb), where the browser really draws in P3 (`P3`, a probe in `app.js`). Firefox doesn't: there a P3 photo is drawn and exported as sRGB, untagged, rather than tagged P3 with sRGB's numbers.
  - The source's ICC profile is always embedded.
- **Large exports:** iOS caps a canvas near 16.7 MP, and exports reach about 35 MP. `exportImage` therefore renders 512-row strips and encodes them as they arrive.
  - Each strip goes to the encoder 64 rows at a time, with a pause after each piece, so the page keeps painting (a whole strip held it still for over 100 ms and the progress ring stalled). PNG filters and deflates on the page; JPEG's pieces go to its workers, and its progress counts the rows they have encoded.
  - The pause uses `MessageChannel`, not `setTimeout`, which Chrome throttles to one call a second in an unfocused page.
  - The Export button's sweep and number are set on the button itself (`setProgress` in `app.js`), not through React state: a render of the whole app per step took over a tenth of an export's main-thread time.
- **Lossless path:** when nothing drawn changes (`bare`: the output is the photo alone, unsliced: Style None, or a frame with no border, details or Fit; the full JPEG uncropped, neither rotated nor flipped) and Quality is High or Format is PNG, the export reuses the original JPEG bytes, put through `cleanJPEG` when Remove metadata is on. Medium and Low re-encode, since they are asked for to make the file smaller.
- **Format:** JPEG at q92 by default (Quality in the Export sheet: High q92, Medium q80, Low q60, `QUALITY` in `app.js`); PNG is an option there too.

## UI rules

- **No scrollbars:** none anywhere (`* { scrollbar-width: none }` and `::-webkit-scrollbar` in `app.css`), as in an app; a list that scrolls shows it by its fading edges.
- **No page zoom by a pinch:** the viewport meta, the `gesturestart`/`gesturechange` handlers, the non-passive `wheel` guard for `ctrlKey` (a desktop trackpad pinch and Ctrl+wheel) and `touch-action` (on `html`, and again on the two scrollers, `.tool` and `.s-body`, where WebKit starts it over) all stay in place. Keyboard zoom stays. Only the panels scroll.
- **Design system:**
  - The UI uses GR III components and tokens from `vendor/`; don't restyle components that already exist there.
  - `vendor/tokens.css` has a local addition: the `:root[data-theme=…]` overrides. Keep it if you re-vendor the file.
- **Settings and theme:**
  - Settings live in `localStorage['frame:settings']`.
  - The inline script in `index.html` applies the theme and motion settings before the first paint. Keep it in step with `applyLook()` in `app.js`.
- **Layout checks:**
  - Check at phone sizes (393×852, 375×667, 852×393, 667×375), at iPad sizes in both orientations and in a desktop window (1440×900, where the gutter is 64px), in light and dark.
  - The desk gutter keys on `not (pointer: coarse)` rather than `pointer: fine`, so headless Chromium (which reports `pointer: none`) renders it as a desktop does.
  - The 375 px width has broken the layout before (sideways overflow).
