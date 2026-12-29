# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Photographers who share their photos from an iPhone or iPad. That means anyone, with any camera: a camera's JPEGs, an iPhone's own shots, or the preview inside a RAW file. A typical moment: they've just brought a photo onto the phone and want it ready to post, or to keep in Photos, in under a minute, without a desktop editor.

## Product Purpose

Frame puts a photo in a frame with its camera details below it. Frame can also cut a photo into equal slices for a carousel, or only strip its metadata.

Success means three things:
- the frame looks finished and exact, as if it came with the photo
- it is full resolution, with colours exactly as shot, unless a look was chosen in Edit
- it carries no metadata unless the person chose to keep it

## Positioning

Three things together set Frame apart:
- **A measured frame.** The frame's proportions were measured from the owner's reference frames; they are not a loose template.
- **An untouched photo.** The photo's pixels and colours pass through unchanged, and only the frame is added. Only Straighten and Perspective, when used, resample it, and Edit's filters, when chosen, change it.
- **Private by default.** Removing metadata is on by default, and the work happens in the browser, with no account and no upload of photos.

## Operating Context

- Most people install it to the Home Screen and open it standalone, on an iPhone or iPad, in either orientation. A desktop browser is a secondary use, with drag and drop.
- Photos come in from the Photos library or Files. For a RAW file, Frame uses the full-size JPEG preview stored inside it.
- Exports leave through the iOS share sheet, mostly to Instagram (posts, carousels, Stories) or to the Photos library.
- After the first load it works offline, all but naming a photo's place and, the first time after each update, blurring only the background.

## Capabilities and Constraints

**Tools:**
- **Crop:** to the photo's own ratio, a fixed one (1:1, 4:5, 2:3, 9:16, or turned), or a custom W:H, typed or drawn by hand, and locked to hold while the box is resized; turned a quarter at a time, mirrored, straightened (±45°), and its perspective corrected (vertical and horizontal, ±30°).
- **Frame:** the photo alone, or the print in its frame with its caption in two mono rows on the edges (Rows) on one of four papers (White, Slate, Sky, Mist), with four border widths and four corner sizes.
- **Shape:** what is posted, asked once, in Layout. The frame's paper grows to exactly 1:1, 4:5, 3:4, 2:3 or 9:16, with the print centred on it. It adds paper only and never crops the photo.
- **Details:** camera (alone, or with its settings), place and date, and a credit, each of which can be left off. The place, the photo's town (or street and town), is looked up from its GPS as it opens and printed with the date, "Leipzig · Dec 2026", in the formats chosen in Settings; the credit under it is the name set once in Settings, else the photo's own Artist or Copyright. Each takes any words, with a button that puts the photo's back. Every printed line stays one line: each field stops at what its line holds.
- **Slices:** the photo alone cut into up to 20 columns, each a carousel's shape if chosen (1:1, 4:5, 3:4), a Style beside the caption's two.
- **Photo only:** a Style too, the photo alone: whole and upright, it goes out as it came in, only its metadata removed (and with Edit's filters, when chosen).
- **Edit:** the photo's own look, whatever its Style: Motion blur (None, Light, Medium, Heavy; Medium matched to the owner's reference; Blur area: All, Background, the subject found on the device and kept sharp, or Subject, it alone blurred), Diffusion (None, Light, Medium, Heavy: bright areas glow, Light as Ricoh's HDF filter), Halation (None, Light, Medium, Heavy: film's red-orange ring round bright lights), Black and white (Off, Soft, Hard, matched to the owner's references) and Grain (None, Light, Medium, Heavy: film's, one control), over the photo alone.
- **Metadata:** remove all of it (the default), its location alone, or none, in the Export sheet beside Format and Quality, since it is about the file that leaves. What the original carries has its own sheet, from the top band.

**Export:** JPEG by default, at High or Medium quality (High unless changed), with PNG as an option. When nothing drawn changes and quality is High (or PNG is chosen), the original JPEG data is kept byte for byte.

**Hard constraints from the owner:**
- No page pinch zoom.
- Exports have zero metadata by default.
- Colours are never changed, except by Edit's filters (Motion blur, Highlight diffusion, Halation, Black and white, Grain), when chosen (the owner's choice, December 2026).
- The frame's border and corners must match the owner's reference frames. The caption is the owner's own design, Rows (December 2026).

**Technical limits:**
- iOS caps a canvas near 16.7 MP, while exports reach about 35 MP, so exports are rendered and encoded in strips.
- Frame is a static site, its only backend two small functions for the usage counts, open source under the MIT licence. It is served from Cloudflare Pages, at https://aefmr.app/.

**Network:** when a photo with GPS opens, and when a place it has no name for is reset, its coordinates are sent to OpenStreetMap Nominatim to look up a place name. Anonymous usage counts go to Frame's own server unless Settings › Privacy turns them off (on by default, the owner's choice, December 2026): opens, people per day, week and month, the kind of device, Home Screen or browser, and each export's Style and filters. Cloudflare's own Web Analytics, which the host adds to the live page, counts visits too (page, country, browser, system, kind of device, referrer, loading times; no cookies), and that setting doesn't stop it (kept on, the owner's choice, December 2026). Nothing else leaves the device. The open photo and its edits are kept on the device (IndexedDB) so a relaunch opens where it was left; opening another replaces them.

**Undecided:**
- Batch framing of several photos at once.

## Brand Commitments

- The product's name is Frame.
- The app's interface uses the owner's GR III design system, a copy of which lives in `vendor/`.
- The frame's border and corners follow the owner's reference frames, whose measurements are recorded as `K` in `frame.js`.

## Evidence on Hand

- **Reference frames:** `~/Downloads/IMG_1570.jpg` and `~/Downloads/2026-12-04 20.18.22.png`, on the owner's machine and not in the repo.
- **Not available:** there are no user numbers, testimonials, reviews or press. Don't invent any.

## Product Principles

1. **The photo is untouchable.** Frame adds a frame around the photo and never alters the photo itself, save for the looks the person chooses in Edit.
2. **Private by default.** Anything that leaves the device or stays in the file is visible to the person and under their control.
3. **Faithful over flexible.** Matching the owner's reference frames precisely matters more than adding styling options.
4. **Phone in hand first.** Every flow works one-handed on an iPhone, and adapts to landscape and iPad. Desktop is a bonus.
5. **Any camera reads right.** Every camera maker's EXIF produces a correct, tidy caption.
