# Frame

Frame puts a photo in a clean frame with its camera details below it. It can also cut a photo into equal slices for a carousel, or only strip its metadata.

<p align="center"><img src="docs/app-crop.jpg" width="203" alt="Frame on an iPhone, in the Crop tool: the photo with a 16:9 crop box over it, the ratio chips under it, and the tab bar at the bottom."> <img src="docs/export.jpg" width="560" alt="A photo of a steel stair tower against a blue sky, in a white frame. Under it: RICOH GR III, then 28mm, f/2.8, 1/60s, ISO 160 on the left and Berlin, Germany, Dec 2026 on the right."></p>

**Open it:** https://mrouhi13.github.io/frame/

It is made for an iPhone or iPad. In Safari, use Share → Add to Home Screen to install it like an app. After the first visit it works offline. It also runs in a desktop browser, where you can drop a photo on the window.

## What it does

- **Crop:** free, or to a fixed ratio (1:1, 5:4, 3:2, 16:9 or your own).
- **Frame:** none, a light frame with an adjustable border and corner radius, or slices.
- **Fit:** the frame's paper grows to Instagram's 1:1, 4:5, 3:4 or 9:16, so the whole print shows. The photo is never cropped.
- **Details:** camera, exposure settings, place, date and time under the photo. Each can be turned off, the place can be edited, and the date and time have a few formats.
- **Slice:** up to 5 × 3 equal parts of the photo alone.
- **Metadata:** see what the original carries, and remove it when you export.

It opens JPEG, PNG and DNG. For a DNG it uses the full-size JPEG the camera stored inside it.

## Your photo stays as it is

- The photo's pixels and colours are never changed. The export is full resolution and keeps the photo's colour profile.
- Exports carry no metadata (EXIF, GPS, XMP) unless you turn Remove metadata off.
- If you don't crop, add a frame or slice, and quality is High, the export keeps the original JPEG data byte for byte.
- Export is JPEG at High, Medium or Low quality, or PNG.

## Privacy

Everything happens in your browser: no account, no upload, no tracking. The one exception: when you turn Place on for a photo with a GPS position, Frame sends it to [OpenStreetMap Nominatim](https://nominatim.org) to look up the place name.

## Development

There is no build step and no dependencies to install. The files in the repo are the files that get served.

```bash
python3 -m http.server 8765 --bind 127.0.0.1   # then open http://127.0.0.1:8765
node test.js                                   # checks frame.js
node test-jpeg.js                              # checks jpeg.js
```

A push to `main` deploys to GitHub Pages. Bump `VERSION` in `sw.js` with every change, or installed copies keep the old files. [AGENTS.md](AGENTS.md) explains how the code is laid out and the rules it keeps. [DESIGN.md](DESIGN.md) is the design system, and [PRODUCT.md](PRODUCT.md) says what Frame is for.

## Credits

- Built with [React](https://react.dev) and [exifr](https://github.com/MikeKovarik/exifr) (both MIT).
- Set in [Inter](https://rsms.me/inter/) and [JetBrains Mono](https://www.jetbrains.com/lp/mono/) (SIL Open Font License 1.1).
- Place names © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

Camera names are trademarks of their owners.

## License

[MIT](LICENSE) © 2026 Majid Rouhi. Provided as is, without warranty of any kind. Keep your original photos.
