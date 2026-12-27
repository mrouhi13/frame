---
name: Frame
description: Frames a photo with its camera details, slices it, or removes its metadata.
colors:
  canvas: "#0a0a0a"
  canvas-light: "#ffffff"
  surface: "#131215"
  surface-light: "#ffffff"
  surface-2: "#1b1a1d"
  surface-2-light: "#f3f3f5"
  surface-3: "#242328"
  surface-3-light: "#eaeaec"
  surface-float: "#222124"
  surface-float-light: "#ffffff"
  line: "#232225"
  line-light: "#e6e6e9"
  control: "#2f2e33"
  control-light: "#d6d5da"
  ink: "#f3f1ed"
  ink-light: "#131215"
  ink-muted: "#9b9b99"
  ink-muted-light: "#63625e"
  ink-faint: "#707070"
  ink-faint-light: "#807f7a"
  danger: "#eb6157"
  danger-light: "#c8372d"
  knob: "#ffffff"
  press: "#0000001f"
  print-paper-light: "#ffffff"
  print-ink-light: "#0c0c0d"
  print-muted-light: "#5d5d5b"
typography:
  display:
    fontFamily: "Inter, Vazirmatn, SF Pro Text, -apple-system, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: "34px"
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Inter, Vazirmatn, SF Pro Text, -apple-system, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 700
    lineHeight: "20px"
    letterSpacing: "0"
  body:
    fontFamily: "Inter, Vazirmatn, SF Pro Text, -apple-system, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "18px"
    letterSpacing: "0.01em"
  body-strong:
    fontFamily: "Inter, Vazirmatn, SF Pro Text, -apple-system, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: "18px"
    letterSpacing: "0"
  control:
    fontFamily: "Inter, Vazirmatn, SF Pro Text, -apple-system, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: "16px"
    letterSpacing: "0.01em"
  sub:
    fontFamily: "Inter, Vazirmatn, SF Pro Text, -apple-system, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: "16px"
    letterSpacing: "0.01em"
  label:
    fontFamily: "Inter, Vazirmatn, SF Pro Text, -apple-system, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: "14px"
    letterSpacing: "0.08em"
  mono:
    fontFamily: "JetBrains Mono, Vazirmatn, SF Mono, ui-monospace, Menlo, monospace"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: "16px"
    letterSpacing: "0"
  mono-count:
    fontFamily: "JetBrains Mono, Vazirmatn, SF Mono, ui-monospace, Menlo, monospace"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "0"
rounded:
  sm: "10px"
  md: "12px"
  lg: "20px"
  sheet: "38px"
  full: "9999px"
spacing:
  space-4: "4px"
  space-6: "6px"
  space-8: "8px"
  space-12: "12px"
  space-14: "14px"
  space-16: "16px"
  space-20: "20px"
  space-24: "24px"
  space-28: "28px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.canvas}"
    typography: "{typography.control}"
    rounded: "{rounded.full}"
    height: "50px"
    padding: "0 14px"
  button-secondary:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink}"
    typography: "{typography.control}"
    rounded: "{rounded.full}"
    height: "34px"
    padding: "0 14px"
  icon-button:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink}"
    rounded: "{rounded.full}"
    size: "36px"
  tile:
    backgroundColor: "transparent"
    textColor: "{colors.ink-muted}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    padding: "6px 0 8px"
  tile-active:
    backgroundColor: "{colors.control}"
    textColor: "{colors.ink}"
  segmented:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink-muted}"
    typography: "{typography.control}"
    rounded: "{rounded.md}"
    height: "36px"
    padding: "4px"
  segmented-active:
    backgroundColor: "{colors.control}"
    textColor: "{colors.ink}"
    rounded: "7px"
  field:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    height: "36px"
  toggle:
    backgroundColor: "{colors.control}"
    rounded: "{rounded.full}"
    width: "52px"
    height: "32px"
  toggle-on:
    backgroundColor: "{colors.ink}"
  row:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    padding: "10px 14px"
    height: "56px"
  group:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
  tab-bar:
    backgroundColor: "{colors.surface-float}"
    rounded: "{rounded.full}"
    height: "56px"
    padding: "7px"
  tab:
    textColor: "{colors.ink-muted}"
    rounded: "{rounded.full}"
    width: "46px"
    height: "40px"
  tab-current:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.canvas}"
    typography: "{typography.control}"
    padding: "0 16px 0 14px"
  export-button:
    backgroundColor: "{colors.surface-float}"
    textColor: "{colors.ink}"
    typography: "{typography.control}"
    rounded: "{rounded.full}"
    height: "56px"
    padding: "0 20px 0 16px"
  icon-button-top:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink}"
    rounded: "{rounded.full}"
    size: "36px"
  sheet:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sheet}"
  notice:
    backgroundColor: "{colors.surface-float}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "12px 14px"
  readout:
    textColor: "{colors.ink-muted}"
    typography: "{typography.mono}"
  empty-state:
    textColor: "{colors.ink-muted}"
    typography: "{typography.sub}"
---

# Design System: Frame

## Overview

**Creative North Star: "The Quiet Viewfinder"**

Frame is a dark, monochrome instrument that steps back so the photo leads. The photo is the biggest thing on every screen, and everything else sits low and quiet around it: one row of tools, a short readout in mono, and a floating tab bar that never moves. The controls are there when the thumb goes looking for them, and they disappear into the near-black the rest of the time.

The interface wears the owner's GR III design system. Colour comes in tonal layers, each a step lighter than the one beneath it and edged with a hairline. Ink is the only accent: selected and primary use the inverse fill, so hue only ever signals an error. Everything is set at phone scale and feels installed, not browsed: no page zoom, no selectable text, no white launch flash, sheets that rise, a notice that springs in. The Settings sheet offers Auto, Dark and Light; Auto follows the system, and Dark is the fallback.

