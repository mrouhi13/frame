// Frame: the app screen, built from the GR III components (window.GR3).
(function () {
  'use strict';
  const { useState, useEffect, useLayoutEffect, useRef } = React;
  const h = React.createElement, G = window.GR3, F = window.Frame;

  // No page zoom: iOS ignores user-scalable=no, so cancel its pinch gesture too.
  document.addEventListener('gesturestart', (e) => e.preventDefault());

  const fontsReady = Promise.all(['400', '500'].map((w) => document.fonts.load(w + ' 20px "JetBrains Mono"', 'Aƒß')));
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  const DEFAULTS = {
    frame: true, theme: 'light', border: 4, dateFormat: 'mdy', clock: '12', custom: ['4', '3'],
    show: { camera: true, settings: true, location: true, date: true, time: true },
  };
  function loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem('frame:settings')) || {};
      return Object.assign({}, DEFAULTS, s, { show: Object.assign({}, DEFAULTS.show, s.show) });
    } catch (e) { return DEFAULTS; }
  }
  const SAMPLE_DATE = new Date(2026, 11, 2, 16, 8);
  const FORMATS = Object.keys(F.DATE_FORMATS);

  async function readPhoto(file) {
    const buf = await file.arrayBuffer();
    // From the bytes, not the File: exifr's chunked file reading misses the EXIF of a GR III DNG.
    // translateValues off keeps Orientation a number.
    const exif = await exifr.parse(buf, { icc: true, translateValues: false }).catch(() => null);
    const e = exif || {};
    // A RAW (DNG) shows the camera's full-size JPEG inside it; its details still come from the DNG.
    let bytes = new Uint8Array(buf), image = file;
    const raw = F.rawPreview(bytes);
    if (raw) {
      bytes = F.withOrientation(raw.jpeg, raw.orientation);
      image = new Blob([bytes], { type: 'image/jpeg' });
    }
    // Keep the photo's own colour space: Display P3 photos are drawn and exported in P3 with their own profile.
    // shortcut: other wide profiles (Adobe RGB) are converted to sRGB; embed a P3 profile to keep more of them.
    const icc = F.jpegICC(bytes);
    const p3 = !!icc && /P3/i.test(e.ProfileDescription || '');
    const colorSpace = p3 ? 'display-p3' : 'srgb';
    const url = URL.createObjectURL(image);
    const img = new Image();
    img.src = url;
    await img.decode();
    const W = img.naturalWidth, H = img.naturalHeight;
    // A small copy for the live preview, so dragging never redraws the full photo.
    const scale = Math.min(1, 2048 / Math.max(W, H));
    const preview = document.createElement('canvas');
    preview.width = Math.round(W * scale);
    preview.height = Math.round(H * scale);
    preview.getContext('2d', { colorSpace }).drawImage(img, 0, 0, preview.width, preview.height);
    const date = e.DateTimeOriginal instanceof Date ? e.DateTimeOriginal : e.CreateDate instanceof Date ? e.CreateDate : null;
    return {
      id: url, url, img, preview, sf: preview.width / W, W, H, colorSpace, icc: p3 ? icc : null,
      // An upright JPEG can be cleaned without decoding it; anything else is re-drawn as PNG.
      jpeg: !raw && (e.Orientation || 1) === 1 && bytes[0] === 0xff && bytes[1] === 0xd8 ? bytes : null,
      name: file.name.replace(/\.[^.]+$/, '') || 'photo',
      camera: F.fmtCamera(e), settings: F.fmtSettings(e), date,
      gps: e.latitude != null && e.longitude != null ? [e.latitude, e.longitude] : null,
    };
  }

  async function placeName([lat, lon]) {
    const r = await fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&lat=' + lat + '&lon=' + lon);
    const a = (await r.json()).address || {};
    return [a.road || a.pedestrian || a.neighbourhood || a.suburb, a.city || a.town || a.village || a.municipality].filter(Boolean).join(', ');
  }

  // A GR III segmented control whose selected segment slides to the new choice (Porter's marker: 420ms spring).
  function Seg(props) {
    const ref = useRef(null), placed = useRef(false);
    useLayoutEffect(() => {
      const on = ref.current.querySelector('.gr-seg__opt.is-active'), thumb = ref.current.firstChild;
      if (!on) return;
      thumb.style.transition = placed.current && !still() ? '' : 'none';
      thumb.style.width = on.offsetWidth + 'px';
      thumb.style.height = on.offsetHeight + 'px';
      thumb.style.transform = 'translate3d(' + on.offsetLeft + 'px,' + on.offsetTop + 'px,0)';
      placed.current = true;
    });
    return h('div', { ref, className: 'seg' }, h('span', { className: 'seg-thumb', 'aria-hidden': true }), h(G.SegmentedControl, props));
  }

  // Shows or folds away its children; they stay mounted so the fold can animate. gap: the space it takes when open.
  const reveal = (open, gap, ...children) => h('div', {
    className: 'reveal' + (open ? ' is-open' : ''), style: { '--gap': gap }, 'aria-hidden': !open, inert: open ? undefined : '',
  }, h('div', { className: 'reveal__inner' }, ...children));

  function App() {
    const [opts, setOpts] = useState(loadSettings);
    const [photo, setPhoto] = useState(null);
    const [place, setPlace] = useState('');
    const [crop, setCrop] = useState({ ratio: 'orig', portrait: false, zoom: 1, cx: 0, cy: 0 });
    const [busy, setBusy] = useState(false);
    const [ready, setReady] = useState(null); // an exported file waiting for a tap to share
    const [error, setError] = useState('');
    const [, setSize] = useState(0);
    const input = useRef(null), canvas = useRef(null), pointers = useRef(new Map());

    useEffect(() => { localStorage.setItem('frame:settings', JSON.stringify(opts)); }, [opts]);
    useEffect(() => {
      const onResize = () => setSize((n) => n + 1);
      window.addEventListener('resize', onResize);
      return () => window.removeEventListener('resize', onResize);
    }, []);

    const set = (k, v) => setOpts((o) => Object.assign({}, o, { [k]: v }));
    const show = (k, v) => setOpts((o) => Object.assign({}, o, { show: Object.assign({}, o.show, { [k]: v }) }));
    const setCropTo = (patch) => setCrop((c) => Object.assign({}, c, patch));

    async function choose(e) {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      setError('');
      try {
        const p = await readPhoto(file);
        if (photo) URL.revokeObjectURL(photo.url);
        setPhoto(p);
        setCrop((c) => ({ ratio: c.ratio, portrait: p.H > p.W, zoom: 1, cx: p.W / 2, cy: p.H / 2 }));
        setPlace('');
        if (p.gps) placeName(p.gps).then((name) => setPlace((cur) => cur || name)).catch(() => {});
      } catch (err) {
        setError('This photo could not be opened.');
      }
    }

    // Crop ratio: Original, a preset in the chosen orientation, or the custom W:H.
    const presets = F.ratios(crop.portrait);
    const [cw, ch] = opts.custom.map(Number);
    const customBad = crop.ratio === 'custom' && !(cw > 0 && ch > 0);
    const ratio = crop.ratio === 'custom' ? (customBad ? 0 : cw / ch) : (presets.find((r) => r.id === crop.ratio) || { value: 0 }).value;
    const rect = photo && F.cropRect(photo.W, photo.H, ratio, crop.zoom, crop.cx, crop.cy);

    const date = photo ? photo.date : SAMPLE_DATE;
    const dateText = date ? F.fmtDate(date, opts.dateFormat) : '';
    const timeText = date ? F.fmtTime(date, opts.clock) : '';
    const when = [opts.show.date && photo && dateText, opts.show.time && photo && timeText].filter(Boolean).join(' · ');
    const L = photo && (opts.frame
      ? F.layout(rect, opts.border, {
        camera: opts.show.camera ? photo.camera : '',
        location: opts.show.location ? place.trim() : '',
        settings: opts.show.settings ? photo.settings : '',
        when,
      })
      : F.layout(rect, 0, {}));
    // Frame off, whole photo, upright JPEG: the original file minus its metadata, not a re-drawn copy.
    const lossless = !!(photo && !opts.frame && photo.jpeg && rect.w === photo.W && rect.h === photo.H);
    const key = L ? JSON.stringify([L.W, L.H, L.crop, L.lines, opts.theme, opts.frame, photo.id]) : '';

    useEffect(() => { setReady(null); }, [key]);

    // Live preview: same drawing as the export, from the small copy.
    useEffect(() => {
      const cv = canvas.current;
      if (!cv || !L) return;
      fontsReady.then(() => {
        const box = cv.parentElement;
        // On a phone the frame stays pinned while the options scroll under it, so it takes less of the height.
        const maxH = window.innerHeight * (window.innerWidth >= 900 ? 0.82 : 0.42);
        const k = Math.min((box.clientWidth - 2) / L.W, maxH / L.H), dpr = window.devicePixelRatio || 1;
        cv.style.width = L.W * k + 'px';
        cv.style.height = L.H * k + 'px';
        cv.width = Math.round(L.W * k * dpr);
        cv.height = Math.round(L.H * k * dpr);
        const ctx = cv.getContext('2d', { colorSpace: photo.colorSpace });
        ctx.setTransform(k * dpr, 0, 0, k * dpr, 0, 0);
        ctx.imageSmoothingQuality = 'high';
        F.draw(ctx, photo.preview, photo.sf, L, opts.theme);
      });
    });

    // Crop: one finger moves the photo inside the frame, two fingers zoom.
    function onPointer(e) {
      const m = pointers.current;
      if (e.type === 'pointerdown') { e.currentTarget.setPointerCapture(e.pointerId); m.set(e.pointerId, { x: e.clientX, y: e.clientY }); return; }
      if (e.type !== 'pointermove') { m.delete(e.pointerId); return; }
      if (!m.has(e.pointerId) || !L) return;
      const before = [...m.values()];
      m.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const after = [...m.values()];
      const mid = (a) => ({ x: a.reduce((s, p) => s + p.x, 0) / a.length, y: a.reduce((s, p) => s + p.y, 0) / a.length });
      const dist = (a) => Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1;
      const k = canvas.current.clientWidth / L.W; // screen px per photo px
      const m0 = mid(before), m1 = mid(after);
      setCrop((c) => {
        const zoom = after.length > 1 ? F.clamp(c.zoom * dist(after) / dist(before), 1, 8) : c.zoom;
        const r = F.cropRect(photo.W, photo.H, ratio, zoom, c.cx - (m1.x - m0.x) / k, c.cy - (m1.y - m0.y) / k);
        return Object.assign({}, c, { zoom, cx: r.x + r.w / 2, cy: r.y + r.h / 2 });
      });
    }

    async function share(file) {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
          setReady(null);
        } catch (err) {
          // iOS only shares right after a tap; a long export loses that, so the next tap shares.
          if (err.name === 'NotAllowedError') setReady(file);
          else if (err.name !== 'AbortError') throw err;
        }
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(file);
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }
    }

    async function exportFrame() {
      setError('');
      if (ready) return share(ready).catch(() => setError('Sharing did not work. Try again.'));
      setBusy(true);
      try {
        const clean = lossless && F.cleanJPEG(photo.jpeg);
        let file;
        if (clean) file = new File([clean], photo.name + '-clean.jpg', { type: 'image/jpeg' });
        else {
          await fontsReady;
          const blob = await F.exportPNG(photo.img, L, opts.theme, photo.colorSpace, photo.icc);
          file = new File([blob], photo.name + (opts.frame ? '-frame' : '-clean') + '.png', { type: 'image/png' });
        }
        await share(file);
      } catch (err) {
        setError('Export did not work: ' + (err && err.message ? err.message : 'unknown error') + '.');
      } finally {
        setBusy(false);
      }
    }

    const none = 'Not in this photo';
    const row = (k, icon, title, value) => h(G.ListRow, {
      key: k, icon, title, subtitle: photo ? value || none : undefined,
      trailing: h(G.Toggle, { label: title, checked: opts.show[k], onChange: (v) => show(k, v) }),
    });
    const section = (label, ...children) => h('section', { className: 'section' }, h(G.SectionLabel, null, label), ...children);
    const fi = FORMATS.indexOf(opts.dateFormat), nextFormat = (d) => set('dateFormat', FORMATS[(fi + d + FORMATS.length) % FORMATS.length]);
    const isPreset = crop.ratio !== 'orig' && crop.ratio !== 'custom' && crop.ratio !== '1:1';
    const fineprint = opts.frame
      ? 'Exports a full-size PNG. The file holds no metadata, and the photo keeps its own colours.'
      : lossless
        ? 'Saves the same JPEG without its metadata. The image data stays exactly as it was.'
        : 'Exports a full-size PNG with no metadata. The photo keeps its own colours.';

    return h('div', { className: 'app' },
      h('input', { ref: input, type: 'file', accept: 'image/jpeg,image/png,image/x-adobe-dng,.dng', hidden: true, onChange: choose }),
      h(G.ScreenHeader, {
        title: 'Frame',
        actions: h(G.IconButton, { icon: 'photo', label: 'Choose photo', onClick: () => input.current.click() }),
      }),
      h('div', { className: 'main' },
        photo
          ? h('div', { className: 'preview' },
              h('canvas', { key: photo.id, ref: canvas, onPointerDown: onPointer, onPointerMove: onPointer, onPointerUp: onPointer, onPointerCancel: onPointer, 'aria-label': 'Framed photo. Drag to move, pinch to zoom.' }))
          : h('button', { type: 'button', className: 'empty', onClick: () => input.current.click() },
              'No photo yet. Choose one here or with the photo button.')),
      h('div', { className: 'controls' },
        section('Crop',
          h(G.FilterChips, {
            label: 'Crop ratio', value: crop.ratio, onChange: (id) => setCropTo({ ratio: id, zoom: 1 }),
            items: [{ id: 'orig', label: 'Original' }].concat(presets.map((r) => ({ id: r.id, label: r.label })), [{ id: 'custom', label: 'Custom' }]),
          }),
          reveal(isPreset, 'var(--space-12)',
            h(Seg, { label: 'Crop orientation', options: [{ id: 'l', label: 'Landscape' }, { id: 'p', label: 'Portrait' }], value: crop.portrait ? 'p' : 'l', onChange: (id) => setCropTo({ portrait: id === 'p', zoom: 1 }) })),
          reveal(crop.ratio === 'custom', 'var(--space-12)',
            h('div', { className: 'custom-ratio' },
              h(G.Field, { label: 'Ratio width', name: 'ratio-w', inputMode: 'decimal', placeholder: '4', value: opts.custom[0], onChange: (e) => set('custom', [e.target.value, opts.custom[1]]) }),
              h('span', { className: 'custom-ratio__colon', 'aria-hidden': true }, ':'),
              h(G.Field, { label: 'Ratio height', name: 'ratio-h', inputMode: 'decimal', placeholder: '3', value: opts.custom[1], onChange: (e) => set('custom', [opts.custom[0], e.target.value]) })),
            customBad && h('p', { className: 'gr-fineprint error', role: 'alert' }, 'Use two numbers above 0, like 7 and 5.')),
          h('p', { className: 'gr-fineprint' }, 'Drag the photo to move it, pinch to zoom.')),
        section('Frame',
          h(G.ListGroup, null, h(G.ListRow, {
            icon: 'view-single', title: 'Frame', subtitle: opts.frame ? 'Border, corners and details' : 'Off: only removes the metadata',
            trailing: h(G.Toggle, { label: 'Frame', checked: opts.frame, onChange: (v) => set('frame', v) }),
          })),
          reveal(opts.frame, 'var(--space-12)',
            h(Seg, { label: 'Frame colour', options: [{ id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }], value: opts.theme, onChange: (v) => set('theme', v) }),
            h(G.ListGroup, null, h('div', { className: 'slider-row' },
              h(G.Slider, { label: 'Border', value: opts.border, min: 0, max: 10, step: 0.5, format: (v) => v + '%', onChange: (v) => set('border', v) }))))),
        reveal(opts.frame, 'var(--space-24)',
          section('Details',
            h(G.ListGroup, null,
              row('camera', 'camera', 'Camera', photo && photo.camera),
              row('settings', 'aperture', 'Settings', photo && photo.settings),
              row('location', 'map-pin', 'Location', place.trim()),
              row('date', 'calendar', 'Date', photo && dateText),
              row('time', 'clock', 'Time', photo && timeText)),
            reveal(opts.show.location, 'var(--space-12)',
              h(G.Field, { label: 'Location', name: 'place', placeholder: 'Add a place', value: place, onChange: (e) => setPlace(e.target.value), autoComplete: 'off' })),
            reveal(opts.show.date, 'var(--space-12)',
              h(G.PresetPicker, { title: F.fmtDate(date || SAMPLE_DATE, opts.dateFormat), subtitle: 'Date format · ' + (fi + 1) + ' of ' + FORMATS.length, onPrev: () => nextFormat(-1), onNext: () => nextFormat(1), onOpen: () => nextFormat(1) })),
            reveal(opts.show.time, 'var(--space-12)',
              h(Seg, { label: 'Clock', options: [{ id: '12', label: '12-hour' }, { id: '24', label: '24-hour' }], value: opts.clock, onChange: (v) => set('clock', v) })))),
        h('div', { className: 'export' },
          h(G.Button, { variant: 'primary', block: true, icon: 'share', disabled: !photo || busy || customBad, onClick: exportFrame },
            busy ? 'Exporting…' : ready ? 'Share' : 'Export'),
          error && h('p', { className: 'gr-fineprint error', role: 'alert' }, error),
          h('p', { className: 'gr-fineprint' }, fineprint))));
  }

  ReactDOM.createRoot(document.getElementById('root')).render(h(App));

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
})();
