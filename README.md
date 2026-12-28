# Frame

Frame puts a photo in a clean frame with its camera details below it. It can also cut a photo into equal slices for a carousel, or only strip its metadata.

<p align="center"><img src="docs/app-crop.jpg" width="203" alt="Frame on an iPhone, in the Crop tool: the photo with a 16:9 crop box over it, Rotate, Flip and the box's size under it, the ratio tiles (the photo cut each way), and the tab bar and Export at the bottom."> <img src="docs/export.jpg" width="560" alt="A photo of a steel stair tower against a blue sky, in a white frame. Under it: RICOH GR III, then 28mm, f/2.8, 1/60s, ISO 160 on the left and Berlin, Germany, Dec 2026 on the right."></p>

**Open it:** https://aefmr.app/

It is made for an iPhone or iPad. In Safari, use Share → Add to Home Screen to install it like an app. After the first visit it works offline, all but naming a photo's place and, the first time after each update, blurring only the background. It also runs in a desktop browser, where you can drop a photo on the window.

## What it does

- **Crop:** to the photo's own ratio, 1:1, 4:5, 2:3, 9:16 (or the other way round) or your own; turn it a quarter at a time, mirror it, straighten it, and correct its perspective, vertical and horizontal. Straightening and correcting resample the photo; turns and flips move whole pixels.
- **Frame:** the print on White, Slate, Sky or Mist paper, with four border widths and four corner sizes.
- **Shape:** the frame's paper grows to 1:1, 4:5, 3:4, 2:3 or 9:16, so the whole print shows. The photo is never cropped.
- **Details:** camera (alone, or with its exposure), place and date, and a credit under the photo. The place is the town the photo was taken in (or its street and town), from its location, printed with the date: "Leipzig · Dec 2026". Settings has the formats for both. The credit is the name you set once in Settings, or the photographer named in the photo. Each can be retyped. Each detail can be left off, and none ever runs onto a second line.
- **Caption:** Rows, two mono rows on the frame's edges: the camera and the place with its date, then the exposure and the credit. Tap one on the frame to change it, reset it or remove it.
- **Slices:** the photo alone, cut into 2 to 20 equal columns for a carousel, each 1:1, 4:5 or 3:4 if you choose.
- **Photo only:** no frame and no slices: the photo alone, as cropped and edited; untouched, only its metadata is removed.
- **Edit:** motion blur (Light, Medium or Heavy; of the whole photo, or of the background with the subject sharp), highlight diffusion (Light, Medium or Heavy: bright areas glow, as with Ricoh's HDF filter), halation (Light, Medium or Heavy: film's red-orange ring around bright lights), the photo in black and white (Soft or Hard contrast), and film grain (Light, Medium or Heavy), over the photo alone.
- **Metadata:** see what the original carries, and remove all of it, or only its location, when you export.

It opens JPEG, PNG and DNG. For a DNG it uses the full-size JPEG the camera stored inside it.

## Your photo stays as it is

- The photo's pixels and colours are never changed, unless you choose Motion blur, Highlight diffusion, Halation, Black and white or Grain. The export is full resolution and keeps the photo's colour profile.
- Exports carry no metadata (EXIF, GPS, XMP) unless you set Remove to Location, which keeps the EXIF without its GPS, or to None.
- If you don't crop, rotate, flip, straighten, correct, add a frame or slice, or choose Motion blur, Highlight diffusion, Halation, Black and white or Grain, and quality is High (or PNG is chosen), the export keeps the original JPEG data byte for byte.
- Export is JPEG at High or Medium quality, or PNG.

## Privacy

Your photos are edited in your browser: no account, no photo upload. The photo you have open is kept on your device, so it is still there when you come back; opening another photo replaces it. Two things leave it, besides Cloudflare's own visit counts below. When you open a photo with a GPS position, Frame sends that position to [OpenStreetMap Nominatim](https://nominatim.org) to look up the place name, and again if you reset a place that has no name yet. And Frame sends anonymous usage counts to its own server on Cloudflare, so its maker can see how many people use it and what for: that it was opened, for the first time that day, week or month, on which kind of device (iPhone, Mac…), from the Home Screen or a browser; and with each export, its Style and filters. They are only added to daily totals, with no cookie, no ID and no IP address stored, and never hold anything of your photos. To tell a new day, Frame keeps the last date it was counted on your device. Turn them off in Settings › Privacy, which deletes that date too. Separately, Cloudflare, which hosts Frame, counts visits with its own [Web Analytics](https://developers.cloudflare.com/web-analytics/about/): the page, country, browser, system, kind of device, the site that linked here and loading times, with no cookies. The Settings switch doesn't turn that off; a content blocker does.

## Development

There is no build step and no dependencies to install. The files in the repo are the files that get served.

```bash
python3 -m http.server 8765 --bind 127.0.0.1   # then open http://127.0.0.1:8765
node test.js                                   # checks frame.js
node test-jpeg.js                              # checks jpeg.js
node test-count.js                             # checks functions/, the usage counter
```

A push to `main` deploys to Cloudflare Pages. Bump the version with every change (`VERSION` in `sw.js` and `BUILD` in five files, one command in AGENTS.md), or installed copies keep the old files. [AGENTS.md](AGENTS.md) explains how the code is laid out and the rules it keeps. [DESIGN.md](DESIGN.md) is the design system, and [PRODUCT.md](PRODUCT.md) says what Frame is for.

## Credits

- Finds a photo's subject with [U²-Net](https://github.com/xuebinqin/U-2-Net) (Apache 2.0) on [ONNX Runtime](https://onnxruntime.ai) (MIT), on your device.
- Built with [React](https://react.dev) and [exifr](https://github.com/MikeKovarik/exifr) (both MIT).
- Set in [Inter](https://rsms.me/inter/), [JetBrains Mono](https://www.jetbrains.com/lp/mono/) and [Vazirmatn](https://github.com/rastikerdar/vazirmatn) (SIL Open Font License 1.1).
- Place names © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

Social logos from [Font Awesome Free](https://fontawesome.com) (CC BY 4.0).

Camera names and logos are trademarks of their owners.

## License

[MIT](LICENSE) © 2026 Majid Rouhi. Provided as is, without warranty of any kind. Keep your original photos.