Minimal is the first rule, in the owner's words: no extra control, text or feature. Each tool shows only what it needs. An option that depends on another folds away until it applies, and a hint disappears once its gesture has been learned.

**Key Characteristics:**
- Minimal: no extra control, text or feature
- Quiet: monochrome chrome; the photo is the only colour on screen
- Precise: measured print proportions, and readouts set in mono
- Tactile: controls press in, selection markers spring, and the crop box follows the finger
- Native: it behaves like an installed iOS app, with safe areas, sheets and no zoom

## Colors

The palette is monochrome: warm off-white on near-black, the two swapping places in Light. Danger is the only hue.

### Primary
- **Print Paper** (ink, `{colors.ink}` in Dark): text and icons, the caret and text selection (never the system's blue), and the inverse fill for whatever is selected or primary: the current tab, a toggle that's on. On Light it becomes **Darkroom Ink** (`{colors.ink-light}`).

### Neutral
- **Darkroom Black** (canvas, `{colors.canvas}`): the screen, the status bar, the label colour on inverse fills. On Light it becomes **Print Paper White** (`{colors.canvas-light}`).
- **Darkroom Surface** (surface): Settings groups and the sheet. It is the first step up from the canvas.
- **Darkroom Surface Raised** (surface-2): whatever sits on a surface: fields, segment tracks, secondary and icon buttons.
- **Darkroom Surface High** (surface-3): a row's icon tile.
- **Floating Chrome** (surface-float): the tab bar, the Export button, the notice.
- **Hairline** (line): the 1px edge on every layer and between rows. A 1px ring of it outlines the photo in the preview.
- **Control Grey** (control): the edge of floating chrome and the sheet, the selected segment and the chosen shape tile, a toggle that's off and the sheet's grabber.
- **Muted Ink** (ink-muted): subtitles, values, the readout, unselected tabs and tile names, the crop's size, and section labels.
- **Faint Ink** (ink-faint): graphics only, never text, such as the empty state's corner marks, and on Light the edge of an off switch (in the sheets).
- **Signal Red** (danger): error words in a tool (the custom ratio's), a failure notice's title and glyph, and the edge of the field at fault. It always comes with words.

### Print colours
The frame Frame exports has its own fixed colours, set in `PAPERS` in `frame.js`. The interface's theme never changes them; Colour in the Layout tool chooses the paper, and each paper brings its ink (the caption's first line) and muted ink (the lines under it, at least 4.5:1 on its paper).
- **White** (the default): paper `{colors.print-paper-light}`, the first line in `{colors.print-ink-light}`, the rest in `{colors.print-muted-light}`.
- **Slate** (`black`): matte near-black paper as it prints, on the pair's middle hue (216), so a dark photo keeps its edge: paper #20282a, ink #eaf0f1, muted #979ea0.
- **Sky** (`blue`): Pantone 5445 C, #b7c9d3 exactly (the swatch card's own hex; every export prints it as is), ink #141b20, muted #45535c.
- **Mist:** Pantone 5523 C, #b6cfd0, ink #101818, muted #405859. Sky and Mist are the pair the family is set around: as light and as greyed as each other, one leaning blue (hue 232), one cyan (200).

### Named Rules
**The Hue Means Trouble Rule.** The interface carries no hue except Signal Red on a failure. Selected and primary are the inverse fill, never a colour.

**The Photo Owns Colour Rule.** The only colour on screen comes from the photo. Over the photo, overlays use a dark translucent scrim with white, never theme tokens.

## Typography

**Interface font:** Inter, falling back to SF Pro Text and the system font.
**Readout font:** JetBrains Mono, falling back to SF Mono. The print is all mono, Persian falling to Vazirmatn.

**Character:** Inter carries the interface at small phone sizes. JetBrains Mono carries everything a camera or a file reports: dimensions, format, size, the export percentage, and the camera's name and exposure on the print. On the print JetBrains Mono carries every word, the place, the date and the credit too (the owner's Rows). Persian falls to Vazirmatn (OFL), before any system font: after either face in the app, after JetBrains Mono on the print. Its 500 face also answers 600 and 700, so a Persian title is never a synthetic bold.

### Hierarchy
- **Display** (700, 28px/34px, −0.02em): the title in the top band, which names the photo (Frame, with none open).
- **Headline** (700, 16px/20px): the sheet's title ("Export", "Photo info" or "Settings").
- **Body** (400, 13px/18px): row and line titles, field text and the empty state's title (that one at 600).
- **Control** (500, 12px/16px): buttons, segments and shape tiles' names, and the hints over the photo and under the preview. A selected segment or tile and the current tab's name set 600.
- **Sub** (400, 12px/16px): row subtitles, values, the loading line and the fine print.
- **Label** (600, 11px/14px, +0.08em, uppercase): section labels in the sheets.
- **Mono** (400, 11px/16px): the output's size under the title, e.g. "Output 6720 × 5598", so it is never read as the crop bar's box; the readout under Export's, e.g. "JPEG · 6720 × 5598 · no metadata"; and the metadata values.
- **Mono count** (500, 11px): the percentage beside "Exporting", under the print.

### The print's type
On the frame, every size is a percentage of the photo's width (`K` in `frame.js`; a panorama wider than 16:9 is sized as a 16:9 of its height). The caption is the owner's own design (December 2026), Rows; the border and corners are measured from the owner's reference frames.
- **Camera's name:** JetBrains Mono 500 at 3%; everything else JetBrains Mono 400 at 2.4%, the exposure's values three spaces apart.
- **Colour:** the camera's name in Ink, everything else in Muted (as v38 printed it).
- **Spacing:** capitals are 0.73 of the type size. The first row's capitals 5.2% below the photo, rows 3.9% apart (baseline to baseline), the paper ending 5.4% under the last; at least 4% between a row's two sides. A line is cut short 1.33% in from the photo's edges, and never nearer the paper's edge than 5.2% (so 2.2% in at Thin, 5.2% from the paper's with no border).

### Named Rules
**The 11px Floor Rule.** No interface text is smaller than 11px, Apple's smallest text style. The app locks page zoom, so nobody can enlarge what is too small. GR III sets subs at 10.5px, labels at 9.5px and mono at 10px; Frame raises them in `app.css` and leaves `vendor/` as it is.

**The Mono Is Never Bold Rule.** JetBrains Mono goes up to 500 and no further. On the print the camera's name leads at 500, everything else at 400.

**The Sentence Case Rule.** Every button, tab, label and notice is in sentence case. Uppercase is reserved for section labels, and comes from CSS so VoiceOver reads the words.

## Layout

The screen is one editor stacked top to bottom, after an iOS pushed page and tab bar. Its actions are placed by what they act on: the photo at the top, the picture's shape and the way out at the bottom, the app in Settings.
- the top band: the photo's name, then New photo, Photo info (what the original carries) and Settings on the trailing edge
- the output's size ("Output" and W × H, each image's when sliced), as the title's mono meta line
- the photo, as large as the room allows; a tap on the framed print shows it alone
- the current tool
- the tab bar (Crop, Layout, Edit) and Export, which opens the Export sheet

**The path.** The tabs run in the order of the work. Crop, where a photo opens: its ratio and its angles. Layout: the frame it goes into, or its slices, their Shape and settings. Edit: how the photo looks, from what changes it most to its finish. Export: the file. No tool changes what another has set.

With no photo, the screen is the title (Frame), Settings and the empty state's button: no New photo, no Photo info, no tab bar, no Export. Settings stays at the end of the top band with a photo open, so the credit can be set there too. A new photo opens in Crop, whole and unedited, and keeps the frame's last style (border, colour, corners, shape), Slices at 3, Remove metadata on. The photo left open comes back at the next launch as it was left, until New photo replaces it, with Undo in the notice.

Only the tool panel scrolls. The document never scrolls or zooms.

**Phone, upright:**
- The column is the screen width less 16px gutters plus the side safe areas, at most 760px.
- Layout's panel holds one height for Frame and Slice (Photo only, with nothing to set, hugs Style and its note, so the photo takes the room), so its controls never move under the finger: Style and the taller page, Paper's name, Shape and three lines (312px), at most 44% of the screen, past which it scrolls. An upright iPad, an iPad on its side and a desk show Paper and Caption together, with nothing to swipe. Crop's panel hugs its three lines (about 202px; its modes' controls one height, so a mode moves nothing), so the photo being cropped takes the room; the print travels between the two (The print, Between views). Its lines fade out over its 24px foot while more is below; scrolled to the end, that foot is the gap above the tab bar. Scrolled down, they fade in under its top edge too, the fade growing from none to 24px over the first 24px of scroll (a scroll-driven animation; a hard edge without one). The sheet's body does the same under its head.

**iPad upright:** the phone's editor with a larger photo. The tools and the tab bar row share one column, at most 528px wide (560px less a phone's gutters), so their controls don't stretch and their edges line up.

**On its side (560px and wider, in landscape):** any phone turned sideways, an iPhone SE's 667 × 375 included, an iPad, a desk or a small window. Stacked, a short screen leaves the photo no room.
- The photo sits on the left and a 360px tool column on the right, 24px from the photo; the tab bar and Export sit under the tool.
- The whole layout is at most 1440px wide.
- Settings opens as a right-hand panel (400px, 16px from the right edge), as it does on any screen from 740px wide.

**Desk (1180px and wider, not a touch screen):** the same layout with 64px gutters, the top band 16px lower. Frame has no sidebar to push its content in, so its gutter does that work.

**Safe areas are physical edges.** Each piece of chrome adds the inset of the edge it touches. The tab bar floats `max(12px, inset − 13px)` above the bottom edge, in the home indicator's band. The notice sits 8px under the status bar, and the sheet floats 8px from the sides and the bottom.

**Spacing:**
- 8px between sibling controls, and between the tab bar and Export.
- 12px between a tool's controls, 24px between the Layout list's groups (Style; the paper; what it prints); 24px above a sheet's section label, 12px under it.
- 10px above and below a row's 36px control; a tool's line is 44px, its control centred.
- 14px inside rows, and between a title and its control.
- Screen gutters of 16px, 32px from 740px wide, and 64px on a desk (1180px and wider, not a touch screen), where the top band also sits 16px lower: Frame has no sidebar pushing its content in. Plus the side safe areas.
- 24px around groups and the sheet.

## Elevation & Depth

Frame is flat. Depth comes from tonal layers, each with its 1px hairline, never from shadows. There are two exceptions:
- the photo sits on a hairline ring so it holds its edge on the canvas
- the crop handles cast a dark halo so they read on any photo

Blur appears only behind overlays: the sheet's backdrop on a phone (the canvas at 70% over a 6px blur) and the drop overlay.

### Shadow Vocabulary
- **Photo ring** (`box-shadow: 0 0 0 1px var(--print-edge)`): the photo's edge in the preview, Line on Dark and Control on Light, where a white paper meets the white canvas. It is removed in the crop view.

### Named Rules
**The Flat Chrome Rule.** Chrome has no drop shadow and no glass. Floating pieces read over the content through an opaque `surface-float` fill and a firmer `control` edge.

## Shapes

**Pills for what a finger presses; fields are not buttons.**
- Buttons, toggles, the tab bar and its tabs, the icon buttons and the Export button are full pills or circles. The notice is a 20px card. A shape tile's marker is 12px, as a segment track.
- Every text field is 12px (`{rounded.md}`) at any height.

**Radii nest.**
- Groups and the notice are 20px. The segment track is 12px, and its selected segment 7px, sitting concentric 5px in (the track's 1px border and 4px padding).
- The sheet (Export, Photo info or Settings) is 38px on all four corners when upright under 740px, concentric with an iPhone's screen corner from 8px in; the panel (from 740px, or on its side from 560px) is 20px.
- The drop overlay uses the same 38px with a dashed edge.

**Smooth where it fits.** The sheet, the panel, the groups, the shape tiles and their marker, and the drop overlay draw the print's smooth corner: CSS `corner-shape: squircle` at 1.81 times the radius above, the same curve as the print's within 0.2% of its radius. A control too short to hold it (a field or segment track, 36px tall at 12px; the selected segment; a Settings row's icon tile) stays round: the smooth curve that fits it is under a pixel from round. Pills and circles stay round. Where the browser has no `corner-shape` (Safari, until it ships), every corner is round.

**The print's corners are its own.** The photo's corners inside the frame are smooth, as iOS draws its own: each eases off its edges before it turns (Figma's corner smoothing at 90%, so the curve starts 1.9 radii from the corner) rather than a circle's abrupt start, as the owner's reference corner does. Their radius defaults to 5.4% of the photo's width (measured from the reference frames), in four steps: Square, 2.7%, 5.4% (Medium) and 8.1%. They are only rounded when the frame has a border.

## Components

### Buttons
Tactile pills that press in under the thumb.
- **Shape:** full pill (`{rounded.full}`).
- **Primary:** the inverse fill, at most one per surface: Choose a photo.
- **Secondary:** `surface-2` with a hairline, 34px: Install, on the Home Screen invitation, and Undo, in the notice after New photo. Export's Share is the large size, 50px, as tall as Save beside it.
- **Pressed:** scales to 0.97 and darkens with the `press` overlay, 150ms in. Disabled sits at 40% opacity and doesn't press.
- **Hover:** under a pointer that hovers (a mouse, a trackpad), a muted choice comes up to Ink: an unselected tab, shape tile or segment, and a field's Clear. Nothing else changes; a phone never shows it.

### Shape tiles
Frame has no chips. A choice of shape is shown as the shape.
- **Style:** equal columns across the line, no track. Each tile is a picture over its name in Control type, in Muted Ink.
- **Crop ratios: the photo itself.** Original, 1:1, the presets in their current orientation (4:5, 2:3, 9:16 or 5:4, 3:2, 16:9) and Custom, each the photo cut that way, its long side 40px, 2px corners, edged in a Hairline so a dark photo holds its shape on the dark canvas. The chosen one shows the box itself as it moves; the others show the centred cut a tap would give. A contact sheet of the photo: the choice is made by looking at what each ratio keeps. Custom with bad numbers draws a dashed outline instead.
- **Original** carries the photo's own ratio (3:2) over its picture, in mono on the media scrim.
- **Selected:** Ink, the name at 600, on a `control`-grey 12px marker that springs to it (420ms, ease-spring), as a segment's does. A tile presses in to 0.97. At 375px six crop tiles share the line, each 57px wide; "Original" measures 45px.

### Segmented control
- **Style:** a 36px `surface-2` track at 12px radius, with options in Muted Ink; its marker sits 5px in (the track's 1px border and 4px padding) at 7px, concentric.
- **Selected:** a single `control`-grey marker springs to the chosen option (420ms, ease-spring) with Ink text at 600. Segments are equal widths, but for Camera's, Crop's modes and Edit's filters, whose segments follow their words. At 36px:
  - Style (Frame, Slice, Photo only), Border (None, Thin, Medium, Thick) and Corners (Square, Small, Medium, Large), each after its title. Medium is the measured value, the default; Thin and Small are half of it, Thick and Large half as much again.
  - Camera (Off, Model, Model and exposure), after its title: its segments take what their words need, 4px from their edges, and share the rest, within the 270px a 375px phone leaves. Its words cut short inside the segment (`.seg-text`), so each still takes taps 44px tall.
  - Crop's Portrait and Landscape, 96px at the crop bar's end, each the shape drawn upright or lying
  - Settings choices, filling the rest of the row after its title.

  Each option takes taps out to its line's 44px, or its row's edges in a sheet. One Tab stop each, on the choice; the arrow keys move it. Dimmed to 40% (eased over 150ms), still read out as dimmed, where it doesn't apply (Corners while Border is None, Camera for a photo with no camera details, Portrait and Landscape for Original and 1:1).

### Cards / Containers
- **Corner style:** 20px (`{rounded.lg}`) for groups.
- **Background:** `surface`, with a 1px hairline.
- **Shadow strategy:** none; see Elevation & Depth.
- **Internal padding:** 56px rows: 10px, a 36px control, 10px, and 14px at the sides. Each row is its title (at least 4.5em, so the controls in a group start in line) and its control at the end. Row dividers are inset 14px from the leading edge.
- **Groups are for the sheets only.** The tools have no cards.

### Tools
The tools are bare lines on the canvas, with no cards or subtitles.
- **Lines:** 44px, a Body title of at least 4.5em (so every control starts in line), then its control. The tools have no switches: Place and Byline print what their fields hold. Fine print sits 8px under its control.
- **Crop** (where a photo opens): a bar, the mode, then the mode's control. The bar, the same in every mode, holds Rotate left and Flip horizontally at its start, round icon buttons (one of each, as Photos: three turns make a right one, a flip and two turns an upside-down one; whole pixels, the box turning with the photo; a turn shows the photo turning a quarter round from where it was, a flip shows it mirroring, 420ms on the ease-out); the box's size in the photo's pixels in the middle, in mono and Muted Ink (2000 × 1600), or with Custom its two fields around a mono colon; the box's way round at its end, Portrait and Landscape. The mode is a segmented control of words, each as wide as its word needs: Ratio, Straighten, Perspective. Ratio's control is the ratio tiles; the others' is the ruler, Perspective's with a two-way control beside it (Vertical, Horizontal, each drawn as what leans), as tall as the tiles, so a mode moves nothing above it: the photo straightened up to 45° either way, or its perspective corrected up to 30°. Moving the box brings the Reset crop pill onto the photo's bottom edge, in a thumb's reach; the hint pill teaches the drag until it has been made once. Either pill leaves as it came, fading as it shrinks to 0.9 (200ms, the iOS curve), never with a cut. In Straighten and Perspective, any angle brings the Reset angle pill there instead. While the ruler is held, the box's thirds become sixths, to judge a horizon by.
- **The ruler** (Crop's, after Photos'): degrees on a strip that slides under a fixed 2px Ink mark, the value over it in 13px mono Ink ("6.4°", "−2°"). A tick every degree in Muted Ink at 45%, every fifth taller and whole, with an 11px mono label under it. It fades out over its outer 30% at each end, as a scroller's edge does. A drag moves it 8px a degree in tenths, with a detent at 0; a double tap goes back to 0; released or stepped by a key, it settles on the ease-out. The one slider in the app, by the owner's choice: for angles, and for Slices, 2 to 20 in whole steps 28px apart, each numbered, settling on the nearest, a double tap back to 3.
- **Edit** (the photo's own look, whatever its Style): a line for each filter, its name the title, so all five show at once, what is on reads down the lines, and the first step turns a filter off. Diffusion and Halation say what they do in a muted line under them while they are on. With two or more on, a Reset filters pill sits at the photo's bottom edge, as Reset crop does. Everything Layout set stays, the frame, its caption or the slices; held, the photo shows without its filters ("Hold to compare" until it has been done once, then "Before" while held). On screen, from what changes the photo most to its finish: Black and white, Motion blur, Diffusion, Halation, Grain. Drawn in this order: Motion blur (None, Light, Medium, Heavy: level streaks, Medium the owner's reference) and Blur area (All, Background, Subject; unfolding under Motion blur as that is turned on and folding away as it is turned off, 320ms on the ease-out; the one chosen, Background or Subject, reads Finding… while it looks), on the print alone, as a crop is judged by sharp edges; then Diffusion (None, Light, Medium, Heavy: bright areas glow, Light as Ricoh's HDF) and Halation (None, Light, Medium, Heavy: film's red-orange ring round a light), on the print alone too; then Black and white (Off, Soft, Hard: Hard the owner's references, the sky white and the shadows black; Soft a gentler print), the photo in grey wherever it shows, the crop view and its tiles too; then Grain (None, Light, Medium, Heavy: one control, each step stronger and coarser). The titles' column takes the longest name (Black and white, 99px), and four steps share the rest by their words. The panel hugs its lines, as Crop's does, so the photo, its grain to judge, takes the room.
- **Layout:** Style, then Shape, first on Paper for a frame (Off, 1:1, 4:5, 2:3, 9:16: its paper grows to it, never cropping) and for slices (Off, 1:1, 4:5, 3:4: each image is cut to it out of the crop, and a drag slides them along it), as tiles of small drawn frames: a 1.5px outline, its long side 24px in a 28px box, for a frame with the photo a filled block inside; then, for a frame, two pages to swipe between, Paper and Caption, each under its name (a section label). Two 7px dots at the tool's foot say which is on (Ink, the other at 50%, so both show at 3:1), as the Home Screen's; a tap on one goes to its page.
  - Style: Frame, the print in its frame (first, and where a photo opens); Slice, the photo alone cut into 2 to 20 columns, set on a ruler like Straighten's in whole steps (3 to start), each a carousel's shape if chosen (Shape: 1:1, 4:5, 3:4); or Photo only, no style: the photo alone, as cropped (whole and upright, with no Edit look, it goes out as it came in, only its metadata removed). Under Slice and Photo only, a note says what it will export, in place of the frame's list. Photo only has nothing to set, so its panel hugs Style and the note and the photo grows into the room; Style slides down to the tab bar and back (350ms, the iOS curve).
  - Paper: Shape, Border, Colour (White, Slate, Sky, Mist as a segmented control, names only, as the print shows the colour; dimmed while nothing surrounds the photo) and Corners. Shape's paper grows to exactly its shape, the print centred and the tight side keeping its border; it adds paper, never crops.
  - Caption, what it prints: Camera (Off, Model, Model and exposure; dimmed at Off for a photo with neither, as nothing prints); then, last, the two fields typed into: Place, its name in a field, filled from OpenStreetMap as a photo with GPS opens with its street and town ("Kreuzstraße, Leipzig"; the town alone when both don't fit), with a locate button after it that names the place again (dimmed for a photo without GPS); Byline, "{date} · {credit}": the photo's day ("December 2, 2026") and the photographer's name or @handle (the photo's own EXIF Artist, else its Copyright, else the one in Settings), a change here for this photo alone, with a button after it (a magic wand) that puts the photo's back (dimmed for a photo with neither). Each field stops at what its line holds on this photo's print, at any border, so no line is ever broken or cut; full, a note under it says so ("Its line on the frame holds 44 letters."). A paste too long is cut at its last whole word, never inside one, and neither field spellchecks or autocorrects (street names and handles aren't words).
- A pinch or drag on the framed print changes the crop; the Reset crop pill then sits at the photo's bottom edge, above the paper and its caption. What the file carries is not a tool: removing it lives in the Export sheet, and what the original carries in its own sheet.

### Inputs / Fields
- **Style:** `surface-2`, a hairline, 12px radius, body type; 36px as a line's control (Place, Byline, the custom ratio). The custom ratio fields set JetBrains Mono and centre their text around a mono colon. An empty or bad number edges only its own field in Signal Red at once (and marks it `aria-invalid`); the error words come under the tiles once focus leaves the two fields, so a field emptied to be retyped doesn't move the photo.
- **Focus:** no ring, from a tap or the keyboard, as GR III's components (the owner's choice: some phone browsers ringed a tapped control). A text field shows its caret, in Ink. In the crop view the photo takes focus: arrows move the box (Shift for bigger steps), plus and minus resize it. Cmd, Ctrl and Alt combinations stay the browser's.
- **Toggle:** a 52 × 32 pill, `control` grey when off (on Light, edged inside in Faint Ink so it can be found on a white row) and the ink fill when on. Its knob slides in 0.2s. It takes taps out to its row's 56px height. Only the sheets have toggles.
- **Arrivals:** a field's Clear comes in with the first letter typed, from 0.6 scale and transparent, in 150ms (CSS `@starting-style`, in a focused field only, so it doesn't replay each time its tool comes back into view).
- **No sliders**, but the ruler. A setting with a few good values is a segmented control of them; a drag to an exact percentage was more choice than a print needs. An angle is the exception: it is judged by eye, against the photo, in tenths.

### Navigation
The tab bar and the top band.
- **The tab bar:** a 56px floating pill (`surface-float` with a `control` edge) at the leading edge, hugging the three tools that shape the picture (Crop, Layout, Edit), each a 46 × 40 icon tab in Muted Ink, 4px apart.
- **The current tab:** opens into an inverse pill with its name beside the icon; the old one folds back as the new one opens (320ms). A pressed tab takes a light ink wash. A finger sliding across the bar switches as it goes.
- **Export:** a 56px floating pill at the trailing edge, its share glyph and its name in Control type at 600, so it reads as the way out and not as another tab. It opens the Export sheet.
- **Placement:** the tab bar never moves, whatever the tool.
- **The top band:** the title in Display type 4px inside the gutter (20px from the edge on a phone, 36px from 740px, 68px on a desk): the photo's name, or Frame with none open. It is centred on a 52px band with the output's size under it. On the trailing edge, New photo (the one it replaces comes back with Undo) and Photo info (an info glyph; the original's metadata and file, in the sheet) once a photo is open, then Settings, always at the end. There is no Close. All are 36px `surface-2` icon buttons, 8px apart, each with a 44px hit area.
- **Preview:** a tap on the framed print (Enter or Space from the keyboard) shows the output alone, filling the screen inside the safe areas, with one line under it in Muted Ink, 12px at 500: "Tap anywhere to close" ("Click" with a mouse), centred over the home indicator. It fades in once the print has landed. A tap anywhere or Esc leaves it; the line is a button, so a keyboard and VoiceOver have a way out. Going in, the print travels and grows to the middle (350ms, the iOS curve) while the editor fades around it (220ms, ease-out); coming out reverses it. A view transition, so it cuts where they don't exist, and with Reduce Motion. A finger that moves less than 6px is a tap and moves nothing; past that it drags the photo, as before. The crop view takes no tap.

### Export button (signature)
The primary pill opens the Export sheet. It keeps one width (at least 112px) whatever its name, so the dock never moves.
- **While exporting:** the sheet closes and the print travels to the middle of the screen, as in Preview, whatever the tab. What is still to export lies in shade (`media-scrim`, with a 1px `on-media` edge), and the shade slides off the bottom as the rows are done, so the finished print comes out from under it; sliced, each image in its turn. It glides between the encoder's steps and only ever goes forward, once per export. Under the print, one 44px line: "Exporting" ("Exporting 3 images") in Muted Ink, the percentage in mono count type, and Cancel in Ink at 600; Esc cancels too. Done, the print travels back to the editor. The original's bytes, reused, take no time and show none of this. With Reduce Motion the print and the shade move without gliding.
- **Done:** the notice confirms the result and what the file kept ("Shared." over "4480 × 6940 · Display P3 · no metadata · 3.4 MB"): its colour profile is the one the file is in, Display P3 or sRGB, or the original's own when its bytes go out untouched.
- **When iOS needs a fresh tap to share:** its name turns to Share and a 7px accent lamp pulses near its top end; the tap shares at once, without the sheet.

### Notice
- **Style:** a floating-chrome card (20px corners) with a 20px ink icon, a title in body-strong ("Shared.") and a muted note. A failure sets its title and glyph in Signal Red ("Couldn’t open this photo."). After New photo it reads "New photo opened." beside a photo glyph, with Undo (⌘Z too) at its end.
- **Place:** 8px under the status bar; the one with Undo lies under the top band, over the photo (centred on it beside a side panel), as wide as its words, and comes and goes there with a 16px slide and a fade, so it never covers Photo info or Settings.
- **Motion:** it springs in from above, 8px under the status bar (320ms, ease-spring), stays 3.2s (10s with something to act on: Undo, or the invitation to the Home Screen, its action a secondary Button at its end) and leaves upward (240ms); a tap sends it the same way, sooner. It swipes away too, following the finger: up past 24px (leaving upward from there), or left or right past 80px or on a flick (sliding off that side as it fades); short of that it springs back, and a swipe is never a tap, so it can't run Undo. Its way out waits while a finger, the pointer or keyboard focus is on it. A failure stays until tapped, with a close glyph at its end. Hidden live regions read every notice out: a failure at once as an alert, the rest politely. It is absolutely placed, never fixed, so iOS never colours the status bar from it.

### Sheet: Export, Photo info and Settings
- **Style:** a `surface` dialog with a `control` edge and 38px corners, floating 8px from the sides and the bottom, a 56 × 5 grabber, then a 52px head row (the title in Headline type, a Close icon button). Close always shows; on a phone the grabber does too, and pulls the sheet down to close; from 740px, or with a mouse, there is no grabber. Its body: a plain block 16px in from the sheet's sides that scrolls under the fixed grabber and head (its groups never shrink). Each section label sits 6px in, in a 32px row 12px above its group, 24px between sections. Groups of 56px rows with 32px `surface-3` icon tiles; a choice fills the rest of its row after a 4.5em title, so the controls in a group start in line. Notes sit 8px under their group.
- **One dialog, three faces.** Export opens from the Export button, Photo info from the info button, Settings from the gear; each sets the title, and the same body, detents and motion serve all three.
- **Export contents:** the readout in mono under its title, following every choice below; a picture of exactly what comes out, frame, slices or photo alone, at most 22% of the screen's height (88 to 200px), so an export straight from Crop shows its frame first; Metadata (Remove metadata, first, so it is in sight at the sheet's first height); File (Format: JPEG or PNG; Quality: High q92, Medium q80, dimmed for PNG), with its note. Under the list, clear of the home indicator, the actions as block buttons: on iOS Share alone, across (its sheet saves to Photos; a download only reaches Files); elsewhere Save, a download, primary (an Android gallery shows Downloads), with Share beside it, as wide, where the browser can share files. Either closes the sheet and starts the export.
- **Photo info contents:** Metadata (location, altitude, when, camera and lens with their serials, exposure, mode, software, artist, copyright, description: whichever it has), with a note on whether the export keeps it; File (Format and size, Pixels, Colour profile).
- **Settings contents:** Appearance (Theme), Print (Credit: your name or @handle, set once, printed under a photo that doesn't carry its photographer's name, with Clear), Privacy (Usage, the anonymous counts: Off or On, then two notes: photos stay on the device and only a location is sent, to name its place; what the counts hold), About (Version, from the service worker's cache name; Made by, Source code, Licence and Report a problem, each a link out to GitHub with an arrow), then a note, no warranty, and at the foot the colophon (OpenStreetMap attribution; the libraries' and fonts' licences; camera names as their owners' trademarks).
- **Placement:** upright under 740px, two detents: it opens at medium (its top 48% down) and drags up to large (10px under the status bar); between them it follows the finger and settles on the nearer one, and pulled down from medium it closes. Export is short, so it opens as tall as its content, whole at once, and only drags down, to close. From 740px, and on its side from 560px, a right-hand panel, 400px, 16px from the right edge and `--float-y` from the top and bottom (16px past the larger of the top and bottom insets), 20px corners. Export's panel is as tall as its content, at the foot, by the Export button. A phone on its side gets the panel, with its grabber and no detents.
- **Backdrop:** the canvas at 70% with a 6px blur on a phone; the wide scrim (no blur) wherever the sheet is the 400px right-hand panel.
- **Motion:** it rises in 350ms on the iOS curve and drops out in 220ms. On a phone it follows the finger from the grabber, the head, or a list scrolled to its top: up from medium to large, down from large to medium, and down from medium (or on a phone on its side, which has no detents) to close, past 120px or on a flick. Short of that it springs back. The panel comes in from 40px right. The theme cross-fades where View Transitions exist.

### The print (signature)
The product's output, drawn on canvas by `frame.js`.
- **Layout:** an even paper border around the photo, set in four steps of the photo's width: None, 3%, 6% (Medium, the measured) and 9%. The photo's corners are rounded as described in Shapes.
- **Caption:** Rows, the owner's P: all mono on the line's edges, two rows, never more. The camera's name and the place ("RICOH GR III" · "Kreuzstraße, Leipzig"), then its exposure and the byline ("28mm   ƒ/2.8   1/60s   ISO 160" · "December 2, 2026 · @majid"). A side missing leaves its place empty, and with no camera details the right side starts at the left edge; with nothing at all, the border runs even all round. The byline starts as the photo's day and who took it, "{date} · {credit}"; its field takes any words instead. A hidden detail leaves no gap. Every line is one line: the Place and Byline fields stop at what their line holds on this photo's print at any border (44 and 29 letters for a GR III photo, whose name and exposure sit beside them), Clear in each.
- **Edges:** each line keeps to its edge and is cut short with an ellipsis 1.33% inside it (at Thin and None, 5.2% from the paper's).
- **Colours:** the print colours above, never interface tokens.
- **Motion:** a choice that reshapes the preview eases into its new shape instead of cutting: in the crop view the box moves to a new ratio, a turn or Reset; in the framed view, a Border, Corners, Fit, Camera, Place or Byline choice reshapes the paper while the print stays centred. It runs 320ms on the ease-out (`cubic-bezier(0.22, 1, 0.36, 1)`) and starts from what is on screen, so a second choice mid-way never jumps. A drag follows the finger with no ease. With Reduce Motion or Reduce Motion it lands at once.
- **Between views:** a change of tab or of Style (Frame, Slice, Photo only) holds the photo still and changes what is around it: the new drawing starts with its photo where the old one's was and settles into place (350ms, the iOS curve), while the old drawing rides along on top and dissolves (the CSS `ease`). Where the new drawing reaches past the old one (paper coming in), it fades in during the first half and the old one fades in the second, so the photo never dims; the stage clips both. The rest of the screen changes at once, so the Style marker and the tab bar's pill slide as they do anywhere; only the Style's own groups fade in where they stand (220ms, ease-out), as a Crop mode's control does (the ratios, a ruler) and Custom's two fields in the size's place. Nothing above them moves. Export's words fade as they change (Export, the percentage, Share; 150ms). The canvas animates itself, not a view transition: WebKit snapped the controls changed inside one. It cuts with Reduce Motion and with Reduce Motion.

### Crop overlay (signature)
In the crop view, the whole photo shows with the crop box over it:
- outside the box: dimmed with 60% black
- inside: a rule-of-thirds grid of 1px lines at 35% white, edged by a 1.5px white line
- corners: 4px round white handles with 18px arms, inset 7px, and a dark halo so they read on a bright photo

The box moves when dragged from inside and resizes from a dragged corner, and a pinch resizes it too. The cursor follows: move inside, a diagonal resize over a corner.

### Hint pill
- **Style:** a pill over the photo's centre in the media set (`media-scrim`, `on-media` text). One beside Layout's dots, on the canvas, takes `surface-3` and Ink at 11px.
- **Purpose:** each explains one gesture until it has been done once. Crop's shows until the first drag, its arrow icon nudging the way a finger would. On a narrow photo the words wrap, and the icon takes a line of its own, centred above them. Layout's two come one at a time: "Swipe for the caption" ("Click a dot for the caption" with a mouse) beside the dots until Caption has been seen; then, from the next visit on, "Tap to see it full screen" on the framed photo. Where both pages show at once only the second shows.

### Empty state
- **Drawing:** the app icon's two corner marks in Faint Ink (24px, 4px round-capped strokes) at the corners of a 3:2 frame, at most 320px wide: an empty viewfinder. The title ("No photo yet"), the line under it ("Drag a JPEG, PNG or DNG here.": what opens, and that a drop anywhere on the window opens it; on a phone, which has nothing to drag, "A JPEG, PNG or DNG, from Photos or Files.") and Choose a photo sit centred inside.
- **Motion:** at each launch the marks draw themselves along their stroke, top-left at 120ms and bottom-right at 240ms, each over 600ms on an ease-out. With Reduce Motion or Reduce Motion they are there from the first frame.
- **The viewfinder opens:** as a photo comes in over the frame, it grows out of the frame into its place, at its own shape, while the two marks fly out to its corners (the crop box's in the crop view, the photo's on the print) and fade over the second half, both 350ms on the iOS curve. A photo reopened at launch, or opened while the marks still draw, comes in without them. With Reduce Motion or Reduce Motion it cuts.
- **What comes with a photo** fades in as it does (220ms, ease-out): its name in the top band, New photo and Photo info, the tab bar and Export; the empty screen's title the same way back.
- **Opening the first photo:** the frame holds. After 120ms its words and button hide and the spinner takes their place inside the marks, so a failed open never draws the marks again.

### Home Screen invitation
- In a browser tab, once, after the first export that was saved or shared: a notice that takes the place of the export's own as that leaves, with its icon, a title, the way there and Dismiss. It stays 10s, as Undo's does, and doesn't come back. On iOS it gives the steps as that browser words them (Safari 26 on iPhone: "Tap ••• › Share › Add to Home Screen.", the ••• read as More; an app's own browser: "Open Frame in Safari"); where Chromium offers its install prompt, "Install Frame" with an Install button. Never in the installed app, after a cancelled or failed export, or before the first.

### App icon
- **Drawing:** two corner marks in Print Paper (`#f3f1ed`, 28px round-capped strokes on a 512px canvas) framing an empty space, on Darkroom Black. Nothing else.
- **Shape:** a rounded square, corners 3.5/16 of the width, for the favicon and the 192 and 512 PNGs. The Home Screen icon (`icon-180.png`, apple-touch-icon) and the maskable PNG are the same drawing on a full, opaque square, since iOS and Android apply their own mask (iOS fills a transparent corner with black); the marks sit inside the maskable safe zone. The manifest's `id` is `/frame/`, the identity installs already have (`./` would resolve to the site's root: another app).
- **Source:** `icons/icon.svg`; the PNGs are rendered from it.

## Do's and Don'ts

### Do:
- **Do** build from the GR III components (`window.GR3`) and tokens. Frame's own CSS is for layout, the tab bar, the sheet, the notice, the overlays and motion.
- **Do** keep the photo the largest thing on screen. The phone's tool panel holds a fixed height so the photo never jumps as tabs change.
- **Do** set every readout in JetBrains Mono, with spaced middle dots between values: "JPEG · 6720 × 5598 · no metadata". A readout that wraps breaks after a dot, never inside a value (`dots()` in app.js), and any text that wraps leaves no lone word on its last line (`text-wrap: pretty`).
- **Do** make what a finger presses a pill or circle that presses in to 0.97 (buttons, icon buttons, Export); shape tiles press in too; tabs take an ink wash instead.
- **Do** spring selection markers (420ms, `cubic-bezier(0.32, 1.25, 0.5, 1)`), and run sheets on the iOS curve (`cubic-bezier(0.32, 0.72, 0, 1)`).
- **Do** keep a row's place when its control doesn't apply (dim it to 40%), and keep a control that only serves another in its place too, dimmed while that one has nothing to act on (Colour while nothing surrounds the photo, the locate button for a photo without GPS, the Byline's button for a photo with neither a date nor a credit).
- **Do** show an export's progress on the print itself, with a way to cancel, and confirm the result with the notice.
- **Do** hide every scrollbar: a list that scrolls shows it by its fading edges, as an app's does.
- **Do** let Reduce Motion land everything at once; only the spinner keeps turning, slowed to 2.4s.

### Don't:
- **Don't** add a control, a line of text or a feature that isn't needed. Minimal is the owner's first rule.
- **Don't** add hue to the chrome. Signal Red, with words, is the only colour the interface carries.
- **Don't** put drop shadows or glass on chrome. Blur belongs only behind overlays and over the photo.
- **Don't** use theme tokens over the photo. Use the media set.
- **Don't** let print colours or measurements follow the interface. They live in `PAPERS` and `K` in `frame.js`.
- **Don't** make the mono face bold, or set uppercase outside section labels.
- **Don't** let the document scroll or zoom, or let controls stretch past 560px on an iPad.
- **Don't** draw a focus ring: no control shows one, from a tap or the keyboard (`:root :focus { outline: none }`).
