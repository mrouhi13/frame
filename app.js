// Frame: the app screen, built from the GR III components (window.GR3) and its own shell (dock, sheet, notice).
(globalThis.BUILD ||= []).push(103);
(function () {
  'use strict';
  // For a minute after a deploy the host can answer with files of two (seen twice, December 2026: a new app.js over the old
  // frame.js broke the screen). Each says which it came with; while they differ, or one is missing, nothing starts: the page
  // asks for them again, past the browser's own cache, and reloads, waiting longer each time, for half a minute at most.
  const MIXED = 'frame:mixed', OURS = ['index.html', 'frame.js', 'jpeg.js', 'subject.js', 'app.js'];
  try {
    const n = +sessionStorage.getItem(MIXED) || 0;
    if (BUILD.length === OURS.length && BUILD.every((b) => b === BUILD[0])) sessionStorage.removeItem(MIXED);
    else if (n < 6) {
      sessionStorage.setItem(MIXED, n + 1);
      setTimeout(() => Promise.allSettled(['./'].concat(OURS, 'app.css').map((f) => fetch(f, { cache: 'reload' }))).then(() => location.reload()), Math.min(1000 * 2 ** n, 8000));
      return;
    }
  } catch (e) {} // no storage to count the tries in: start as it is
  const { useState, useEffect, useLayoutEffect, useRef } = React;
  const h = React.createElement, G = window.GR3, F = window.Frame;

  // No page zoom by a pinch. iOS ignores user-scalable=no, so cancel its pinch (desktop Safari's trackpad pinch is the
  // same events). Chrome, Edge and Firefox send a trackpad pinch and Ctrl+wheel as a wheel with ctrlKey; React's onWheel
  // is passive and can't cancel it, so this does, and the canvas's onWheel still gets it, so a pinch there zooms the crop.
  // Keyboard zoom (Ctrl or Cmd and +) stays, for whoever needs it.
  for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, (e) => e.preventDefault());
  addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
  // Chrome's own install bar would cover the dock; its menu still installs Frame.
  addEventListener('beforeinstallprompt', (e) => e.preventDefault());
  // Only the panels scroll. After a rotation iOS can leave the document panned, and taps then land off what's drawn;
  // a focused field keeps iOS's own scroll so the keyboard doesn't cover it, but the caption's, whose print moves itself.
  const pin = () => { if ((scrollX || scrollY) && !document.activeElement.matches('input:not(.type__part), textarea')) scrollTo(0, 0); };
  addEventListener('scroll', pin, { passive: true });
  addEventListener('resize', pin);

  let fontsLoaded = false;
  // The caption's faces for its text: JetBrains Mono, and Vazirmatn only once a line holds Persian. A font that fails to
  // load leaves the stack's fallbacks, rather than no preview and no export.
  const FACES = ['400 20px ' + F.MONO, '500 20px ' + F.MONO];
  const loadFonts = (text) => Promise.all(FACES.map((f) => document.fonts.load(f, text))).catch(() => {});
  const fontsReady = loadFonts('Aƒß').then(() => { fontsLoaded = true; });
  const captionText = (L) => L.lines.map((l) => l.text).join('');
  const SHEET_OUT = 220; // the sheet's way out, in ms (.sheet.closing in app.css)
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The motion tokens (app.css: --ease-out, --dur-base…), so what script animates keeps app.css's curves and times.
  const tokens = getComputedStyle(document.documentElement);
  const curve = (n) => tokens.getPropertyValue('--ease-' + n).trim() || 'ease-out', dur = (n) => parseFloat(tokens.getPropertyValue('--dur-' + n)) || 0;
  // A phone, upright or on its side: sheets pull down to close, and Close is left to VoiceOver. As in app.css.
  const PHONE = '(pointer: coarse) and ((max-width: 739px) or (max-height: 500px))';
  // The sheet's detents, as app.css's: upright and narrow. On its side, a phone shows the panel.
  const DETENTS = '(max-width: 559px), (max-width: 739px) and (orientation: portrait)';

  const DEFAULTS = {
    border: 6, radius: F.K.radius, custom: ['4', '3'], locked: false,
    show: { camera: true, settings: true },
    remove: 'all', format: 'jpeg', quality: 'high', appTheme: 'auto', hinted: false, compared: false, tapped: false, fit: 'off', paper: 'white',
    place: 'city', date: 'month', artist: '', social: 'none', counts: true,
  };
  // The longest credit that can be set in Settings (and taken from a photo). What the Layout tool's two lines can hold is
  // worked out per photo (limits() in frame.js).
  const ARTIST_MAX = 30;
  // Fit: the shapes a post takes. The paper grows to the shape; the photo is never cropped.
  const FITS = ['off', '1:1', '4:5', '3:4', '2:3', '9:16'];
  // Shape: each slice's shape, width to height, as a carousel takes it (Instagram's square, 4:5 and 3:4).
  const SHAPES = [[1, 1], [4, 5], [3, 4]];
  const SLICES = { cols: 0, shape: '', at: 0.5 }; // cols 0: as many as suit the crop (F.slicesFor), until chosen
  // Motion blur's steps (None, then frame.js's BLUR).
  const BLURS = [['none', 'None'], ['light', 'Light'], ['medium', 'Medium'], ['heavy', 'Heavy']];
  // Highlight diffusion's steps (None, then frame.js's HDF), each twice the filters of the last.
  const HDFS = [['none', 'None'], ['light', 'Light'], ['medium', 'Medium'], ['heavy', 'Heavy']];
  const HALATIONS = HDFS; // Halation's (None, then frame.js's HALATION)
  const BWS = [['off', 'Off'], ['soft', 'Soft'], ['hard', 'Hard']]; // black and white's contrast, F.BW's
  // Grain's steps (None, then frame.js's GRAIN), each stronger and coarser than the last.
  const GRAINS = [['none', 'None'], ['light', 'Light'], ['medium', 'Medium'], ['heavy', 'Heavy']];
  // A photo's filters out of its edits, for the next one's Same as last photo; null when none is on, or one isn't known.
  const FILTERS = { blur: BLURS, area: [['all'], ['back'], ['subject']], hdf: HDFS, halation: HALATIONS, bw: BWS, grain: GRAINS };
  const filtersOf = (e) => {
    const keys = Object.keys(FILTERS);
    return e && keys.every((k) => FILTERS[k].some(([id]) => id === e[k])) && keys.some((k) => k !== 'area' && e[k] !== FILTERS[k][0][0]) ? Object.fromEntries(keys.map((k) => [k, e[k]])) : null;
  };
  // JPEG quality for each choice in the Export sheet. The lossless path runs at High, or with PNG. High also keeps the
  // colour of every pixel (4:4:4); Medium averages it over 2x2 squares (4:2:0), as it is asked for a smaller file.
  const QUALITY = { high: 92, medium: 80 };
  // iOS's share sheet saves to Photos, and a download only reaches Files; elsewhere (Android, desktops) a share sheet
  // may offer no save, and a download lands in Downloads, which the gallery shows: there Export offers Save too.
  const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  // The photo as Crop left it: q quarter turns clockwise, then flip (mirrored), then straightened by a degrees and its
  // perspective corrected by v and hz (warp() in frame.js), each within LIMIT.
  const UPRIGHT = { q: 0, flip: false, a: 0, v: 0, hz: 0 };
  const LIMIT = { a: 45, v: 30, hz: 30 };
  // Already an app: iOS's Home Screen app, or any manifest display mode (iOS can report fullscreen for one); a tab is 'browser'.
  const INSTALLED = navigator.standalone === true || !matchMedia('(display-mode: browser)').matches;
  // The papers' names (F.PAPERS), in order, short enough for Colour's segments: White, then three of the world's colours
  // (the keys are older names, kept so saved choices still match).
  const PAPERS = [['white', 'White'], ['black', 'Slate'], ['blue', 'Sky'], ['mist', 'Mist']];
  // Border and Corners in four steps: none, half the measured, the measured (the default, Medium), half as much again.
  const steps = (v, names) => [0, 0.5, 1, 1.5].map((f, i) => ({ id: String(+(v * f).toFixed(2)), label: names[i] }));
  const REPO = 'https://github.com/mrouhi13/frame';
  const MAIL = 'hello@aefmr.app';
  // The sheet's faces and their titles.
  // The caption's parts, the camera's two on its left side, in the order the keyboard's arrows take them.
  // Where a caption row's left side ends and its right begins: the print's middle, or the end of words that reach past it,
  // `room` past them (for the caret) where there is that much.
  const between = (end, start, middle, room) => { const r = Math.min(room, Math.max(0, start - end) / 2); return Math.max(end + r, Math.min(start - r, middle)); };
  const LEFT = ['camera', 'settings'], PARTS = LEFT.concat('place', 'line');
  const SHEETS = { export: 'Export', info: 'Photo info', settings: 'Settings' };
  const EXPOSURE_PROGRAMS = { 1: 'Manual', 2: 'Program', 3: 'Aperture priority', 4: 'Shutter priority', 5: 'Creative', 6: 'Action', 7: 'Portrait', 8: 'Landscape' };
  const METERING = { 1: 'Average', 2: 'Centre-weighted', 3: 'Spot', 4: 'Multi-spot', 5: 'Pattern', 6: 'Partial' };
  const sideOf = (v) => Number(String(v).replace(',', '.')); // 1,85 as 1.85: iOS's decimal pad in Germany
  function loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem('frame:settings')) || {};
      if (!FITS.includes(s.fit)) delete s.fit;
      if (!F.PAPERS[s.paper]) delete s.paper;
      // A value from an older version, or a damaged one, falls back rather than breaking the screen at every launch.
      if (!['jpeg', 'png'].includes(s.format)) delete s.format;
      if (s.clean === false && !s.remove) s.remove = 'none'; // a switch, until December 2026
      if (!['all', 'location', 'none'].includes(s.remove)) delete s.remove;
      if (s.quality === 'low') s.quality = 'medium'; // Low, until December 2026
      if (!QUALITY[s.quality]) delete s.quality;
      // The frame's style carries over to the next photo, so what is stored must be one of its steps.
      for (const k of ['border', 'radius']) if (!steps(DEFAULTS[k], []).some((o) => o.id === String(s[k]))) delete s[k];
      if (!['auto', 'dark', 'light'].includes(s.appTheme)) delete s.appTheme;
      if (!Array.isArray(s.custom) || s.custom.length !== 2 || !s.custom.every((v) => sideOf(v) > 0)) delete s.custom;
      if (typeof s.locked !== 'boolean') delete s.locked;
      if (typeof s.show !== 'object') delete s.show;
      if (typeof s.counts !== 'boolean') delete s.counts;
      if (!['city', 'street'].includes(s.place)) delete s.place;
      if (!['month', 'full'].includes(s.date)) delete s.date;
      s.artist = String(s.artist || '').slice(0, ARTIST_MAX);
      if (!F.LOGOS[s.social]) delete s.social; // Threads and Bluesky, until December 2026
      // Old keys: the frame is now chosen per photo (Style), the print's colour by its paper, the date is each photo's
      // own (its Byline field), and the caption is Rows alone.
      delete s.frame; delete s.theme; delete s.clock; delete s.dateFormat; delete s.v; delete s.caption; delete s.motion; delete s.homeHinted; delete s.clean;
      if (s.show) { delete s.show.time; delete s.show.date; }
      return Object.assign({}, DEFAULTS, s, { show: Object.assign({}, DEFAULTS.show, s.show) });
    } catch (e) { return DEFAULTS; }
  }
  // Anonymous usage counts (functions/count.js), unless Settings turns them off: fixed words alone, never anything of the
  // photo's. The server keeps no one apart, so the device remembers the last day, week and month it was counted in, and
  // says when a new one starts; what couldn't be sent is said again next time. https alone: a local server takes no POST.
  const COUNTED = 'frame:counted';
  const DEVICE = IOS ? (/iPhone|iPod/.test(navigator.userAgent) ? 'iphone' : 'ipad') : ((navigator.userAgent.match(/Android|Mac|Windows/) || ['other'])[0].toLowerCase());
  const count = (words) => (location.protocol === 'https:' ? fetch('count', { method: 'POST', body: words.join(' '), keepalive: true }).then((r) => r.ok, () => false) : Promise.resolve(false));
  function countOpen(launch) {
    if (!loadSettings().counts) return;
    const now = new Date(), day = now.toISOString().slice(0, 10), at = ':' + DEVICE + ':' + (INSTALLED ? 'home' : 'browser');
    const marks = { day, week: new Date(now - ((now.getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10), month: day.slice(0, 7) };
    try {
      const was = localStorage.getItem(COUNTED), last = JSON.parse(was) || {};
      const words = Object.keys(marks).filter((k) => marks[k] !== last[k]).map((k) => k + at);
      if (INSTALLED && !last.home) words.push('added:' + DEVICE);
      if (launch) words.push('open' + at);
      if (!words.length) return;
      // Marked first, so coming back while it is sent doesn't count twice.
      localStorage.setItem(COUNTED, JSON.stringify(Object.assign(marks, { home: last.home || INSTALLED })));
      count(words).then((ok) => { if (!ok && loadSettings().counts) localStorage.setItem(COUNTED, was || '{}'); });
    } catch (e) {} // no storage: it can't be told from a new device each time, nor turned off, so it isn't counted
  }
  // The theme applies to the whole page; index.html sets it before the first paint too.
  function applyLook(o) {
    const d = document.documentElement.dataset;
    if (o.appTheme === 'auto') delete d.theme; else d.theme = o.appTheme;
    // The browser's own bar follows a chosen theme; on Auto each tag keeps its own scheme's canvas.
    for (const m of document.querySelectorAll('meta[name=theme-color]')) m.content = (o.appTheme === 'auto' ? m.media.includes('dark') : o.appTheme === 'dark') ? '#0a0a0a' : '#ffffff';
  }
  const MB = (n) => (n / 1e6).toFixed(1) + ' MB';
  // A readout: its values between spaced middle dots, each value and the dot after it kept on one line, so a wrap
  // falls after a dot and never inside a value.
  const dots = (...values) => values.filter(Boolean).map((v) => String(v).replace(/ /g, '\u00a0')).join('\u00a0· ');

  // Icons the GR III set lacks, as Tabler-style outline paths.
  const PATHS = {
    crop: 'M8 5v10a1 1 0 0 0 1 1h10|M5 8h10a1 1 0 0 1 1 1v10',
    frame: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z|M8.5 7h7A1.5 1.5 0 0 1 17 8.5v5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 13.5v-5A1.5 1.5 0 0 1 8.5 7z|M7 18h4',
    open: 'M15 8h.01|M12.5 21H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v6.5|M3 16l5-5c.928-.893 2.072-.893 3 0l4 4|M14 14l1-1c.67-.644 1.45-.824 2.182-.54|M16 19h6|M19 16v6',
    close: 'M18 6 6 18|M6 6l12 12',
    move: 'M18 9l3 3l-3 3|M15 12h6|M6 9l-3 3l3 3|M3 12h6|M9 18l3 3l3-3|M12 15v6|M15 6l-3-3l-3 3|M12 3v6',
    external: 'M17 7 7 17|M8 7h9v9',
    code: 'M7 8l-4 4l4 4|M17 8l4 4l-4 4|M14 4l-4 16',
    tag: 'M7.5 7.5m-1 0a1 1 0 1 0 2 0a1 1 0 1 0-2 0|M3 6v5.172a2 2 0 0 0 .586 1.414l7.71 7.71a2.41 2.41 0 0 0 3.408 0l5.592-5.592a2.41 2.41 0 0 0 0-3.408l-7.71-7.71A2 2 0 0 0 11.172 3H6a3 3 0 0 0-3 3z',
    gauge: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0-18 0|M12 13m-1 0a1 1 0 1 0 2 0a1 1 0 1 0-2 0|M13.41 11.59 16 9|M7 12a5 5 0 0 1 5-5',
    mountain: 'M3 20h18l-6.921-14.612a2.3 2.3 0 0 0-4.158 0L3 20z|M7.5 11l2 2.5l2.5-2.5l2 3l2.5-2',
    hash: 'M5 9h14|M5 15h14|M11 4 7 20|M17 4l-4 16',
    exposure: 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5z|M4.6 19.4 19.4 4.6|M7 9h4m-2-2v4|M13 16h4',
    license: 'M15 21H6a3 3 0 0 1-3-3v-1h10v2a2 2 0 0 0 4 0V5a2 2 0 1 1 2 2h-2m2-4H8a3 3 0 0 0-3 3v11|M9 7h4|M9 11h4',
    at: 'M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0|M16 12v1.5a2.5 2.5 0 0 0 5 0v-1.5a9 9 0 1 0-5.5 8.28',
    user: 'M8 7a4 4 0 1 0 8 0a4 4 0 0 0-8 0|M6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2',
    copyright: 'M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0-18 0|M14 9.75a3.016 3.016 0 0 0-4.163.173a2.993 2.993 0 0 0 0 4.154a3.016 3.016 0 0 0 4.163.173',
    notes: 'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z|M9 7h6|M9 11h6|M9 15h4',
    file: 'M14 3v4a1 1 0 0 0 1 1h4|M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2z',
    pixels: 'M3 5h11|M12 7l2-2l-2-2|M5 3 3 5l2 2|M19 10v11|M17 19l2 2l2-2|M21 12l-2-2l-2 2|M5 10h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z',
    rotate: 'M12 9h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z|M14 4h-2a7 7 0 0 0-7 7v1.5|M2.5 10l2.5 2.5l2.5-2.5',
    flip: 'M12 3v18|M16 7v10h5l-5-10z|M8 7v10H3l5-10z',
    // Reset angle: a tilted frame across a level line.
    angle: 'M4.1 8.6l13.7-2.9l2.1 9.7l-13.7 2.9z|M2 12h3|M19 12h3',
    updown: 'M8 10l4-4l4 4|M8 14l4 4l4-4',
    done: 'M5 12.5l4.5 4.5L19 7.5',
    download: 'M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2|M7 11l5 5l5-5|M12 4v12',
    metering: 'M12 12m-.5 0a.5 .5 0 1 0 1 0a.5 .5 0 1 0-1 0|M4 8V6a2 2 0 0 1 2-2h2|M4 16v2a2 2 0 0 0 2 2h2|M16 4h2a2 2 0 0 1 2 2v2|M16 20h2a2 2 0 0 0 2-2v-2',
    temperature: 'M10 13.5a4 4 0 1 0 4 0V5a2 2 0 0 0-4 0v8.5|M10 9h4',
    adjustments: 'M12 6a2 2 0 1 0 4 0a2 2 0 1 0-4 0|M4 6h8|M16 6h4|M6 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0|M4 12h2|M10 12h10|M15 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0|M4 18h11|M19 18h1',
    app: 'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z|M6 8h.01|M9 8h.01',
    contrast: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0|M12 17a5 5 0 0 0 0-10v10',
    // The Byline's: the photo's own date and credit put back, as if by magic.
    sparkles: 'M16 18a2 2 0 0 1 2 2a2 2 0 0 1 2-2a2 2 0 0 1-2-2a2 2 0 0 1-2 2zm0-12a2 2 0 0 1 2 2a2 2 0 0 1 2-2a2 2 0 0 1-2-2a2 2 0 0 1-2 2zm-7 12a6 6 0 0 1 6-6a6 6 0 0 1-6-6a6 6 0 0 1-6 6a6 6 0 0 1 6 6z',
    wand: 'M6 21 21 6l-3-3L3 18l3 3|M15 6l3 3|M9 3a2 2 0 0 0 2 2a2 2 0 0 0-2 2a2 2 0 0 0-2-2a2 2 0 0 0 2-2|M19 13a2 2 0 0 0 2 2a2 2 0 0 0-2 2a2 2 0 0 0-2-2a2 2 0 0 0 2-2',
    lock: 'M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z|M11 16a1 1 0 1 0 2 0a1 1 0 1 0-2 0|M8 11V7a4 4 0 1 1 8 0v4',
    'lock-open': 'M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z|M11 16a1 1 0 1 0 2 0a1 1 0 1 0-2 0|M8 11V6a4 4 0 0 1 8 0',
    pencil: 'M4 20h4L18.5 9.5a2.828 2.828 0 1 0-4-4L4 16v4|M13.5 6.5l4 4',
    history: 'M12 8v4l2 2|M3.05 11a9 9 0 1 1 .5 4m-.5 5v-5h5',
    alert: 'M12 9v4|M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636-2.87L13.637 3.59a1.914 1.914 0 0 0-3.274 0z|M12 16h.01',
  };
  const Ico = ({ name, size = 22 }) => PATHS[name]
    ? h('svg', { className: 'gr-icon', width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
      PATHS[name].split('|').map((d, i) => h('path', { key: i, d })))
    : h(G.Icon, { name, size });
  // Social's choices: the logos the print can set in place of a handle's @, each named for its reader.
  const SOCIALS = [{ id: 'none', label: 'None' }].concat([['x', 'X'], ['instagram', 'Instagram'], ['unsplash', 'Unsplash'], ['vsco', 'VSCO']].map(([id, name]) => ({
    id, label: h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'currentColor', role: 'img', 'aria-label': name }, h('title', null, name), h('path', { d: F.LOGOS[id] })),
  })));
  // One of the icon's corner marks, drawn as the crop box's handles (a 4px round stroke, 20px arms).
  const Mark = () => h('svg', { className: 'empty__mark', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: 'M2 22V2h20', pathLength: 1 }));
  // A row as the GR III ListRow draws one, with any icon (ours or the set's): its title over a muted line, a mono value
  // at the end, or with `href`, a link out.
  const Row = ({ icon, title, sub, value, href }) => h(href ? 'a' : 'div', href ? Object.assign({ className: 'gr-row', href }, /^https/.test(href) && { target: '_blank', rel: 'noopener' }) : { className: 'gr-row' },
    h('span', { className: 'gr-row__tile' }, h(Ico, { name: icon, size: 20 })),
    h('span', { className: 'gr-row__text' }, h('span', { className: 'gr-row__title' }, title), sub && h('span', { className: 'gr-row__sub' }, sub)),
    value && h('span', { className: 'gr-row__value' }, value),
    href && h(Ico, { name: 'external', size: 16 }));

  // The tools that shape the picture, in the tab bar, in the order of the work (the owner's, December 2026): crop the photo
  // and fix its angles (Crop, where a photo opens), put it in its frame or slices and play with that (Layout), then the
  // photo's own look (Edit: Motion blur, Highlight diffusion, Halation, Grain, Black and white).
  const TOOLS = [
    { id: 'crop', label: 'Crop', icon: 'crop' },
    { id: 'frame', label: 'Layout', icon: 'frame' }, // id kept: saved edits name it
    { id: 'edit', label: 'Edit', icon: 'adjustments' },
  ];

  // A canvas that really holds Display P3: sRGB's red reads back as about 234, 51, 35 in P3. Firefox ignores the colour
  // space asked for and reads back 255, 0, 0: there a P3 photo is drawn and exported as sRGB, rather than as sRGB pixels
  // tagged with its P3 profile, every colour shifted.
  const P3 = (() => {
    try {
      const ctx = document.createElement('canvas').getContext('2d', { colorSpace: 'display-p3' });
      ctx.fillStyle = '#f00'; ctx.fillRect(0, 0, 1, 1);
      return ctx.getImageData(0, 0, 1, 1, { colorSpace: 'display-p3' }).data[0] < 250;
    } catch (e) { return false; }
  })();

  async function readPhoto(file) {
    const buf = await file.arrayBuffer();
    // From the bytes, not the File: exifr's chunked file reading misses the EXIF of some DNGs.
    // translateValues off keeps Orientation a number.
    const exif = await exifr.parse(buf, { icc: true, translateValues: false }).catch(() => null);
    const e = exif || {};
    // A RAW (DNG) shows the camera's full-size JPEG inside it; its details still come from the DNG.
    const src = new Uint8Array(buf);
    let bytes = src, image = file;
    const raw = F.rawPreview(bytes);
    if (raw) {
      bytes = F.withOrientation(raw.jpeg, raw.orientation);
      image = new Blob([bytes], { type: 'image/jpeg' });
    }
    // Keep the photo's own colour space: Display P3 photos are drawn and exported in P3 with their own profile.
    // shortcut: other wide profiles (Adobe RGB) are converted to sRGB; embed a P3 profile to keep more of them.
    const icc = F.jpegICC(bytes) || await F.pngICC(bytes);
    const p3 = P3 && !!icc && /P3/i.test(e.ProfileDescription || F.iccName(icc));
    const colorSpace = p3 ? 'display-p3' : 'srgb';
    let url = URL.createObjectURL(image), img = new Image();
    img.src = url;
    try { await img.decode(); } catch (err) {
      // Some phones' decoders reject a JPEG that desktops read (a Lightroom for Android export, say). Try once more
      // without its metadata (EXIF, thumbnail, XMP): the pixels and colour profile stay, the orientation is put back.
      const bare = !raw && F.cleanJPEG(bytes);
      // A DNG with no JPEG inside (an iPhone 13's, from another camera app) holds sensor data alone, which no browser draws.
      if (!bare) throw !raw && /\.dng$/i.test(file.name) ? Object.assign(err, { note: 'This DNG has no preview inside. Convert it to JPEG first.' }) : err;
      URL.revokeObjectURL(url);
      url = URL.createObjectURL(new Blob([F.withOrientation(bare, e.Orientation)], { type: 'image/jpeg' }));
      img = new Image();
      img.src = url;
      await img.decode().catch(() => { URL.revokeObjectURL(url); throw err; }); // the original's error says more
    }
    const W = img.naturalWidth, H = img.naturalHeight;
    // A small copy for the live preview, so dragging never redraws the full photo.
    const scale = Math.min(1, 2048 / Math.max(W, H));
    const preview = document.createElement('canvas');
    preview.width = Math.round(W * scale);
    preview.height = Math.round(H * scale);
    preview.getContext('2d', { colorSpace }).drawImage(img, 0, 0, preview.width, preview.height);
    const date = F.taken(e);
    // A receiver without a fix writes 0, 0 (or nothing a number can be read from): no location, nothing to look up.
    const gps = Number.isFinite(e.latitude) && Number.isFinite(e.longitude) && (e.latitude || e.longitude) ? [e.latitude, e.longitude] : null;
    const alt = Number.isFinite(e.GPSAltitude) ? Math.round(e.GPSAltitude) * (e.GPSAltitudeRef === 1 ? -1 : 1) : null;
    const ev = Math.round((+e.ExposureCompensation || 0) * 10) / 10;
    // The lens's own focal length, where the print's (the 35mm equivalent) differs: 18.3mm on a GR III prints as 28mm.
    const focal = e.FocalLength && e.FocalLengthIn35mmFormat && Math.round(e.FocalLength) !== e.FocalLengthIn35mmFormat
      ? +e.FocalLength.toFixed(1) + 'mm (' + e.FocalLengthIn35mmFormat + 'mm equivalent)' : '';
    // The satellites' clock, in UTC: "2026:12:02" and "15:6:44" (or [15, 6, 44]).
    const [gh, gm] = String(e.GPSTimeStamp || '').split(/[:,]/).map(Number);
    const gpsTime = Number.isFinite(gm) && [F.str(e.GPSDateStamp).replace(/:/g, '-'), String(gh).padStart(2, '0') + ':' + String(gm).padStart(2, '0'), 'UTC'].filter(Boolean).join(' ');
    const profile = F.str(e.ProfileDescription) || (p3 ? 'Display P3' : 'sRGB');
    const mode = [EXPOSURE_PROGRAMS[e.ExposureProgram], ev && (ev > 0 ? '+' : '−') + Math.abs(ev) + ' EV', e.Flash & 1 && 'Flash fired'].filter(Boolean).join(' · ');
    return {
      id: url, url, img, preview, sf: preview.width / W, W, H, colorSpace, icc: p3 ? icc : null, src,
      profile, converted: !!icc && !p3 && !/sRGB/i.test(profile),
      // An upright JPEG cleanJPEG can follow is cleaned without decoding it; anything else is re-drawn.
      jpeg: !raw && (e.Orientation || 1) === 1 && F.cleanJPEG(bytes) ? bytes : null,
      // Whether a drawn export can carry the original's metadata: exifFrom reads a JPEG's or a DNG's EXIF, not a PNG's.
      carries: !!window.JPEG.exifFrom(src),
      name: file.name.replace(/\.[^.]+$/, '') || 'photo',
      camera: F.fmtCamera(e), settings: F.fmtSettings(e), date, gps, artist: F.fmtArtist(e).slice(0, ARTIST_MAX).trim(),
      // What the file tells about you and how it was taken, for Photo info: all of it goes with Remove at All.
      found: [
        gps && ['map-pin', 'Location', gps.map((n) => n.toFixed(5)).join(', ')],
        alt != null && ['mountain', 'Altitude', alt + ' m'],
        date && ['calendar', 'Taken', [F.fmtDate(date), F.fmtTime(date), F.str(e.OffsetTimeOriginal)].filter(Boolean).join(' ')],
        gpsTime && ['clock', 'GPS time', gpsTime],
        F.fmtCamera(e) && ['camera', 'Camera', F.fmtCamera(e)],
        F.str(e.BodySerialNumber || e.SerialNumber) && ['hash', 'Camera serial', F.str(e.BodySerialNumber || e.SerialNumber)],
        (F.str(e.LensModel) || focal) && ['aperture', 'Lens', dots(F.str(e.LensModel), focal)],
        F.str(e.LensSerialNumber) && ['hash', 'Lens serial', F.str(e.LensSerialNumber)],
        F.fmtSettings(e) && ['exposure', 'Exposure', dots(...F.fmtSettings(e).split('   '))],
        mode && ['adjustments', 'Mode', mode],
        METERING[e.MeteringMode] && ['metering', 'Metering', METERING[e.MeteringMode]],
        e.WhiteBalance != null && ['temperature', 'White balance', e.WhiteBalance ? 'Manual' : 'Auto'],
        F.str(e.Software) && ['app', 'Software', F.str(e.Software)],
        F.str(e.Artist) && ['user', 'Artist', F.str(e.Artist)],
        F.str(e.Copyright) && ['copyright', 'Copyright', F.str(e.Copyright)],
        F.str(e.ImageDescription) && ['notes', 'Description', F.str(e.ImageDescription)],
      ].filter(Boolean),
      // The file itself, which every export has.
      file: [
        ['file', 'Format', (raw ? 'DNG' : (file.type.split('/')[1] || 'image').toUpperCase()) + ' · ' + MB(buf.byteLength)],
        ['pixels', 'Pixels', W + ' × ' + H + ' · ' + (W * H / 1e6).toFixed(1) + ' MP'],
        ['palette', 'Colour profile', profile],
      ],
    };
  }

  // The open photo (its file) and its edits, kept on this device so a relaunch opens where it was left: iOS ends a Home
  // Screen app put away for long. Back keeps both. Storage can refuse (private browsing, a full disk): then nothing is kept.
  const kept = (() => {
    let db = null;
    const done = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    const store = (mode) => {
      if (!db) { const r = indexedDB.open('frame', 1); r.onupgradeneeded = () => r.result.createObjectStore('kept'); db = done(r); }
      return db.then((d) => d.transaction('kept', mode).objectStore('kept'));
    };
    return {
      get: (k) => store('readonly').then((s) => done(s.get(k))).catch(() => null),
      put: (k, v) => store('readwrite').then((s) => done(s.put(v, k))).catch(() => {}),
      forget: () => store('readwrite').then((s) => done(s.clear())).catch(() => {}),
      drop: (k) => store('readwrite').then((s) => done(s.delete(k))).catch(() => {}),
    };
  })();

  // Where a photo was taken: { road, town }, or null where OpenStreetMap names nothing (the sea).
  async function placeName([lat, lon]) {
    // A weak connection can leave a request open for a minute: after 10s it fails, and the field is the person's again.
    const r = await fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&lat=' + lat + '&lon=' + lon,
      AbortSignal.timeout ? { signal: AbortSignal.timeout(10000) } : undefined);
    if (!r.ok) throw new Error('OpenStreetMap answered ' + r.status); // busy or rate-limited: the field keeps its words
    const a = (await r.json()).address || {};
    // Out of town, the county, then the region or country.
    const road = a.road || a.pedestrian || a.neighbourhood || a.suburb || '';
    const town = a.city || a.town || a.village || a.municipality || a.county || a.state || a.country || '';
    return road || town ? { road, town } : null;
  }

  // Places a selection marker on the active item of `box`, springing to a new choice (a 420ms spring) and
  // only snapping on a resize or re-render.
  function useMarker(box, value, selector) {
    const last = useRef(null);
    useLayoutEffect(() => {
      const on = box.current && box.current.querySelector(selector), thumb = box.current && box.current.querySelector('.marker');
      if (thumb) thumb.style.opacity = on ? '' : '0'; // nothing chosen
      if (!on || !thumb) return;
      thumb.style.transition = last.current !== null && last.current !== value && !still() ? '' : 'none';
      last.current = value;
      thumb.style.width = on.offsetWidth + 'px';
      thumb.style.height = on.offsetHeight + 'px';
      thumb.style.transform = 'translate3d(' + on.offsetLeft + 'px,' + on.offsetTop + 'px,0)';
    });
  }
  // The arrow keys move a radio group's choice, as they do a native one's.
  const arrows = (e) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const all = [...e.currentTarget.querySelectorAll('[role=radio]')], to = all[(all.indexOf(e.target) + d + all.length) % all.length];
    to.focus(); to.click();
  };
  // One Tab stop a radio group, its choice (the arrows move from there), as a native one's. `off`: none, and each radio
  // reads as dimmed, where inert would hide the setting from a screen reader.
  function useRadios(box, off) {
    useLayoutEffect(() => {
      for (const r of box.current.querySelectorAll('[role=radio]')) {
        r.tabIndex = !off && r.getAttribute('aria-checked') === 'true' ? 0 : -1;
        if (off) r.setAttribute('aria-disabled', 'true'); else r.removeAttribute('aria-disabled');
      }
    });
  }
  // A GR III segmented control whose selected segment slides to the new choice; `off` dims it and takes no taps.
  function Seg(props) {
    const ref = useRef(null);
    useMarker(ref, props.value, '.gr-seg__opt.is-active');
    useRadios(ref, props.off);
    return h('div', { ref, className: 'seg' + (props.off ? ' is-off' : ''), onKeyDown: props.off ? undefined : arrows },
      h('span', { className: 'marker seg-thumb', 'aria-hidden': true }), h(G.SegmentedControl, props.off ? Object.assign({}, props, { onChange: () => {} }) : props));
  }
  // Straighten's and Perspective's scale, as Photos' ruler: degrees on a strip that slides under a fixed mark, the value
  // over it. A drag moves it 8px a degree in tenths, holding at 0 as it passes; a double tap goes back to 0; the keys
  // step it as a slider's. Its changes reach onChange once a frame. `off` dims it and takes no input.
  // Slices' is the same in whole steps (step 1): the strip follows the finger between them and settles on the step it is
  // nearest, `px` a unit apart, a number under each; a double tap goes back to `home`.
  // `saved`, the value it opened at, is a dot on the strip that holds it for 8px of a drag, taken out of the drag's way, so
  // every tenth beside it stays in reach.
  const PX = 8;
  function Ruler({ label, value, max, min = -max, step = 0.1, px = PX, home = 0, unit = '°', onChange, onHold = () => {}, off, saved = 0 }) {
    const whole = step === 1, stick = !saved ? 0 : 0.5, [slid, setSlid] = useState(null); // where a finger has the strip, between whole steps
    const drag = useRef(null), raf = useRef(0), next = useRef(value), tapped = useRef(0);
    const [held, setHeld] = useState(false);
    const send = (v) => {
      if (off) return;
      next.current = Math.round(F.clamp(v, min, max) / step) / Math.round(1 / step) || 0; // || 0: no −0
      if (!raf.current) raf.current = requestAnimationFrame(() => { raf.current = 0; onChange(next.current); });
    };
    useEffect(() => () => cancelAnimationFrame(raf.current), []);
    const hold = (on) => { setHeld(on); onHold(on); };
    const onPointer = (e) => {
      if (e.type === 'pointerdown') {
        if (drag.current && !e.isPrimary) return; // a second finger: the first keeps the strip
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { id: e.pointerId, x: e.clientX, v: value, moved: false };
        return hold(true);
      }
      const d = drag.current;
      if (!d || e.pointerId !== d.id) return;
      if (e.type === 'pointermove') {
        if (Math.abs(e.clientX - d.x) >= 4) d.moved = true;
        if (!d.moved) return;
        const to = d.v + Math.sign(d.v - saved) * stick - (e.clientX - d.x) / px - saved;
        const v = saved + (Math.abs(to) <= stick ? 0 : to - Math.sign(to) * stick);
        if (whole) setSlid(F.clamp(v, min, max));
        return send(!whole && v !== saved && Math.abs(v) < 0.4 ? 0 : v); // a detent at 0
      }
      drag.current = null;
      setSlid(null);
      hold(false);
      if (e.type !== 'pointerup' || d.moved) return;
      if (e.timeStamp - tapped.current < 350) send(home);
      tapped.current = e.timeStamp;
    };
    const onKey = (e) => {
      const by = e.shiftKey ? 1 : step, v = raf.current ? next.current : value; // a key pressed again before the frame
      const to = { ArrowLeft: v - by, ArrowDown: v - by, ArrowRight: v + by, ArrowUp: v + by, Home: min, End: max, 0: home }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      send(to);
    };
    const ticks = [], n = max - min;
    for (let i = 0; i <= n; i++) {
      const d = i + min, x = i * px + 0.5, major = whole || d % 5 === 0;
      ticks.push(h('line', { key: 't' + i, x1: x, x2: x, y1: major ? 0 : 3, y2: major ? 12 : 9, className: major ? 'ruler__major' : undefined }));
      if (major) ticks.push(h('text', { key: 'l' + i, x, y: 28 }, d < 0 ? '−' + -d : d));
    }
    if (!whole) ticks.push(h('circle', { key: 'saved', cx: (saved - min) * px + 0.5, cy: 15.5, r: 2.5, className: 'ruler__saved' }));
    const shown = (value < 0 ? '−' : '') + Math.abs(value).toFixed(1).replace(/\.0$/, '') + unit;
    return h('div', {
      className: 'ruler' + (held ? ' is-held' : ''), role: 'slider', tabIndex: off ? undefined : 0, 'aria-disabled': off || undefined,
      'aria-label': label, 'aria-valuemin': min, 'aria-valuemax': max, 'aria-valuenow': value, 'aria-valuetext': shown.replace('−', 'minus ').replace('°', ' degrees'),
      onPointerDown: onPointer, onPointerMove: onPointer, onPointerUp: onPointer, onPointerCancel: onPointer, onLostPointerCapture: onPointer, onKeyDown: onKey,
    },
      h('span', { className: 'ruler__value mono', 'aria-hidden': true }, shown),
      h('div', { className: 'ruler__track', 'aria-hidden': true },
        h('svg', { className: 'ruler__scale', width: n * px + 1, height: 32, style: { transform: 'translateX(' + -((slid === null ? value : slid) - min) * px + 'px)' } }, ticks),
        h('span', { className: 'ruler__mark' })));
  }
  // A ratio drawn as a frame in its own shape, its long side 24px in a 28px box. With `inner`, the photo (that ratio)
  // sits inside it as a filled block, as a frame's paper grows around it.
  function Glyph({ ratio, inner }) {
    const box = (r, w, ht) => (r > w / ht ? [w, w / r] : [ht * r, ht]);
    const [w, ht] = box(ratio, 24, 24), [iw, ih] = inner ? box(inner, Math.max(w - 7, 1), Math.max(ht - 7, 1)) : [0, 0]; // a 1:90 strip leaves no room inside
    return h('svg', { width: 28, height: 28, viewBox: '0 0 28 28', 'aria-hidden': true },
      h('rect', { x: 14 - w / 2, y: 14 - ht / 2, width: w, height: ht, rx: 2, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 }),
      inner && h('rect', { x: 14 - iw / 2, y: 14 - ih / 2, width: iw, height: ih, rx: 1, fill: 'currentColor' }));
  }
  // Two shapes (width to height) alike to the eye, within half a percent.
  // A control's step i drawn, for its menu, in Glyph's box and line: what the step does, more with each. A new one is a line here.
  const dot = (cx, cy, r, more) => h('circle', { key: cx + ' ' + cy + ' ' + r, cx, cy, r, fill: 'currentColor', stroke: 'none', ...more });
  const rays = (...at) => h('path', { key: 'rays', d: at.map(([x, y, w]) => 'M' + x + ' ' + y + 'h' + w).join('') }); // level streaks
  const square = (rx) => h('rect', { key: 'square', x: 3, y: 3, width: 22, height: 22, rx });
  const SPECKS = [[9, 9], [18, 8], [13, 14], [20, 15], [8, 19], [16, 20], [14, 8], [8, 14], [21, 20], [20, 11], [12, 20], [17, 16]];
  const STEP = {
    border: (i) => [square(2), h('rect', { key: 'photo', x: 3 + 2 * i, y: 3 + 2 * i, width: 22 - 4 * i, height: 22 - 4 * i, rx: 1, fill: 'currentColor', stroke: 'none' })],
    corners: (i) => square([0, 3, 6, 9][i]),
    blur: (i) => i ? [dot(19, 14, 5), rays([15 - 4 * i, 10.5, 4 * i - 2], [14 - 4 * i, 14, 4 * i - 2], [15 - 4 * i, 17.5, 4 * i - 2])] : dot(14, 14, 5),
    // All: streaks across; Background: round a still subject; Subject: its own, in a still photo.
    area: (i) => [[rays([3, 5, 22], [3, 9.5, 22], [3, 14, 22], [3, 18.5, 22], [3, 23, 22])],
      [rays([3, 5, 22], [3, 9.5, 4], [21, 9.5, 4], [3, 14, 3], [22, 14, 3], [3, 18.5, 4], [21, 18.5, 4], [3, 23, 22]), dot(14, 14, 5)],
      [square(2), dot(17.5, 14, 4), rays([8, 11.5, 3], [7, 14, 3.5], [8, 16.5, 3])]][i],
    hdf: (i) => [dot(14, 14, 4), ...[7, 10, 13].slice(0, i).map((r) => dot(14, 14, r, { fillOpacity: 0.25 }))],
    halation: (i) => [dot(14, 14, 4), i > 0 && h('circle', { key: 'ring', cx: 14, cy: 14, r: 7 + i * 0.75, strokeWidth: 1.5 * i })],
    grain: (i) => [square(2), ...SPECKS.slice(0, 4 * i).map(([x, y]) => dot(x, y, 0.5 + 0.3 * i))],
    bw: (i) => [h('circle', { key: 'whole', cx: 14, cy: 14, r: 10 }), i > 0 && h('path', { key: 'half', d: 'M14 4a10 10 0 0 1 0 20z', fill: 'currentColor', stroke: 'none', fillOpacity: i === 1 ? 0.45 : 1 })],
  };
  const drawn = (id, i) => h('svg', { width: 28, height: 28, viewBox: '0 0 28 28', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', 'aria-hidden': true }, STEP[id](i));
  const alike = (a, b) => Math.abs(a / b - 1) < 0.005;
  // A tool's controls as tiles, each its name over what it is at. off dims one that has nothing to act on.
  // `side`: its few choices stand side by side on it instead, on a tile twice as wide. `strip`: its ruler lies on it, across the row.
  const Knobs = ({ label, items, open, onPick }) => h('div', { className: 'knobs', role: 'group', 'aria-label': label }, items.map((it) => it.side ? h('div', { key: it.id, className: 'knob knob--side' },
    h('span', { className: 'knob__name', 'aria-hidden': true }, it.name), h(Seg, { label: it.name, value: it.value, onChange: it.onChange, options: it.side })) : it.strip ? h('div', { key: it.id, className: 'knob knob--strip' },
    h('span', { className: 'knob__name', 'aria-hidden': true }, it.name), h('span', { className: 'knob__at', 'aria-hidden': true }, it.at), it.strip) : h('button', {
    key: it.id, type: 'button', 'data-knob': it.id, className: 'knob', 'aria-label': (it.full || it.name) + ', ' + it.at, 'aria-disabled': it.off || undefined,
    'aria-haspopup': it.options ? 'menu' : undefined, 'aria-expanded': it.options ? open === it.id : undefined, onClick: (e) => it.off || onPick(it, e),
  }, h('span', { className: 'knob__name' }, it.name), h('span', { className: 'knob__at' }, it.at, !it.act && h(Ico, { name: 'updown', size: 16 })))));
  // A tile's menu, over the photo by its tile: its choices, the chosen one ticked, each with its picture where it has one. A
  // choice, a tap elsewhere or Esc closes it. foot: what sits under them.
  function Menu({ at, label, value, options, foot, onChange, onClose }) {
    const ref = useRef(null);
    useLayoutEffect(() => {
      const m = ref.current, place = () => {
        const t = document.querySelector('.tool.is-current [data-knob="' + at + '"]').getBoundingClientRect();
        m.style.left = Math.max(12, Math.min(t.left, innerWidth - m.offsetWidth - 12)) + 'px';
        m.style.top = Math.max(12, t.top - 8 - m.offsetHeight) + 'px';
      };
      place();
      addEventListener('resize', place);
      return () => removeEventListener('resize', place);
    }, [at]);
    const onKey = (e) => {
      const all = [...ref.current.querySelectorAll('[role=menuitemradio]')], i = all.indexOf(document.activeElement);
      const to = { ArrowDown: i + 1, ArrowUp: i < 0 ? all.length - 1 : i - 1, Home: 0, End: all.length - 1 }[e.key];
      if (to !== undefined && !(foot && document.activeElement.closest('.menu__foot'))) { e.preventDefault(); all[(to + all.length) % all.length].focus(); }
    };
    return h(React.Fragment, null,
      h('div', { className: 'menu-back', onClick: onClose }),
      h('div', { ref, className: 'menu float', onKeyDown: onKey },
        h('div', { role: 'menu', 'aria-label': label }, options.map((o) => h('button', {
          key: o.id, type: 'button', role: 'menuitemradio', 'aria-checked': o.id === value, className: 'menu__item', onClick: (e) => onChange(o.id, e),
        }, h('span', { className: 'menu__tick' }, o.id === value && h(Ico, { name: 'done', size: 18 })), h('span', { className: 'menu__label' }, o.label), o.glyph))),
        foot && h('div', { className: 'menu__foot' }, foot)));
  }
  // The box's way round: upright or lying, drawn as the shape.
  const Way = ({ tall }) => h('svg', { width: 20, height: 20, viewBox: '0 0 20 20', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, role: 'img', 'aria-label': tall ? 'Portrait' : 'Landscape' },
    h('rect', tall ? { x: 5.75, y: 2.75, width: 8.5, height: 14.5, rx: 1.5 } : { x: 2.75, y: 5.75, width: 14.5, height: 8.5, rx: 1.5 }));

  // The whole turned photo, on a ctx at its pixels: the corrected copy when it is warped (shot), else the preview turned;
  // in black and white with bw (F.BW's), as the print. Motion blur, Highlight diffusion, Halation and Grain stay the print's: a crop is
  // judged by the photo's edges, and grain is too fine to judge here.
  // part: the rect of it that shot holds, when not the whole.
  function paintPhoto(ctx, photo, pic, shot, bw, part) {
    ctx.save();
    if (part) ctx.drawImage(shot, part.x, part.y, part.w, part.h);
    else if (shot) ctx.drawImage(shot, 0, 0, pic.W, pic.H);
    else { ctx.transform(...pic.m); ctx.drawImage(photo.preview, 0, 0, photo.W, photo.H); }
    ctx.restore();
    if (bw) F.bwOver(ctx, { x: 0, y: 0, w: pic.W, h: pic.H }, bw, () => { ctx.beginPath(); ctx.rect(0, 0, pic.W, pic.H); ctx.clip(); });
  }
  // The crop view: the whole photo with the crop box over it, the rest dimmed, thirds and corners to grab.
  // ctx is scaled to the turned photo's pixels (pic, F.turn's); u is one screen pixel in them.
  // fine: sixths in place of thirds, while a ruler is held, to judge a horizon by. r.near: 1 for the crop alone
  // (Straighten, Perspective), with nothing to grab, between on the way there. part: paintPhoto's.
  function drawCropView(ctx, photo, pic, shot, r, u, fine, bw, part) {
    paintPhoto(ctx, photo, pic, shot, bw, part);
    ctx.fillStyle = 'rgba(0,0,0,.6)';
    ctx.beginPath(); ctx.rect(0, 0, pic.W, pic.H); ctx.rect(r.x, r.y, r.w, r.h); ctx.fill('evenodd');
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = u;
    ctx.beginPath();
    for (const t of fine ? [1, 2, 3, 4, 5].map((i) => i / 6) : [1 / 3, 2 / 3]) { ctx.moveTo(r.x + r.w * t, r.y); ctx.lineTo(r.x + r.w * t, r.y + r.h); ctx.moveTo(r.x, r.y + r.h * t); ctx.lineTo(r.x + r.w, r.y + r.h * t); }
    ctx.stroke();
    if (r.near === 1) return;
    ctx.globalAlpha = 1 - r.near;
    // The outline and the corner handles sit inside the box, so they stay whole at the photo's edges.
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5 * u; ctx.strokeRect(r.x + .75 * u, r.y + .75 * u, r.w - 1.5 * u, r.h - 1.5 * u);
    // Inset from the edge: at the photo's edge, white on a white page would read as a notch, not a handle.
    const t = 7 * u, c = Math.min(18 * u, r.w / 3, r.h / 3);
    ctx.save(); ctx.lineWidth = 4 * u; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 6; ctx.beginPath();
    for (const [x, y, sx, sy] of [[r.x + t, r.y + t, 1, 1], [r.x + r.w - t, r.y + t, -1, 1], [r.x + t, r.y + r.h - t, 1, -1], [r.x + r.w - t, r.y + r.h - t, -1, -1]]) {
      ctx.moveTo(x, y + sy * c); ctx.lineTo(x, y); ctx.lineTo(x + sx * c, y);
    }
    ctx.stroke(); ctx.restore();
    ctx.globalAlpha = 1;
  }
  // Slices as they go out, apart: a gap the page shows through at each cut (pixels taken from the picture alone, never from
  // the export, so the photo holds still however many there are), each piece edged by a quiet hairline. cuts: the x of each,
  // on a photo w × h; gap and u, one screen pixel, in its pixels. Whole device pixels, so every gap is as wide and sharp.
  function drawCuts(ctx, cuts, w, h, gap, u) {
    const s = ctx.getTransform().a, g = Math.max(1, Math.round(gap * s));
    const x0 = cuts.map((x) => (Math.round(x * s - g / 2)) / s), from = [0].concat(x0.map((x) => x + g / s));
    for (const x of x0) ctx.clearRect(x, 0, g / s, h);
    ctx.strokeStyle = 'rgba(128,128,128,.4)'; ctx.lineWidth = u;
    from.forEach((x, i) => ctx.strokeRect(x + u / 2, u / 2, (i < x0.length ? x0[i] : w) - x - u, h - u));
  }
  // The gap between n slices on a picture w wide: a tenth of a slice, 2 to 6px.
  const gapOf = (w, n) => F.clamp(w / n / 10, 2, 6);
  // A photo let go of: iOS frees a canvas's memory late, so it is emptied at once.
  const free = (p) => { URL.revokeObjectURL(p.url); p.preview.width = 0; };
  // The inner edges of the slices of a crop w wide.
  const cutsOf = (w, cols) => Array.from({ length: cols - 1 }, (_, i) => Math.round(w * (i + 1) / cols));

  function App() {
    const [opts, setOpts] = useState(loadSettings);
    const [photo, setPhoto] = useState(null);
    const [loading, setLoading] = useState('');
    const [placeEdit, setPlaceEdit] = useState(null); // the place and day changed for this photo; null: the photo's own
    const [lineEdit, setLineEdit] = useState(null); // the credit changed for this photo; null: its own
    const [nameEdit, setNameEdit] = useState(null); // the camera's name, the same
    const [exposureEdit, setExposureEdit] = useState(null); // and its exposure
    const [spot, setSpot] = useState(null); // where OpenStreetMap says it was taken: { road, town }
    const [editing, setEditing] = useState(null); // the caption's part being typed in on the print: PARTS, or null
    const [crop, setCrop] = useState({ ratio: 'orig', portrait: false, zoom: 1, cx: 0, cy: 0 });
    const [pose, setPose] = useState(UPRIGHT); // the photo turned q quarter turns clockwise, then mirrored
    const [look, setLook] = useState('frame'); // Style: 'frame' (the print in its frame) or 'slice' (the photo alone, whole or cut)
    const [slice, setSlice] = useState(SLICES); // while look is 'slice': its columns (1, the photo whole, to 20), each image's shape ('' for the crop's) and where they lie along the crop (0 to 1)
    const [area, setArea] = useState('all'); // what it blurs: 'all', 'back', everything but the subject, or 'subject', it alone
    const [found, setFound] = useState(null); // the last photo's subject: { id, cv }, its mask at the preview's size, white on it (cv null: none found)
    const [bw, setBw] = useState('off'); // Black and white (BWS), the photo whatever its Style
    const [blur, setBlur] = useState('none'); // Motion blur (BLURS), of the photo whatever its Style
    const [hdf, setHdf] = useState('none'); // Highlight diffusion (HDFS), of the photo whatever its Style
    const [halation, setHalation] = useState('none'); // Halation (HALATIONS), of the photo whatever its Style
    const [grain, setGrain] = useState('none'); // Grain (GRAINS), over the photo whatever its Style
    const [busy, setBusy] = useState(false); // exporting
    const [ready, setReady] = useState(null); // exported files waiting for a tap to share
    const [notice, setNotice] = useState(null);
    const [dragging, setDragging] = useState(false);
    const [size, setSize] = useState(0);
    const [before, setBefore] = useState(false); // Edit: the photo held, shown without its filters
    const [tab, setTab] = useState('crop'); // a photo opens in Crop
    const previewing = useRef(false); // preview, as an export that ends reads it
    const [preview, setPreview] = useState(false); // the output alone, filling the screen; 'export' while it is being exported
    const [sheetOpen, setSheetOpen] = useState(false); // also a render once it shows, so its segment markers measure
    const [sheetFor, setSheetFor] = useState('settings'); // the one sheet holds Settings, Export or Photo info
    // This copy's version: the service worker's cache is named after it (sw.js), so it needs no second place to bump.
    const [version, setVersion] = useState('');
    useEffect(() => { if (window.caches) caches.keys().then((k) => setVersion((k.filter((n) => n.startsWith('frame-')).pop() || '').slice(6))).catch(() => {}); }, []);
    const input = useRef(null), canvas = useRef(null), stage = useRef(null), sheet = useRef(null);
    const pointers = useRef(new Map()), grab = useRef(null);
    const tap = useRef(null); // where a lone finger went down on the framed photo: lifted there, it opens the preview
    const shown = useRef(null); // the latest file picked: an earlier pick that answers later is dropped
    const looked = useRef(null); // the photo whose place is being looked up: an answer for any other is dropped
    const opened = useRef(null); // the open photo's file
    const [left, setLeft] = useState(null); // the photo Back left ({ file, was: its edits }), for Continue
    const [auto, setAuto] = useState(null); // Auto's answer ({ key: the photo and its turn, got: { a, v, hz } or null })

    // Storage can refuse (Safari blocking all cookies, a full disk): the choices then last until the page closes.
    useEffect(() => { try { localStorage.setItem('frame:settings', JSON.stringify(opts)); } catch (e) {} applyLook(opts); }, [opts]);
    // The photo fills the stage: redraw when it changes size (rotation, the window, the panel).
    useEffect(() => {
      // Synchronously, so a rotation repaints in the same frame instead of blinking a stretched or empty canvas.
      const ro = new ResizeObserver(() => ReactDOM.flushSync(() => setSize((n) => n + 1)));
      ro.observe(stage.current);
      return () => ro.disconnect();
    }, []);
    // The sheet drags: from the grabber or its head, or anywhere while its list is at the top.
    // Upright, between the medium and large detents it follows the finger and settles on the nearer one; down past 120px
    // (or 40px with a flick) from medium it closes, dropping from where the finger left it; less springs it back.
    useEffect(() => {
      const d = sheet.current, list = d.querySelector('.s-body'); // the same element for every face
      let y0 = null, t0 = 0, dy = 0, tall = false;
      // Down moves the face; up, from the medium detent, raises its top edge.
      const drag = (y) => { d.style.setProperty('--drag', Math.max(0, y) + 'px'); d.style.setProperty('--lift', Math.min(0, y) + 'px'); };
      const start = (e) => {
        if (y0 !== null && e.touches.length > 1) return; // a second finger: the first keeps the sheet
        y0 = matchMedia(PHONE).matches && e.touches.length === 1 && (e.target.closest('[data-grab]') || list.scrollTop <= 0) ? e.touches[0].clientY : null;
        tall = matchMedia(DETENTS).matches;
        t0 = e.timeStamp; dy = 0;
      };
      const move = (e) => {
        if (y0 === null) return;
        dy = e.touches[0].clientY - y0;
        if (dy < 0 && !(tall && d.dataset.detent === 'medium')) { y0 = null; d.removeAttribute('data-dragging'); drag(0); return; } // scrolling the list, not moving the sheet
        if (e.cancelable) e.preventDefault();
        d.setAttribute('data-dragging', '');
        drag(dy);
      };
      const end = (e) => {
        if (y0 === null) return;
        y0 = null;
        d.removeAttribute('data-dragging');
        const flick = Math.abs(dy) / Math.max(1, e.timeStamp - t0) > 0.5, gap = innerHeight * 0.4; // gap: about medium to large
        let close = false;
        if (dy < 0) { if (-dy > gap / 2 || (flick && -dy > 40)) d.dataset.detent = 'large'; }
        else if (tall && d.dataset.detent === 'large') {
          if (dy > gap + 120 || (flick && dy > gap)) close = true;
          else if (dy > gap / 2 || (flick && dy > 40)) d.dataset.detent = 'medium';
        } else close = dy > 120 || (flick && dy > 40);
        if (close) closeSheet(); else drag(0);
      };
      d.addEventListener('touchstart', start, { passive: true });
      d.addEventListener('touchmove', move, { passive: false });
      d.addEventListener('touchend', end);
      d.addEventListener('touchcancel', end);
      return () => { d.removeEventListener('touchstart', start); d.removeEventListener('touchmove', move); d.removeEventListener('touchend', end); d.removeEventListener('touchcancel', end); };
    }, []);
    // A drag the window loses mid-way (switching apps) ends, so a finger left behind can't turn the next drag into a pinch.
    useEffect(() => {
      const letGo = () => { pointers.current.clear(); grab.current = null; letBe(); };
      addEventListener('blur', letGo);
      return () => removeEventListener('blur', letGo);
    }, []);
    // Drop a photo anywhere on the window to open it.
    useEffect(() => {
      const over = (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setDragging(!busy); } };
      const leave = (e) => { if (!e.relatedTarget) setDragging(false); };
      // Not during an export, as Close isn't: the export would finish on the photo just closed.
      const drop = (e) => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files[0] && !busy) open(e.dataTransfer.files[0]); };
      addEventListener('dragover', over); addEventListener('dragleave', leave); addEventListener('drop', drop);
      return () => { removeEventListener('dragover', over); removeEventListener('dragleave', leave); removeEventListener('drop', drop); };
    });
    const set = (k, v) => setOpts((o) => Object.assign({}, o, { [k]: v }));
    // A choice that reshapes the preview (a crop ratio, an orientation, Reset, a Fit shape) eases into its new shape;
    // a drag follows the finger. Cleared on the next frame, so a choice that changed nothing eases nothing.
    const ease = useRef(false), onScreen = useRef(null), painted = useRef(0), spin = useRef(null);
    const shotCache = useRef(null); // the corrected preview (shot, below)
    const streakCache = useRef({ key: '', cv: null }); // the blurred preview (streaked, below)
    const glowCache = useRef({}); // the photo's glow and halation (glows, below)
    if (!shotCache.current) shotCache.current = { key: '', cv: document.createElement('canvas') };
    const [knob, setKnob] = useState(null); // the tile whose menu, or whose control over the tiles, is open
    const untouched = useRef(null); // what that control can change, as it was when it opened: its Cancel puts it back, its ruler marks it
    const keepUntouched = () => { untouched.current = { pose, crop, custom: opts.custom, locked: opts.locked }; };
    const [mode, setMode] = useState('crop'); // Crop's: the box's ratio (crop), or the angle the ruler sets (a, v, hz)
    const [levelling, setLevelling] = useState(false); // a ruler held: the crop view's finer grid
    const easeNext = () => { ease.current = true; requestAnimationFrame(() => { ease.current = false; }); };
    const setCropTo = (patch) => { easeNext(); setCrop((c) => Object.assign({}, c, patch)); };
    // { icon, title, note, danger }: a new object each time, so the same words spring in again.
    const say = (n) => setNotice(Object.assign({ id: Date.now() }, n));
    const fail = (title, note) => say({ icon: 'alert', title, note, danger: true });
    // The theme cross-fades where View Transitions exist.
    const setCounts = (v) => {
      if (v === 'off') try { localStorage.removeItem(COUNTED); } catch (e) {}
      set('counts', v === 'on');
    };
    const setTheme = (v) => {
      const go = () => { applyLook(Object.assign({}, opts, { appTheme: v })); ReactDOM.flushSync(() => set('appTheme', v)); };
      if (document.startViewTransition && !still()) document.startViewTransition(go); else go();
    };

    // The photo's edits, as they are kept, and put back.
    const [prior, setPrior] = useState(null); // the last photo's filters, when it had any, for Same as last photo
    const edits = { crop, pose, look, slice, blur, area, hdf, halation, bw, grain, tab, prior };
    const latest = useRef(null); // the open photo's filters, or the last one's until another opens
    latest.current = filtersOf(edits);
    const wear = (f) => { setBlur(f.blur); setArea(f.area); setHdf(f.hdf); setHalation(f.halation); setBw(f.bw); setGrain(f.grain); };
    const restore = (was) => {
      setCrop(was.crop); setPose(Object.assign({}, UPRIGHT, was.pose)); setLook(was.look); setSlice(Object.assign({}, SLICES, was.slice)); setTab(was.tab); setMode('crop'); setKnob(null);
      setPrior(filtersOf(was.prior));
      setBlur(was.blur || 'none'); setArea(was.area || 'all'); setHdf(was.hdf || 'none'); setHalation(was.halation || 'none'); setBw(was.bw || 'off'); setGrain(was.grain || 'none');
    };
    // was: the edits kept with this photo at the last launch (kept, above), to open where it was left.
    // The last photo and its edits go first: were this one refused (a full disk) or its edits not kept in time, the next
    // launch would put one photo's crop and place on another.
    const keep = (f) => kept.forget().then(() => kept.put('photo', { file: f, name: f.name, type: f.type }));
    async function open(file, was, before) { // before: the last photo's filters, when it wasn't opened first
      if (!file) return;
      shown.current = file;
      setLoading(file.name);
      try {
        const p = await readPhoto(file);
        if (shown.current !== file) return URL.revokeObjectURL(p.url);
        if (!was) holdIn(); // a photo reopened at launch comes back as it was left, at once
        setPhoto(p); opened.current = file; setLeft(null);
        setNotice(null); // it was the last photo's
        if (was) {
          restore(was); setPlaceEdit(was.placeEdit ?? null); setLineEdit(was.lineEdit); setNameEdit(was.nameEdit ?? null); setExposureEdit(was.exposureEdit ?? null);
          // Edits kept before v87 hold the place as one text, "Kreuzstraße, Leipzig", and v87 kept that as the town: of a photo
          // with GPS, it is OpenStreetMap's street and town.
          const at = 'placeEdit' in was ? was.spot : was.place ? { road: '', town: was.place } : null, cut = at && !at.road && p.gps ? at.town.lastIndexOf(', ') : -1;
          setSpot(cut > 0 ? { road: at.town.slice(0, cut), town: at.town.slice(cut + 2) } : at);
          looked.current = was.unnamed ? null : p; // its place as it was left, not named again unless Back cut that short
          return;
        }
        keep(file);
        setPrior(before || latest.current);
        // A new photo starts whole and unedited in Crop, and keeps the frame's last style (its paper, border, corners and shape),
        // so a set of photos comes out alike. Camera and Format stay too.
        setCrop({ ratio: 'orig', portrait: p.H > p.W, zoom: 1, cx: p.W / 2, cy: p.H / 2 });
        setPose(UPRIGHT);
        setLook('frame'); setSlice(SLICES); setBlur('none'); setArea('all'); setHdf('none'); setHalation('none'); setBw('off'); setGrain('none'); setTab('crop'); setMode('crop'); setKnob(null); setPlaceEdit(null); setSpot(null); setLineEdit(null); setNameEdit(null); setExposureEdit(null);
        // Remove goes back to All: changed for one photo, it must not quietly keep the next one's location.
        set('remove', DEFAULTS.remove);
        looked.current = null; // even if this photo is never looked up (no GPS), the last one's answer can't land
      } catch (err) {
        if (was && !left) return kept.forget(); // a kept photo that no longer opens at launch is dropped quietly
        // The browser's own words, so a failure on a phone can be told apart from a file Frame doesn't open.
        const why = err && err.message ? ' The browser said: ' + String(err.message).slice(0, 140) : '';
        if (shown.current === file) fail('Couldn’t open this photo.', (err && err.note) || 'Frame opens JPEG, PNG and DNG.' + why);
      } finally {
        if (shown.current === file) setLoading('');
      }
    }
    // Back to the start screen. The photo and its edits stay, for Continue there and for the next launch, until another
    // photo opens. The edits are kept now, as the effect below that keeps them is dropped with the photo.
    const back = () => {
      const was = Object.assign({ placeEdit, spot, lineEdit, nameEdit, exposureEdit, unnamed: locating && !spot }, edits);
      kept.put('edits', was);
      setLeft({ file: opened.current, was });
      shown.current = looked.current = null; // a photo still opening, or a place on its way, is dropped
      setLoading(''); setLocating(false); setNotice(null);
      setLook('frame'); setSlice(SLICES); // a slice's shape is worked out from the photo
      setPhoto(null);
    };
    // A photo with GPS has its place named as it opens (OpenStreetMap's name, which the print can change), and again from
    // its Reset: its GPS position leaves the device for nothing else. Words typed while the name was on its way stay.
    const [locating, setLocating] = useState(false);
    const [typing, setTyping] = useState(false); // in a custom ratio field: an emptied one is being retyped, not wrong yet
    const locate = (again) => {
      const p = photo;
      looked.current = p; setLocating(true);
      placeName(p.gps).then((found) => {
        if (looked.current !== p) return;
        // Eased as the name lands, not at the tap: the answer comes long after the frame easeNext() covers.
        if (found) { if (again) easeNext(); setSpot(found); }
        else if (again) fail('Couldn’t name this place.', 'OpenStreetMap has no name for this location. Type the place in.');
      })
        .catch(() => { if (looked.current === p && again) fail('Couldn’t reach OpenStreetMap.', 'Check the connection, or type the place in.'); })
        .finally(() => { if (looked.current === p) setLocating(false); });
    };
    useEffect(() => { if (photo && photo.gps && looked.current !== photo) locate(false); }, [photo]);
    // A photo another replaced is let go of once the new one is on screen.
    useEffect(() => photo ? () => free(photo) : undefined, [photo]);
    // A notice swipes away up, left or right, following the finger, and its clock waits while a finger is on
    // it; short of the line it springs back. A swipe is no tap: it doesn't dismiss through the click too.
    const swipe = useRef(null);
    const settle = (el) => {
      el.animate([{ translate: el.style.translate || '0 0', opacity: el.style.opacity || 1 }, { translate: '0 0', opacity: 1 }],
        { duration: still() ? 0 : dur('panel'), easing: curve('spring') });
      el.style.translate = ''; el.style.opacity = '';
    };
    const swipeAway = (id) => ({
      onPointerDown: (e) => {
        if (e.button) return;
        swipe.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, axis: '', d: 0 };
        if (e.pointerType !== 'mouse') e.currentTarget.classList.add('is-held'); // a mouse holds it by :hover
      },
      onPointerMove: (e) => {
        const s = swipe.current, el = e.currentTarget;
        if (!s || s.dragged || !e.buttons) return; // a mouse let go off the card left its press behind
        const dx = e.clientX - s.x, dy = e.clientY - s.y;
        if (!s.axis) {
          if (Math.hypot(dx, dy) < 6) return; // still a tap
          s.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
          el.setPointerCapture(e.pointerId); // only now: captured from the start, a tap on Dismiss would land on the card
        }
        s.d = s.axis === 'x' ? dx : Math.min(0, dy); // up, never down
        el.style.translate = s.axis === 'x' ? s.d + 'px 0' : '0 ' + s.d + 'px';
        if (s.axis === 'x') el.style.opacity = 1 - Math.min(1, Math.abs(s.d) / el.offsetWidth);
      },
      onPointerUp: (e) => {
        const s = swipe.current, el = e.currentTarget;
        if (!s || s.dragged) return;
        el.classList.remove('is-held');
        if (!s.axis) return (swipe.current = null);
        swipe.current = { dragged: true }; // the click this pointerup brings is dropped (onClickCapture)
        setTimeout(() => { if (swipe.current && swipe.current.dragged) swipe.current = null; });
        const flick = Math.abs(s.d) / Math.max(1, e.timeStamp - s.t) > 0.5 && Math.abs(s.d) > 24;
        // Up: it leaves upward from where the finger left it, as a tapped one does.
        if (s.axis === 'y' && s.d < -24) return setNotice((n) => (n && n.id === id ? Object.assign({}, n, { gone: true }) : n));
        if (s.axis === 'x' && (Math.abs(s.d) > 80 || flick)) {
          el.style.pointerEvents = 'none';
          el.animate([{ translate: el.style.translate, opacity: el.style.opacity }, { translate: Math.sign(s.d) * (el.offsetWidth + 32) + 'px 0', opacity: 0 }],
            { duration: still() ? 0 : 200, easing: curve('out'), fill: 'forwards' })
            .finished.then(() => setNotice((n) => (n && n.id === id ? null : n)));
          return;
        }
        settle(el);
      },
      onPointerCancel: (e) => { swipe.current = null; e.currentTarget.classList.remove('is-held'); settle(e.currentTarget); },
      onClickCapture: (e) => { if (swipe.current && swipe.current.dragged) { swipe.current = null; e.stopPropagation(); e.preventDefault(); } },
    });
    // The edits, kept as they change (a drag's settle, not each of its frames).
    useEffect(() => {
      if (!photo) return;
      const t = setTimeout(() => kept.put('edits', Object.assign({ placeEdit, spot, lineEdit, nameEdit, exposureEdit }, edits)), 400);
      return () => clearTimeout(t);
    }, [photo, crop, pose, look, slice, blur, area, hdf, halation, bw, grain, tab, placeEdit, spot, lineEdit, nameEdit, exposureEdit]);
    // At launch, the photo left open last time, as it was left. Edits it can't use (an older copy's) open it fresh.
    useEffect(() => {
      Promise.all([kept.get('shared'), kept.get('photo'), kept.get('edits')]).then(([s, k, was]) => {
        if (shown.current) return;
        // A photo shared from another app (sw.js) opens fresh, in place of the one left open.
        if (s && s.file) { kept.drop('shared'); return open(new File([s.file], s.name, { type: s.type }), null, filtersOf(was)); }
        if (!k || !k.file) return;
        if (was && was.look === 'none') Object.assign(was, { look: 'slice', slice: Object.assign({}, SLICES, { cols: 1 }) }); // Photo only, a Style until December 2026
        const ok = was && was.crop && Number.isFinite(was.crop.cx) && Number.isFinite(was.crop.zoom) && ['orig', 'custom'].concat(F.ratios(was.crop.portrait).map((r) => r.id)).includes(was.crop.ratio)
          && was.pose && [0, 1, 2, 3].includes(was.pose.q) && Object.keys(LIMIT).every((k) => was.pose[k] == null || (Number.isFinite(was.pose[k]) && Math.abs(was.pose[k]) <= LIMIT[k]))
          && ['frame', 'slice'].includes(was.look) && was.slice && (was.slice.cols === 0 || (was.slice.cols >= 1 && was.slice.cols <= 20))
          && (!was.slice.shape || SHAPES.some((x) => x.join(':') === was.slice.shape)) && (was.slice.at == null || (was.slice.at >= 0 && was.slice.at <= 1))
          && (was.blur == null || BLURS.some(([id]) => id === was.blur)) && [undefined, 'all', 'back', 'subject'].includes(was.area)
          && (was.hdf == null || HDFS.some(([id]) => id === was.hdf)) && (was.halation == null || HALATIONS.some(([id]) => id === was.halation))
          && (was.bw == null || BWS.some(([id]) => id === was.bw)) && (was.grain == null || GRAINS.some(([id]) => id === was.grain)) // none in an older copy's
          && TOOLS.some((t) => t.id === was.tab) && ('placeEdit' in was ? (was.placeEdit === null || typeof was.placeEdit === 'string') && (!was.spot || [was.spot.road, was.spot.town].every((t) => typeof t === 'string')) : typeof was.place === 'string') && (was.lineEdit === null || typeof was.lineEdit === 'string')
          && [was.nameEdit, was.exposureEdit].every((t) => t == null || typeof t === 'string'); // neither in an older copy's
        open(new File([k.file], k.name, { type: k.type }), ok ? was : null);
      });
    }, []);
    // Esc leaves the preview, as a tap anywhere (its hint line included) does; an export, as its Cancel does.
    useEffect(() => {
      if (!preview) return;
      const esc = (e) => { if (e.key === 'Escape') { if (preview === 'export') cancelExport(); else showPreview(false); } };
      addEventListener('keydown', esc);
      return () => removeEventListener('keydown', esc);
    }, [preview]);
    const choose = (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; open(f); };

    // Crop ratio: Original, a preset in the chosen orientation, or the custom W:H.
    const presets = F.ratios(crop.portrait);
    const [cw, ch] = opts.custom.map(sideOf);
    const customBad = crop.ratio === 'custom' && !(cw > 0 && ch > 0);
    const bad = [cw, ch].map((n) => customBad && !(n > 0)); // only the field at fault is marked
    // The last good custom ratio, but not a half-typed one: leaving Crop puts it back over one at fault, as Export waits
    // for a good one and only Crop says why.
    const lastCustom = useRef(DEFAULTS.custom);
    if (!typing && cw > 0 && ch > 0) lastCustom.current = opts.custom;
    const ratio = crop.ratio === 'custom' ? (customBad ? 0 : cw / ch) : (presets.find((r) => r.id === crop.ratio) || { value: 0 }).value;
    // Straighten and Perspective draw through WebGL; where it can't be trusted (F.gl in frame.js) they are off.
    const warps = !!photo && !!F.gl(photo.colorSpace);
    // { W, H, m, h }: the photo as Crop left it, turned and flipped (m), then straightened and corrected (h, or null).
    const pic = photo && F.turn(photo.W, photo.H, pose.q, pose.flip);
    if (pic) pic.h = warps ? F.warp(pic.W, pic.H, pose.a, pose.v, pose.hz) : null;
    // The previews draw a warped photo from one corrected copy (shot), drawn again only when the pose changes; let go
    // (its memory freed at once, as iOS frees late) once nothing is warped. If it can't be drawn, the photo is shown
    // level, and put back level below.
    // near: Straighten and Perspective show the crop alone, filling the stage, for a closer look (the owner's ask, December
    // 2026); Ratio the whole photo, where the crop is chosen.
    const near = tab === 'crop' && !preview && mode !== 'crop', boxed = () => F.cropRect(pic.W, pic.H, ratio, crop.zoom, crop.cx, crop.cy, pic.h);
    let shot = null, unwarped = false, part = null; // part: the crop, when shot holds it alone
    const sc = shotCache.current;
    if (pic && pic.h) {
      try {
        // A canvas keeps the colour space it was first drawn in: a photo in another one gets a canvas of its own.
        if (sc.space !== photo.colorSpace) Object.assign(sc, { cv: document.createElement('canvas'), space: photo.colorSpace, key: '' });
        // While a ruler is held, only the crop is drawn, at the crop view's own pixels, then the whole copy again once it
        // is let go: reading all of it back from WebGL cost a ruler frame 21ms (5 at the crop view's size, in Chrome). On the
        // way in from Ratio, still the whole copy.
        part = levelling && near && canvas.current && onScreen.current && onScreen.current.g.near === 1 ? boxed() : null;
        const k = photo.id + pic.h.join() + (part ? Object.values(part) : '');
        if (sc.key !== k) { sc.key = ''; F.correct(sc.cv, photo.preview, photo.W, photo.H, pic, photo.colorSpace, part ? Math.min(1, canvas.current.width / (part.w * photo.sf)) : 1, part || undefined); sc.key = k; }
        shot = sc.cv;
      } catch (err) { console.error(err); pic.h = null; unwarped = true; part = null; }
    } else if (sc.key) { sc.key = ''; sc.cv.width = 0; }
    useEffect(() => {
      if (!unwarped) return;
      setPose((p) => Object.assign({}, p, { a: 0, v: 0, hz: 0 }));
      fail('Couldn’t straighten this photo.', 'It is level again. Try once more.');
    }, [unwarped]);
    // Auto: the angles that stand the photo's lines upright (lines() and level() in frame.js), found in a copy of the
    // photo at most 640px long, smoothed well (stair-stepped edges read as level), its lines carried into the turned
    // photo's pixels as draw() carries the photo (pic.m). Found once per photo and turn as the crop view opens (after its
    // first paint; in Ratio, where a photo opens, after the photo's way in), so its pill shows only when it has angles to
    // give: never a tap that finds none.
    const angling = tab === 'crop' && mode !== 'crop', autoKey = photo && photo.id + pose.q + pose.flip;
    useEffect(() => {
      if (tab !== 'crop' || !warps || (auto && auto.key === autoKey)) return;
      const t = setTimeout(() => {
        const k = Math.min(1, 640 / Math.max(photo.W, photo.H)), cv = document.createElement('canvas');
        const w = cv.width = Math.round(photo.W * k), ht = cv.height = Math.round(photo.H * k), ctx = cv.getContext('2d', { willReadFrequently: true });
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(photo.img, 0, 0, w, ht);
        const px = ctx.getImageData(0, 0, w, ht).data, s = photo.W / w, [a, b, c, d, e, f] = pic.m;
        cv.width = 0; // freed at once, as iOS frees late
        const at = (x, y) => [(a * x + c * y) * s + e, (b * x + d * y) * s + f];
        setAuto({ key: autoKey, got: F.level(F.lines(px, w, ht).map(([x0, y0, x1, y1]) => [...at(x0, y0), ...at(x1, y1)]), pic.W, pic.H) });
      }, angling ? 0 : dur('push'));
      return () => clearTimeout(t);
    }, [tab, angling, warps, autoKey]);
    const cropped = photo && boxed();
    // What goes out: the crop, or with a shape for its slices the largest part of it that gives each that shape. Slicing
    // never changes the crop itself.
    // Off is the shape Crop gave (each slice's, or the framed photo's), so the same one isn't offered beside it, and one
    // chosen before the crop matched it counts as Off until the crop changes.
    const cols = photo && (slice.cols || F.slicesFor(cropped.w / cropped.h));
    const given = photo && (ratio || pic.W / pic.H) / (look === 'slice' ? cols : 1);
    const offered = (id) => id === 'off' || !alike(id.split(':').reduce((a, b) => a / b), given);
    const fit = offered(opts.fit) ? opts.fit : 'off';
    const shape = look === 'slice' && slice.shape && offered(slice.shape) ? slice.shape : '', each = shape && shape.split(':').map(Number);
    const rect = !each ? cropped : (() => {
      const r = cols * each[0] / each[1], w = Math.max(1, Math.floor(Math.min(cropped.w, cropped.h * r) / cols)) * cols, ht = Math.min(cropped.h, Math.round(w / r)); // each as wide as the next
      return { x: cropped.x + Math.round((cropped.w - w) * slice.at), y: cropped.y + Math.round((cropped.h - ht) * slice.at), w, h: ht };
    })();

    const date = photo && photo.date;
    // The camera's name and exposure as printed: the photo's own, or changed for it; '' once removed (opts.show, which
    // stays for the next photo).
    const name = !photo || !opts.show.camera ? '' : nameEdit ?? photo.camera, exposure = !photo || !opts.show.settings ? '' : exposureEdit ?? photo.settings;
    // What each part can hold and still print whole on its line, at any border (limits() in frame.js). The right side's
    // from the longer of the camera's own words and the ones typed, so a Reset never pushes a line out; an exposure removed
    // gives the byline its room.
    const longer = (a, b) => (Array.from(a).length > Array.from(b).length ? a : b);
    const beside = photo && { camera: longer(photo.camera, name), settings: exposure && longer(photo.settings, exposure) };
    const lim = photo ? F.limits(beside) : { place: 0, line: 0 };
    // Where and when, "Leipzig · Dec 2026" (in Settings' Place and Date formats), and under it the credit, Settings' name,
    // else the photo's own: each line says one thing (the owner's choice, December 2026). Either can be changed on the print,
    // for this photo alone.
    const credit = opts.artist.trim(), social = opts.social !== 'none'; // a lone @ is a handle still to come
    const where = (at) => (photo ? F.fmtWhere(at, date, { street: opts.place === 'street', full: opts.date === 'full' }, lim.place) : '');
    const placeOwn = where(spot), place = placeEdit != null ? F.middot(placeEdit) : placeOwn, unnamed = photo && photo.gps && !spot && !locating;
    const lineOwn = photo ? F.wordsTo(credit && credit !== '@' ? credit : photo.artist, lim.line) : '';
    const line = lineEdit != null ? lineEdit : lineOwn;
    // Your @handle's logo, in place of its @ in the byline, while the line holds the one letter more it takes.
    const logo = social && /^@\S/.test(credit) && Array.from(line.trim()).length + 1 <= lim.line ? { name: opts.social, handle: credit } : null;
    if (photo) Object.assign(lim, F.limits(Object.assign({ location: place, line }, beside), true));
    // While it is typed in, all four parts keep their places on the print, drawn by their fields (typeLayer).
    const typed4 = (t) => (editing ? '\u00a0' : t.trim());
    const L = photo && (look === 'frame'
      ? F.layout(rect, opts.border, {
        camera: typed4(name),
        settings: typed4(exposure),
        location: typed4(place),
        line: typed4(line),
        logo: editing ? null : logo,
      }, opts.radius, fit === 'off' ? null : fit.split(':').map(Number))
      : F.layout(rect, 0, {}));
    // Slices cut the photo alone into columns; one is the photo alone, whole.
    const parts = photo && look === 'slice' && cols > 1 ? F.sliceRects(rect, cols, 1) : null;
    const sliced = !!parts;
    // Nothing around the photo (a frame with no border, details or Fit): the output is the photo alone.
    const bare = !!L && !sliced && L.W === rect.w && L.H === rect.h;
    // Grain, in the photo's pixels (null when None): sized by the whole crop, so slices take the same grain.
    const grained = L && F.grainFor(grain, L.u);
    const reach = photo ? F.blurFor(blur, pic) : 0; // how far the blur reaches to each side, in the photo's pixels (0: None)
    // Background, Subject: the subject is found once for the photo, on the device (subject.js), and stays sharp, or is what blurs. Until then the print
    // shows the whole photo blurred, and Export waits.
    const seek = reach && area !== 'all' ? photo.id : null, got = seek !== null && found && found.id === seek, sharp = got ? found.cv : null, finding = seek !== null && !sharp, cut = sharp && area; // cut: which side of it blurs, or null
    useEffect(() => {
      if (!finding) return;
      const none = () => { setArea('all'); say({ icon: 'alert', title: 'No subject found.', note: 'The whole photo is blurred.' }); };
      if (got) return none(); // looked for once already
      const w = Math.round(photo.W * photo.sf), ht = Math.round(photo.H * photo.sf);
      let off = false, job = null;
      // Started inside the promise, so a failure to start (its file didn't load, no memory) is a notice too, not Guard's screen.
      Promise.resolve().then(() => off ? null : (job = Subject.find(photo.preview, w, ht)).done).then((px) => {
        if (off) return;
        if (!px) { setFound({ id: seek, cv: null }); return none(); }
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = ht;
        cv.getContext('2d', { colorSpace: photo.colorSpace }).putImageData(new ImageData(px, w, ht), 0, 0);
        setFound({ id: seek, cv });
      }).catch((err) => {
        if (off) return;
        console.error(err);
        setArea('all');
        fail('Couldn’t find the subject.', 'The whole photo is blurred. Check your connection and try again.');
      });
      return () => { off = true; if (job) job.stop(); };
    }, [finding, seek]);
    const toned = F.BW[bw] || null; // black and white's tone, or null (Off)
    // The photo alone, whole, from an upright JPEG neither rotated, flipped, blurred, diffused, halated, toned nor grained: the original file (minus
    // its metadata), not a re-drawn copy.
    const lossless = !!(bare && !reach && !F.HDF[hdf] && !F.HALATION[halation] && !grained && !toned && photo.jpeg && !pose.q && !pose.flip && !pic.h && rect.w === pic.W && rect.h === pic.H && (opts.format === 'png' || opts.quality === 'high'));
    // The export carries the original's metadata: Remove at None, and the original's bytes reused or its EXIF rebuilt; or
    // at Location, its EXIF rebuilt.
    const keeps = !!photo && opts.remove !== 'all' && (photo.carries || (lossless && opts.remove === 'none'));
    const cropView = tab === 'crop' && !preview;
    const filtered = !!(reach || F.HDF[hdf] || F.HALATION[halation] || grained || toned);
    const key = L ? JSON.stringify([cropped, L.W, L.H, L.ox, L.oy, L.b, L.crop, L.lines, L.r, look, opts.paper, opts.remove, opts.format, opts.quality, slice, pose, blur, cut, hdf, halation, bw, grain, photo.id]) : '';
    // The print draws a blurred photo from one blurred copy of the whole of it, turned and corrected (streaked), made again
    // only when the blur or the pose changes, so a drag costs nothing more; the crop view doesn't show it. Let go as shot is.
    const st = streakCache.current;
    const streaks = () => {
      if (st.space !== photo.colorSpace) Object.assign(st, { cv: document.createElement('canvas'), space: photo.colorSpace, key: '' });
      const k = [photo.id, reach, pic.m, pic.h, cut].join();
      if (st.key !== k) {
        st.key = '';
        st.cv.width = Math.round(pic.W * photo.sf); st.cv.height = Math.round(pic.H * photo.sf);
        const on = (cv, p, corrected) => {
          const c = cv.getContext('2d', { colorSpace: photo.colorSpace });
          c.scale(cv.width / pic.W, cv.height / pic.H);
          paintPhoto(c, p, pic, corrected);
          return c;
        };
        let mask = null;
        if (sharp) { // the subject's mask, turned and corrected as the photo is
          const cv = document.createElement('canvas'), fixed = pic.h && document.createElement('canvas');
          cv.width = st.cv.width; cv.height = st.cv.height;
          if (fixed) F.correct(fixed, sharp, photo.W, photo.H, pic, photo.colorSpace);
          mask = on(cv, { preview: sharp, W: photo.W, H: photo.H }, fixed);
          if (fixed) fixed.width = 0; // freed at once, as iOS frees late
        }
        F.streakAll(on(st.cv, photo, shot), photo.colorSpace, Math.round(reach * photo.sf), mask, area === 'subject');
        if (mask) mask.canvas.width = 0;
        st.key = k;
      }
      return st.cv;
    };
    const streaked = reach && !cropView ? streaks() : null;
    if (!reach && st.key) { st.key = ''; st.cv.width = 0; }
    // Highlight diffusion's glow and Halation's rings, each one small map of the whole photo as the print has it (turned,
    // corrected, blurred: a streaked lamp glows along its streak), for the print and the export alike (an export from the
    // crop view, which doesn't show them, makes them then).
    const glows = () => {
      const steps = [[F.diffusion, F.HDF[hdf]], [F.halation, F.HALATION[halation]]].filter(([, step]) => step);
      if (!steps.length) return null;
      let src = null;
      const maps = steps.map(([make, step]) => {
        const was = glowCache.current[make.name], key = [photo.id, step, reach, pic.m, pic.h, cut].join();
        if (was && was.key === key) return was.cv;
        src = src || (reach ? streaks() : shot);
        if (!src) {
          src = document.createElement('canvas');
          src.width = Math.round(pic.W * photo.sf); src.height = Math.round(pic.H * photo.sf);
          const c = src.getContext('2d', { colorSpace: photo.colorSpace });
          c.scale(src.width / pic.W, src.height / pic.H);
          paintPhoto(c, photo, pic, null);
        }
        const cv = document.createElement('canvas'); // a new one each time: an export may still be drawing the last
        make(cv, src, pic.W, pic.H, photo.colorSpace, step);
        glowCache.current[make.name] = { key, cv };
        return cv;
      });
      if (src && !reach && src !== shot) src.width = 0; // its memory, on iOS
      return { maps, W: pic.W, H: pic.H };
    };
    const glow = cropView ? null : photo && glows();

    useEffect(() => { setReady(null); }, [key]);
    const live = useRef(''); // the key now: an export that finishes after a change isn't left waiting
    const fontText = useRef(''); // the caption last checked, so each is checked once (a check costs a drag frame 2ms) and a face that can't load is asked once
    live.current = key;

    // The output, as the print and Export's picture show it. edit: the filters' copies and maps, or null for none of them.
    const drawOutput = (ctx, lg, k, edit) => {
      const e = edit || {}, copy = e.streaked || shot; // already turned
      F.draw(ctx, copy || photo.preview, copy ? copy.width / pic.W : photo.sf, lg, opts.paper, copy ? undefined : pic.m, null, e.grained || null, e.toned || null, e.glow || null);
      if (sliced) drawCuts(ctx, cutsOf(rect.w, cols), rect.w, rect.h, gapOf(rect.w * k, cols) / k, 1 / k);
    };
    // Export's picture: exactly what comes out, before it does, also from the crop view, which shows no frame.
    const proof = useRef(null);
    useLayoutEffect(() => {
      const cv = proof.current;
      if (!cv || !sheetOpen || !L || !fontsLoaded) return;
      const dpr = window.devicePixelRatio || 1, k = Math.min(cv.parentNode.clientWidth / L.W, F.clamp(innerHeight * 0.22, 88, 200) / L.H);
      cv.width = Math.round(L.W * k * dpr); cv.height = Math.round(L.H * k * dpr);
      cv.style.width = L.W * k + 'px'; cv.style.height = L.H * k + 'px';
      const ctx = cv.getContext('2d', { colorSpace: photo.colorSpace });
      ctx.setTransform(k * dpr, 0, 0, k * dpr, 0, 0);
      ctx.imageSmoothingQuality = 'high';
      drawOutput(ctx, L, k, { streaked: reach ? streaks() : null, glow: glows(), grained, toned });
    }, [sheetOpen, sheetFor, key, size]);

    // Live preview, drawn before the screen paints so a rotation never shows an empty canvas. The framed view uses the
    // same drawing as the export, from the small copy; the crop view shows the whole photo under the crop box.
    useLayoutEffect(() => {
      const cv = canvas.current;
      if (!cv || !L) return;
      if (!fontsLoaded) { fontsReady.then(() => setSize((n) => n + 1)); return; }
      // New letters (Persian typed in) draw with what's loaded, then again once their face is in.
      const text = captionText(L);
      if (text !== fontText.current) {
        fontText.current = text;
        if (!FACES.every((f) => document.fonts.check(f, text))) loadFonts(text).then(() => setSize((n) => n + 1));
      }
      const box = stage.current;
      const ctx = cv.getContext('2d', { colorSpace: photo.colorSpace });
      if (!cropView || near) cv.style.cursor = ''; // a resize cursor left by the crop view
      // g, the shape on screen: in the crop view, the crop box and the part of the photo in view (vx, vy, vw, vh: all of it,
      // or the crop alone); in the framed view, the sheet's size, the print centred on it.
      const to = cropView ? Object.assign({ near: +near }, cropped, near ? { vx: cropped.x, vy: cropped.y, vw: cropped.w, vh: cropped.h } : { vx: 0, vy: 0, vw: pic.W, vh: pic.H }) : { W: L.W, H: L.H };
      const paint = (g, quality = 'high') => {
        const W = cropView ? g.vw : g.W, H = cropView ? g.vh : g.H;
        const k = Math.min((box.clientWidth - 2) / W, (box.clientHeight - 2) / H);
        cv.style.width = W * k + 'px';
        cv.style.height = H * k + 'px';
        // Typed in, the print is enlarged until its small type is 16px on screen, and drawn as sharp.
        zoom.current = editing ? Math.max(1, 16 / (F.K.foot * L.u * k)) : 1;
        const dpr = (window.devicePixelRatio || 1) * Math.min(zoom.current, 2);
        cv.width = Math.round(W * k * dpr);
        cv.height = Math.round(H * k * dpr);
        ctx.setTransform(k * dpr, 0, 0, k * dpr, 0, 0);
        ctx.imageSmoothingQuality = quality;
        // at: the cropped photo's box on the canvas, as fractions of it, which travel() keeps still.
        let at = [g.x - g.vx, g.y - g.vy, g.w, g.h];
        if (cropView) {
          ctx.translate(-g.vx, -g.vy);
          // At rest, a crop smaller than the preview's copy can show sharp comes from the photo itself.
          let sharp = null;
          if (near && g === to && quality === 'high' && !levelling && g.w * photo.sf < cv.width) try { sharp = F.closeUp(photo.img, pic, cropped, cv.width, photo.colorSpace); } catch (err) { console.error(err); }
          drawCropView(ctx, photo, pic, sharp || shot, g, 1 / k, levelling, toned, sharp ? cropped : part);
          if (sharp) sharp.width = 0;
        }
        else {
          const lg = g === to ? L : Object.assign({}, L, { W, H, ox: Math.floor((W - L.pw) / 2), oy: Math.floor((H - L.ph) / 2) });
          // Grain costs a frame several times its budget (some 140ms at 1179 × 1000 in Chrome), so moving frames leave it out and
          // it comes with the sharp one.
          drawOutput(ctx, lg, k, before ? null : { streaked, glow, grained: quality === 'high' ? grained : null, toned });
          at = [lg.ox + L.b, lg.oy + L.b, L.crop.w, L.crop.h];
        }
        onScreen.current = { cropView, g, at: at.map((v, i) => v / (i % 2 ? H : W)) };
        // Reset crop sits at the photo's bottom edge: on the print, above the paper and its caption.
        const [, y, , hh] = onScreen.current.at;
        cv.parentElement.style.setProperty('--gap', sliced ? gapOf(W * k, cols) + 'px' : '0px'); // between the export's shades, as between the slices
        cv.parentElement.style.setProperty('--above', y * 100 + '%'); // Edit's pill, at its top edge
        // The caption's box, for its cue: its rows, 6px clear of their letters.
        if (!cropView && L.lines.length) {
          const top = (H - L.ph) / 2 + L.b + L.crop.h, rows = L.lines.map((ln) => ln.y), px = 6 / k, y0 = Math.max(top, (H - L.ph) / 2 + Math.min(...rows) - 3 * L.u - px), y1 = (H - L.ph) / 2 + Math.max(...rows) + L.u + px, x0 = (W - L.pw) / 2 + L.inset - px;
          [['--cap-x', x0 / W], ['--cap-y', y0 / H], ['--cap-h', (y1 - y0) / H]].forEach(([n, v]) => cv.parentElement.style.setProperty(n, v * 100 + '%'));
        }
        cv.parentElement.style.setProperty('--below', cropView ? '0%' : (1 - y - hh) * 100 + '%');
      };
      // From what is on screen, mid-ease included, on the app's ease-out (the browser's timing gives its exact curve).
      const was = onScreen.current, from = ease.current && !still() && was && was.cropView === cropView ? was.g : null;
      ease.current = false;
      // High-quality resampling costs a frame its budget (23ms against 4ms, measured in Chrome), so a drag, a pinch or an
      // ease draws plain frames, without grain, and the photo sharpens, its grain in, once they stop.
      const now = performance.now(), moving = pointers.current.size > 0 || now - painted.current < 150;
      painted.current = now;
      if (!from) {
        if (!moving) return paint(to);
        paint(to, 'low');
        const t = setTimeout(() => paint(to), 150);
        return () => clearTimeout(t);
      }
      const a = new Animation(new KeyframeEffect(null, null, { duration: dur('panel'), easing: curve('out'), fill: 'forwards' }));
      let raf = 0;
      const step = () => {
        const p = a.effect.getComputedTiming().progress || 0;
        paint(p >= 1 ? to : Object.fromEntries(Object.keys(to).map((n) => [n, from[n] + (to[n] - from[n]) * p])), p >= 1 ? 'high' : 'low');
        if (p < 1) raf = requestAnimationFrame(step);
      };
      a.play();
      step();
      return () => { cancelAnimationFrame(raf); a.cancel(); };
    }, [key, cropView, near, before, size, levelling, editing]); // not on every render: an export's progress would redraw it a dozen times
    // The caption typed in: the print grows around the part's own side, far enough in for its words to show, and moves up
    // only as far as the keyboard asks. iOS lays the page out under its keyboard and says what is left in visualViewport.
    const zoom = useRef(1), layer = useRef(null);
    useLayoutEffect(() => {
      const cv = canvas.current, shot = cv && cv.parentElement;
      if (!shot) return;
      if (!editing || !layer.current) { shot.style.transform = ''; return; }
      const vv = window.visualViewport;
      const put = () => {
        // iOS moves the page as a field takes focus from the keyboard's arrows, fixed boxes and all: every place is the
        // layer's own, so print, fields and buttons stay together, and `moved` puts them back where the eye is.
        const o = layer.current.getBoundingClientRect(), moved = Math.max(-o.y, vv ? vv.offsetTop : 0, 0);
        const st = stage.current.getBoundingClientRect(), left = st.x - o.x + shot.offsetLeft, top = st.y - o.y + shot.offsetTop, k = cv.offsetWidth / L.W, z = zoom.current, vw = innerWidth;
        const at = (ln) => [(L.ox + ln.x) * k, (L.oy + ln.y) * k], leftSide = LEFT.includes(editing);
        const [X] = at(L.lines[leftSide ? 0 : 1]), foot = (L.oy + L.ph) * k, seen = vv ? vv.height : innerHeight;
        // On a print wider than the screen, 28px in from the screen's edge; else where it was.
        const spill = L.pw * k * z > vw, to = !spill ? left + X : leftSide ? 28 : vw - 28;
        const x = to - left - X * z, y = moved + Math.min(foot - foot * z, seen - 60 - top - foot * z), move = 'translate(' + x + 'px,' + y + 'px)';
        shot.style.transform = move + ' scale(' + z + ')';
        const el = layer.current, row = F.K.row * L.u * k * z, wide = (ln, t) => Array.from(t).length * 0.6 * F.K[ln.kind] * L.u * k * z;
        Object.assign(el.firstChild.style, { left: left + 'px', top: top + 'px', transform: move });
        const fields = Object.fromEntries([...el.querySelectorAll('input')].map((n) => [n.name, n]));
        // Each part stands where the print has it, whole and at its size, whichever is typed in (the owner's ask, December 2026):
        // the other side runs out of view. Each field runs from its edge to the print's middle or its own words' end, or, on a
        // print wider than the screen, to the screen's middle or its own words' end, so a tap on the other half takes the other side. The one in hand stops at the screen's edge, so a long line scrolls under the caret;
        // an empty one with no room for its words (is-tight) says nothing.
        const near = 16 - left - x, far = vw - 16 - left - x;
        [['camera', 'place', 0], ['settings', 'line', 2]].forEach(([a, b, i]) => {
          const la = L.lines[i], lb = L.lines[i + 1], [xa, ya] = at(la), [xb] = at(lb), ends = (n, ln) => wide(ln, n.value || n.placeholder);
          const tight = ends(fields[a], la) + ends(fields[b], lb) + F.K.side * L.u * k * z > (xb - xa) * z;
          for (const n of [fields[a], fields[b]]) n.classList.toggle('is-tight', tight && !n.value && n.name !== editing);
          let mid = between(xa * z + wide(la, fields[a].value || (tight ? '' : fields[a].placeholder)), xb * z - wide(lb, fields[b].value || (tight ? '' : fields[b].placeholder)), (L.ox + L.pw / 2) * k * z, 16);
          if (spill) mid = leftSide ? Math.min(mid, Math.max(xa * z + ends(fields[a], la) + 16, vw / 2 - left - x)) : Math.max(mid, Math.min(xb * z - ends(fields[b], lb) - 16, vw / 2 - left - x));
          [[fields[a], la, xa * z, editing === a ? Math.min(mid, far) : mid], [fields[b], lb, editing === b ? Math.max(mid, near) : mid, xb * z]].forEach(([n, ln, x0, x1]) => {
            const fs = F.K[ln.kind] * L.u * k * z;
            // Its baseline on the print's: JetBrains Mono's sits 0.36 of its size under a line's middle.
            Object.assign(n.style, { left: x0 + 'px', width: Math.max(0, x1 - x0) + 'px', top: ya * z - row / 2 - 0.36 * fs - (i ? 0 : 18) + 'px', height: row + 'px', fontSize: fs + 'px', lineHeight: row + 'px' });
          });
        });
        const tools = el.querySelector('.type-tools');
        Object.assign(tools.style, { top: foot * z + 12 + 'px', left: leftSide ? X * z + 'px' : 'auto', right: leftSide ? 'auto' : -X * z + 'px', width: spill ? vw - 56 + 'px' : 'auto' });
        tools.lastChild.hidden = !spill; // the way to the other side, where it is out of view
      };
      put();
      if (!vv) return;
      const back = () => { if (vv.offsetTop || layer.current.getBoundingClientRect().y) scrollTo(0, 0); put(); };
      const late = setTimeout(back, 400); // the keyboard and iOS's scroll have settled
      vv.addEventListener('resize', back); vv.addEventListener('scroll', back);
      return () => { clearTimeout(late); vv.removeEventListener('resize', back); vv.removeEventListener('scroll', back); };
    }, [editing, key, size, name, exposure, place, line]);
    const edit = (part) => {
      ReactDOM.flushSync(() => setEditing(part));
      const el = layer.current.querySelector('[name=' + part + ']');
      // In the tap itself, or iOS keeps its keyboard down; the print does the moving, not the page.
      el.focus({ preventScroll: true });
      el.setSelectionRange(el.value.length, el.value.length);
    };
    // The caption's part nearest a tap on or round the caption, or null: its row by height, then its side by the words there.
    const partAt = (e) => {
      if (tab !== 'frame' || look !== 'frame' || !L.lines.length) return null;
      const c = canvas.current.getBoundingClientRect(), k = c.width / L.W, x = (e.clientX - c.x) / k - L.ox, y = (e.clientY - c.y) / k - L.oy, over = 8 / k;
      if (y < L.b + L.crop.h - over || y > L.ph + 3 * over) return null;
      const rows = [...new Set(L.lines.map((ln) => ln.y))], first = name.trim() || place.trim();
      const low = rows.length > 1 ? y > (rows[0] + rows[1]) / 2 - F.K.cap * F.K.foot * L.u / 2 : !first;
      if (!name.trim() && !exposure.trim()) { // the right side alone, set from the left edge: past its words, the camera's, to add
        const end = L.inset + Array.from((low ? line : place).trim()).length * 0.6 * F.K.foot * L.u;
        return x > (end + L.pw - L.inset) / 2 ? (low ? 'settings' : 'camera') : low ? 'line' : 'place';
      }
      const wide = (t, kind) => Array.from(t.trim()).length * 0.6 * F.K[kind] * L.u;
      const mid = between(L.inset + wide(low ? exposure : name, low ? 'foot' : 'name'), L.pw - L.inset - wide(low ? line : place, 'foot'), L.pw / 2, 0);
      return x < mid ? (low ? 'settings' : 'camera') : low ? 'line' : 'place';
    };
    // A turn or a flip: the new drawing starts where the old one was, turned a quarter back (at the old one's size) or
    // mirrored back, and settles, so the eye follows the photo round.
    useLayoutEffect(() => {
      const s = spin.current, cv = canvas.current;
      spin.current = null;
      if (!s || !cv || still()) return;
      const k = ' scale(' + s.w / cv.offsetHeight + ')';
      const from = { left: 'rotate(90deg)' + k, flipH: 'scaleX(-1)' }[s.how];
      cv.animate([{ transform: from }, { transform: 'none' }], { duration: 420, easing: curve('out') });
    }, [key]);

    // A pointer's place in photo pixels, and screen px per photo px (the crop view shows the whole photo).
    function toPhoto(e) {
      const r = canvas.current.getBoundingClientRect(), k = r.width / pic.W;
      return [(e.clientX - r.left) / k, (e.clientY - r.top) / k, k];
    }
    // In the crop view, the box's corner under the pointer, given as the opposite corner to resize from; or null.
    function cornerAt(e) {
      const [px, py, k] = toPhoto(e), reach = 28 / k, x0 = cropped.x, y0 = cropped.y, x1 = cropped.x + cropped.w, y1 = cropped.y + cropped.h;
      for (const [x, y, ox, oy] of [[x0, y0, x1, y1], [x1, y0, x0, y1], [x0, y1, x1, y0], [x1, y1, x0, y0]]) {
        if (Math.abs(px - x) < reach && Math.abs(py - y) < reach) return [ox, oy];
      }
      return null;
    }
    // framed: the crop was last changed on the framed print, where a stray pinch is easy to make; the photo then
    // offers a way back. A move that changes nothing (the box already at an edge) keeps the crop, and its flag, as they are.
    // The zoom the box is drawn at: past crop.zoom where an angle has shrunk it, so a move or a pinch carries on from
    // the box on screen instead of growing it back.
    const drawnZoom = (c) => pic.h ? Math.max(c.zoom, F.cropRect(pic.W, pic.H, ratio, 1, pic.W / 2, pic.H / 2, pic.h).h / F.cropRect(pic.W, pic.H, ratio, c.zoom, c.cx, c.cy, pic.h).h) : c.zoom;
    const zoomTo = (c, zoom, cx, cy, shape = ratio) => {
      const r = F.cropRect(pic.W, pic.H, shape, zoom, cx, cy, pic.h, true), x = r.x + r.w / 2, y = r.y + r.h / 2;
      return zoom === c.zoom && x === c.cx && y === c.cy ? c : Object.assign({}, c, { zoom, cx: x, cy: y, framed: !cropView });
    };

    // In the crop view of the whole photo (Ratio), a corner resizes the box from the opposite one, inside it moves it, and two fingers resize
    // it; in the closer view (near) and the framed one, one finger moves the photo and two zoom it.
    // In Edit, the photo held still shows it without its filters until it is let go.
    const comparing = useRef(0); // the hold's timer, then true while it shows
    const letBe = () => { if (comparing.current !== true) clearTimeout(comparing.current); else setBefore(false); comparing.current = 0; };
    function onPointer(e) {
      const m = pointers.current;
      if (e.type === 'pointerdown') {
        letBe();
        if (tab === 'edit' && !preview && filtered && !m.size && !e.button) comparing.current = setTimeout(() => {
          comparing.current = true; tap.current = null; // no tap, as it ends
          setBefore(true); set('compared', true);
        }, 250);
      } else if (e.type !== 'pointermove') letBe();
      else if (comparing.current === true) return;
      if (e.type === 'pointerdown') {
        e.currentTarget.setPointerCapture(e.pointerId);
        m.set(e.pointerId, { x: e.clientX, y: e.clientY });
        grab.current = cropView && !near && m.size === 1 ? cornerAt(e) : null;
        tap.current = !cropView && m.size === 1 ? { x: e.clientX, y: e.clientY } : null;
        return;
      }
      if (e.type !== 'pointermove') { m.delete(e.pointerId); grab.current = null; if (e.type === 'pointercancel') tap.current = null; return; }
      if (!L) return;
      if (!m.has(e.pointerId)) {
        // A mouse over a corner shows that it resizes.
        if (cropView && !near && e.pointerType === 'mouse') {
          const c = cornerAt(e), [px, py] = toPhoto(e);
          e.currentTarget.style.cursor = c ? ((c[0] > px) === (c[1] > py) ? 'nwse-resize' : 'nesw-resize') : '';
        }
        return;
      }
      // A tap's jitter moves nothing, so it can't leave a Reset crop behind; past 6px it is a drag, and its first move
      // covers the whole way from where the finger went down.
      if (tap.current) { if (Math.hypot(e.clientX - tap.current.x, e.clientY - tap.current.y) < 6) return; tap.current = null; letBe(); }
      if (cropView && !near && !opts.hinted) set('hinted', true);
      if (grab.current && m.size === 1) {
        const [px, py] = toPhoto(e), [ax, ay] = grab.current;
        // With Custom, unless it is locked, the corner goes where the finger does, inside the photo, and the ratio's two sides follow it.
        let free = ratio;
        if (crop.ratio === 'custom' && !opts.locked) {
          const sides = F.sidesOf(Math.max(1, Math.abs(F.clamp(px, 0, pic.W) - ax)), Math.max(1, Math.abs(F.clamp(py, 0, pic.H) - ay)));
          free = sides[0] / sides[1];
          set('custom', sides);
        }
        const base = F.cropRect(pic.W, pic.H, free, 1, pic.W / 2, pic.H / 2, pic.h);
        const zoom = F.clamp(Math.min(base.w / Math.max(1, Math.abs(px - ax)), base.h / Math.max(1, Math.abs(py - ay))), 1, 8);
        const sx = px < ax ? -1 : 1, sy = py < ay ? -1 : 1;
        setCrop((c) => zoomTo(c, zoom, ax + sx * base.w / zoom / 2, ay + sy * base.h / zoom / 2, free));
        return;
      }
      const before = [...m.values()];
      m.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const after = [...m.values()];
      const mid = (a) => ({ x: a.reduce((s, p) => s + p.x, 0) / a.length, y: a.reduce((s, p) => s + p.y, 0) / a.length });
      const dist = (a) => Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1;
      const k = canvas.current.clientWidth / (near ? cropped.w : cropView ? pic.W : L.W); // screen px per photo px
      const dir = cropView && !near ? 1 : -1, m0 = mid(before), m1 = mid(after);
      // Slices with a shape slide along the crop.
      const spare = shape && !cropView && after.length === 1 ? [cropped.w - rect.w, cropped.h - rect.h] : [0, 0];
      if (spare[0] > 1 || spare[1] > 1) {
        const d = spare[0] > spare[1] ? (m1.x - m0.x) / k / spare[0] : (m1.y - m0.y) / k / spare[1];
        return setSlice((c) => Object.assign({}, c, { at: F.clamp(c.at - d, 0, 1) }));
      }
      const pinch = after.length > 1 ? dist(after) / dist(before) : 1;
      setCrop((c) => zoomTo(c, F.clamp(cropView && !near ? drawnZoom(c) / pinch : drawnZoom(c) * pinch, 1, 8), c.cx + dir * (m1.x - m0.x) / k, c.cy + dir * (m1.y - m0.y) / k));
    }
    // Into the preview and out: the print travels and grows to the middle of the screen while the editor fades around
    // it, and back (a view transition, with the print as its own layer in app.css). Without View Transitions, or with
    // Reduce Motion, it changes at once. Resolves once the print has landed.
    const showPreview = (on) => {
      if (on === true && !opts.tapped) set('tapped', true);
      // Out of it, focus goes back to the print, as the hint that held it is gone.
      const go = () => { previewing.current = on; ReactDOM.flushSync(() => setPreview(on)); if (!on && canvas.current) canvas.current.focus({ preventScroll: true }); };
      if (document.startViewTransition && !still()) return document.startViewTransition(go).finished.catch(() => {});
      go();
      return Promise.resolve();
    };
    // Between tabs and between Styles (Frame, Slice, Photo only): the photo holds still while the drawing around it changes.
    // The new drawing starts with its photo where the old one's was and settles into place; a copy of the old drawing
    // rides along on top and dissolves, so paper, caption and cuts fade from one into the other and the photo never jumps.
    // Where the new drawing reaches past the old one (paper coming in), it fades in first, then the old copy fades out,
    // so the photo never dims. Not a view transition: WebKit snapped the controls changed inside one (the Style marker,
    // the tab bar's pill) instead of sliding them. The rest changes at once; with Reduce Motion, all of it cuts.
    // fly(r, P, Q): the transform that puts box P ({ x, y, w }, on screen) of element r on box Q, at P's own shape.
    const fly = (r, P, Q) => {
      const s = Q.w / P.w, cx = r.x + r.width / 2, cy = r.y + r.height / 2;
      return 'translate(' + (Q.x - cx - s * (P.x - cx)) + 'px,' + (Q.y - cy - s * (P.y - cy)) + 'px) scale(' + s + ')';
    };
    const travel = (update) => {
      const c = canvas.current, was = onScreen.current, a = !still() && c && was && c.getBoundingClientRect();
      stage.current.querySelectorAll('.ghost').forEach((n) => n.remove()); // one still dissolving is let go
      let old = null;
      if (a && a.width) {
        old = document.createElement('canvas');
        old.width = c.width; old.height = c.height;
        old.className = c.className + ' ghost';
        old.getContext('2d', { colorSpace: photo.colorSpace }).drawImage(c, 0, 0);
      }
      // The drawing it brings comes as a moving frame (plain, no grain): the stage's resize draws it again at once.
      if (old) painted.current = performance.now();
      const st = stage.current, room = st.clientWidth + 'x' + st.clientHeight;
      ReactDOM.flushSync(update);
      // Edit's panel and Layout's differ in height and draw the same: the stage's new size is drawn now, to travel too.
      if (old && onScreen.current === was && st.clientWidth + 'x' + st.clientHeight !== room) ReactDOM.flushSync(() => setSize((n) => n + 1));
      // A travel or spin still running is let go, so the new box is measured without its transform (`a`, taken before,
      // keeps where the print is now); stage-in, a CSS animation, stays.
      if (old) c.getAnimations().forEach((x) => x instanceof CSSAnimation || x.cancel());
      const b = old && c.getBoundingClientRect(), now = onScreen.current;
      if (!b || !b.width || now === was) return;
      // The photo's box on screen, before (A) and after (B).
      const box = (r, f) => ({ x: r.x + f[0] * r.width, y: r.y + f[1] * r.height, w: f[2] * r.width });
      const A = box(a, was.at), B = box(b, now.at), k = A.w / B.w;
      // The new drawing's box as it starts, at the old photo: within the old drawing's, the old copy alone dissolves.
      const x0 = A.x - k * (B.x - b.x), y0 = A.y - k * (B.y - b.y);
      const within = x0 >= a.x - 1 && y0 >= a.y - 1 && x0 + k * b.width <= a.right + 1 && y0 + k * b.height <= a.bottom + 1;
      const s = c.parentNode.getBoundingClientRect();
      // Inside paper coming in, the copy's ring would draw a line over the photo.
      Object.assign(old.style, { left: a.x - s.x + 'px', top: a.y - s.y + 'px', width: a.width + 'px', height: a.height + 'px', boxShadow: within ? '' : 'none' });
      c.after(old);
      // The move on the sheet's iOS curve; the dissolve on a gentler one, as the iOS curve spends most of itself at once.
      const duration = dur('push'), move = { duration, easing: curve('ios') }, fade = { duration, easing: 'ease' };
      c.animate([{ transform: fly(b, B, A) }, { transform: 'none' }], move);
      old.animate([{ transform: 'none' }, { transform: fly(a, A, B) }], move);
      if (!within) c.animate([{ opacity: 0 }, { opacity: 1, offset: 0.5 }, { opacity: 1 }], fade);
      old.animate(within ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], fade).onfinish = () => old.remove();
    };
    // The viewfinder opens onto the photo. As a photo comes in over the empty frame, it
    // grows out of the frame into its place while the frame's two corner marks fly out to its corners (the crop box's,
    // or the photo's on the print) and fade as they reach them. The marks flown are copies, over the stage, as the empty
    // frame goes under them; with Reduce Motion all of it cuts.
    const bracket = useRef(null);
    // The photo's box on screen at its last paint, with the canvas's (r).
    const photoBox = () => {
      const cv = canvas.current, at = onScreen.current && onScreen.current.at, r = cv && cv.getBoundingClientRect();
      return r && r.width && at ? { r, x: r.x + at[0] * r.width, y: r.y + at[1] * r.height, w: at[2] * r.width, h: at[3] * r.height } : null;
    };
    // Before a photo comes in: the empty frame, and copies of its marks if they have drawn (a photo opened at launch can
    // land while they draw).
    const holdIn = () => {
      const e = stage.current.querySelector('.empty'), ms = e ? [...e.querySelectorAll('.empty__mark')] : [];
      const drawing = ms.some((m) => m.firstChild.getAnimations().some((a) => a.playState === 'running'));
      bracket.current = e && !still() ? { E: e.getBoundingClientRect(), marks: drawing ? [] : ms.map((m) => [m.cloneNode(true), m.getBoundingClientRect()]), was: onScreen.current, t: performance.now() } : null;
    };
    useLayoutEffect(() => {
      const b = bracket.current, st = stage.current;
      if (!b) return;
      // It flies once the photo is drawn (its faces may still be loading), or not at all if that takes long.
      const drawn = onScreen.current !== b.was, late = performance.now() - b.t > 400;
      if (!drawn && !late) return;
      bracket.current = null;
      const E = b.E, P = drawn && !late && photoBox();
      if (!P) return;
      const s = st.getBoundingClientRect(), move = { duration: dur('push'), easing: curve('ios') };
      // The photo at its own shape, fitted and centred in the frame.
      const k = Math.min(E.width / P.w, E.height / P.h), small = fly(P.r, P, { x: E.x + (E.width - k * P.w) / 2, y: E.y + (E.height - k * P.h) / 2, w: k * P.w });
      canvas.current.animate([{ transform: small }, { transform: 'none' }], move);
      b.marks.forEach(([m, r], i) => {
        m.classList.add('is-flying');
        Object.assign(m.style, { left: r.x - s.x + 'px', top: r.y - s.y + 'px', right: 'auto', bottom: 'auto', rotate: i ? '180deg' : 'none' });
        st.append(m);
        // The top-left mark's corner on the photo's top-left, the bottom-right one's on its bottom-right.
        const d = i ? P.x + P.w - r.right + 'px ' + (P.y + P.h - r.bottom) + 'px' : P.x - r.x + 'px ' + (P.y - r.y) + 'px';
        m.animate({ translate: ['0 0', d] }, move);
        m.animate({ opacity: [1, 1, 0] }, { duration: move.duration, easing: 'ease' }).onfinish = () => m.remove();
      });
    }, [photo, key, size]);
    // What a choice brings into its tool (a Style's groups, a mode's control) fades in where it stands; nothing moves.
    const enter = (sel) => still() || document.querySelectorAll(sel).forEach((n) => n.animate([{ opacity: 0, offset: 0 }], { duration: dur('base'), easing: curve('out') }));
    // A tile opens its menu, or its control over the tiles until its tick (a ruler, Custom's two sides: what a menu can't hold).
    // Its Cancel, and Esc, put back what it changed (closeKnob's was); any other way out, a tab or Export, keeps it.
    // Rotate and Flip act at once. From the keyboard, focus goes in and comes back.
    const pickKnob = (it, e) => {
      if (it.act) return it.act();
      const angle = it.id in LIMIT;
      if (angle) easeNext();
      if (!it.options) keepUntouched();
      ReactDOM.flushSync(() => { setKnob(it.id); if (angle) setMode(it.id); });
      if (!it.options) enter('.tool.is-current > *');
      if (!e.detail) document.querySelector(it.options ? '.menu [aria-checked="true"]' : '.tool.is-current :is(.ruler, input)').focus();
    };
    const closeKnob = (e, was) => {
      const id = knob === 'custom' ? 'ratio' : knob, card = !document.querySelector('.menu');
      if (near || was) easeNext();
      ReactDOM.flushSync(() => {
        setKnob(null); setMode('crop'); setTyping(false);
        if (was) { setPose(was.pose); setCrop(was.crop); set('custom', was.custom); set('locked', was.locked); } else if (customBad) set('custom', lastCustom.current);
      });
      if (card) enter('.tool.is-current > *');
      if (e && !e.detail) document.querySelector('.tool.is-current [data-knob="' + id + '"]').focus();
    };
    // Custom goes on to its two sides; any other choice closes the menu.
    const chooseIn = (it) => (id, e) => {
      if (id === 'custom') { keepUntouched(); ReactDOM.flushSync(() => setKnob('custom')); enter('.tool.is-current > *'); } else closeKnob(e);
      if (id !== it.value) it.onChange(id);
    };
    // Esc closes what is open (off a tile, focus stays where it was), a control over the tiles as its Cancel does; under the
    // sheet or in the preview it is theirs.
    useEffect(() => {
      if (!knob || sheetOpen || preview) return;
      const esc = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); closeKnob({ detail: 0 }, document.querySelector('.menu') ? null : untouched.current); } };
      addEventListener('keydown', esc);
      return () => removeEventListener('keydown', esc);
    });
    // The tab asked for last, so a finger scrubbing across the tab bar asks for each tab once.
    const asked = useRef(tab);
    useLayoutEffect(() => { asked.current = tab; }, [tab]);
    const toTab = (id) => { if (id !== asked.current) { asked.current = id; travel(() => { setTab(id); setKnob(null); setMode('crop'); setTyping(false); if (customBad) set('custom', lastCustom.current); }); } };
    // On the framed photo a tap, Enter or Space shows the output alone (a click with no pointer is a key's or VoiceOver's).
    // In Layout a tap on or round the caption types in its nearest part instead.
    const onTap = (e) => {
      const part = tap.current && partAt(e);
      if (part) edit(part); else if (tap.current || e.detail === 0) showPreview(true);
      tap.current = null;
    };
    const onFramedKey = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showPreview(true); } };
    // A mouse wheel or a trackpad zooms in and out, where there are no two fingers.
    const onWheel = (e) => setCrop((c) => zoomTo(c, F.clamp(drawnZoom(c) * Math.exp(-e.deltaY / 400), 1, 8), c.cx, c.cy));
    // In the crop view, keys do what a drag does: arrows move the box (2% of the photo, 10% with Shift), plus and minus
    // grow and shrink it, as spreading and pinching two fingers do there.
    function onKey(e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return; // the browser's own shortcuts (back, zoom) stay its own
      const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] || [0, 0];
      const grow = { '+': 1.1, '=': 1.1, '-': 1 / 1.1, '_': 1 / 1.1 }[e.key] || 1;
      if (!move[0] && !move[1] && grow === 1) return;
      e.preventDefault();
      if (!near && !opts.hinted) set('hinted', true);
      const step = (near ? Math.min(cropped.w, cropped.h) : Math.min(pic.W, pic.H)) * (e.shiftKey ? 0.1 : 0.02);
      easeNext();
      setCrop((c) => zoomTo(c, F.clamp(near ? drawnZoom(c) * grow : drawnZoom(c) / grow, 1, 8), c.cx + move[0] * step, c.cy + move[1] * step));
    }

    // Shares the files (iOS: the share sheet, to Photos and anywhere else), or downloads them when asked to save or
    // the browser can't share.
    async function share(files, made, save) {
      const counted = () => opts.counts && count(['export:' + look].concat(Object.entries({ bw, blur, hdf, halation, grain }).filter(([, v]) => v !== 'none' && v !== 'off').map((f) => f.join(':'))));
      const size = MB(files.reduce((n, f) => n + f.size, 0));
      const what = dots(files.length > 1 && files.length + ' images', size);
      if (!save && navigator.canShare && navigator.canShare({ files })) {
        try {
          await navigator.share({ files });
          setReady(null);
          counted();
        } catch (err) {
          if (err.name === 'AbortError') return;
          if (err.name !== 'NotAllowedError') throw err;
          // iOS only shares right after a tap; a long export loses that, so the next tap shares, unless the photo or
          // its settings changed meanwhile.
          if (made !== live.current) return say({ icon: 'alert', title: 'Couldn’t share this export.', note: 'The photo changed while it was made. Tap Export again.' });
          setReady(files);
          say({ icon: 'share', title: 'Ready to share.', note: what + '. Tap Share again.' });
        }
      } else {
        for (const [i, f] of files.entries()) {
          if (i && i % 10 === 0) await new Promise((r) => setTimeout(r, 1200)); // Chrome drops downloads past ten at once
          const a = document.createElement('a');
          a.href = URL.createObjectURL(f);
          a.download = f.name;
          a.click();
          // Not sooner: Chrome holds a second download until "Download multiple files" is allowed, and a revoked URL fails it.
          setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        }
        counted();
      }
    }

    // One export at a time: a second tap (the sheet's Share tapped twice as it closes) would start another, and a second
    // share sheet, which iOS refuses.
    const running = useRef(false);
    // The export's progress, shown on the print itself (.is-export in app.css): a shade over it lifts from the top as its
    // rows are done, slice by slice, and the line under it counts. Set on those elements alone, not through React: a
    // render of the app per step took over a tenth of an export's time. Between the encoder's steps it glides, a frame at a
    // time and only ever forward.
    const cancelled = useRef(false);
    const cancelExport = () => { cancelled.current = true; };
    const progress = useRef({ to: 0, at: 0, raf: 0 });
    const drawProgress = (p) => {
      const app = stage.current && stage.current.parentNode, count = app && app.querySelector('.export-line__pct');
      if (!count) return;
      const shades = app.querySelectorAll('.shade > i');
      shades.forEach((n, i) => { n.style.translate = '0 ' + F.clamp(p * shades.length - i, 0, 1) * 100 + '%'; });
      count.textContent = Math.round(p * 100) + '%';
      count.parentNode.setAttribute('aria-valuenow', Math.round(p * 100));
    };
    const setProgress = (to) => {
      const g = progress.current;
      g.to = to;
      if (still() || !to) { cancelAnimationFrame(g.raf); g.raf = 0; return drawProgress(g.at = to); }
      if (g.raf) return;
      let last = performance.now();
      const step = (now) => {
        g.at += (g.to - g.at) * (1 - Math.exp(-Math.max(0, now - last) / 60));
        last = now;
        if (g.to - g.at < 0.002) g.at = g.to;
        drawProgress(g.at);
        g.raf = g.at < g.to ? requestAnimationFrame(step) : 0;
      };
      g.raf = requestAnimationFrame(step);
    };
    async function exportFrame(save) {
      if (running.current) return;
      running.current = true;
      if (ready) return share(ready, key).catch(() => fail('Couldn’t share.', 'Try again.')).finally(() => { running.current = false; });
      setBusy(true);
      cancelled.current = false;
      const stopped = () => cancelled.current;
      try {
        const out = F.output({ name: photo.name, src: photo.src, jpeg: lossless ? photo.jpeg : null, remove: opts.remove, framed: look === 'frame' && !bare, n: sliced ? parts.length : 1 });
        const ext = opts.format === 'png' ? 'png' : 'jpg', type = opts.format === 'png' ? 'image/png' : 'image/jpeg';
        let files;
        if (out.bytes) files = [new File([out.bytes], out.names[0] + '.jpg', { type: 'image/jpeg' })];
        else {
          // The print takes the screen while it is made, once the sheet is out of its way. The original's bytes, reused,
          // take no time: nothing to show.
          await new Promise((r) => setTimeout(r, still() ? 0 : SHEET_OUT));
          await showPreview('export');
          setProgress(0);
          await fontsReady;
          await loadFonts(captionText(L));
          const jobs = sliced ? parts.map((r) => F.layout(r, 0, {})) : [L], glow = glows(); // once: an angle changed meanwhile isn't this export's
          files = [];
          for (let i = 0; i < jobs.length; i++) {
            const blob = await F.exportImage(photo.img, jobs[i], opts.paper, photo.colorSpace, photo.icc, {
              format: opts.format, quality: QUALITY[opts.quality], full: opts.quality === 'high', exif: out.exif, pic, blur: reach, keep: sharp && { src: sharp, sf: photo.sf, moves: area === 'subject' }, grain: grained, bw: toned, glow, stopped, onProgress: (p) => setProgress((i + p) / jobs.length),
            });
            if (stopped()) return;
            files.push(new File([blob], out.names[i] + '.' + ext, { type }));
          }
          await new Promise((r) => setTimeout(r, still() ? 0 : 200)); // the last of the shade slides off before the print goes back
          drawProgress(1);
        }
        await share(files, key, save);
      } catch (err) {
        if (stopped()) return;
        console.error(err);
        fail('Couldn’t export.', 'Nothing was saved. Try again.');
      } finally {
        if (previewing.current === 'export') showPreview(false);
        setBusy(false);
        running.current = false;
      }
    }

    const pick = () => input.current.click();
    const noExport = busy || !!loading || customBad || finding; // loading: it would finish on the photo being replaced
    // The sheet holds Settings, Export or Photo info: its content switches before it shows, so it never opens on
    // another's. Export is short, so it fits its content ('fit' has no top in app.css) and drags only down, to close.
    const openSheet = (which) => {
      ReactDOM.flushSync(() => setSheetFor(which));
      sheet.current.dataset.detent = which === 'export' ? 'fit' : 'medium'; sheet.current.showModal(); setSheetOpen(true);
      sheet.current.querySelector('.s-body').scrollTop = 0; // its list kept the last face's scroll: each opens at its top
    };
    const closeSheet = () => {
      const d = sheet.current;
      const shut = () => { d.classList.remove('closing'); d.close(); d.style.removeProperty('--drag'); d.style.removeProperty('--lift'); };
      setSheetOpen(false);
      if (still()) return shut();
      d.classList.add('closing');
      setTimeout(shut, SHEET_OUT);
    };
    const centre = () => ({ zoom: 1, cx: pic.W / 2, cy: pic.H / 2 });
    const def = photo && F.cropRect(pic.W, pic.H, ratio, 1, pic.W / 2, pic.H / 2, pic.h);
    const moved = !!(cropped && (cropped.x !== def.x || cropped.y !== def.y || cropped.w !== def.w));
    const isPreset = crop.ratio !== 'orig' && crop.ratio !== 'custom' && crop.ratio !== '1:1';
    const fmt = opts.format === 'png' ? 'PNG' : 'JPEG';
    const readout = !photo ? ''
      : lossless ? dots('JPEG', 'original image data')
      : sliced ? dots(parts.length + ' images', fmt, parts[0].w + ' × ' + parts[0].h + ' each')
      : dots(fmt, L.W + ' × ' + L.H);
    // What the print itself says about the photo that Remove leaves out of the file, by the Layout tool's names for it, for
    // Export's note: the place alone when only the location is left out.
    const dated = place.trim() && place === where(null) ? 'date' : place.trim() && 'place'; // the day alone names no place
    const shows = !photo || look !== 'frame' || opts.remove === 'none' ? [] : opts.remove === 'location' ? [dated === 'place' && dated].filter(Boolean) : [dated, line.trim() && 'credit',
      (name.trim() || exposure.trim()) && 'camera'].filter(Boolean);
    const software = photo && photo.found.some(([, t]) => t === 'Software'); // every export's own is the app's mark
    // Under the title, only what comes out: its size in pixels and its ratio (each image's, sliced). Export's sheet says the rest.
    const outSize = !photo ? '' : sliced ? dots('Output ' + parts[0].w + ' × ' + parts[0].h + ' each', F.ratioName(parts[0].w, parts[0].h)) : dots('Output ' + L.W + ' × ' + L.H, F.ratioName(L.W, L.H));
    const face = photo ? sheetFor : 'settings', forExport = face === 'export'; // Export and Photo info need a photo
    const tool = (id, ...children) => h('section', { key: id, className: 'tool tool--' + id + (tab === id ? ' is-current' : ''), 'aria-label': TOOLS.find((t) => t.id === id).label }, ...children);
    // The tools' controls, a tile each: id, name, what it is at, and its menu (value, options, onChange) or its control (body).
    // Layout's change with its Style; Photo only has Export as alone.
    const stepped = (id, name, k, names, off) => {
      const options = steps(DEFAULTS[k], names).map((o, i) => ({ ...o, glyph: drawn(id, i) })), value = off ? options[0].id : String(opts[k]);
      return { id, name, at: options.find((o) => o.id === value).label, off, value, options, onChange: (v) => { easeNext(); set(k, +v); } };
    };
    const shaped = (id, ratio, inner) => ({ id, label: id === 'off' ? 'Off' : id, glyph: h(Glyph, { ratio: id === 'off' ? ratio : id.split(':').reduce((a, b) => a / b), inner }) });
    const layout = !photo ? [] : [
      // What the post is, its Style: called Export as, so it says what the choice does, and always in view.
      { id: 'style', name: 'Export as', value: look, side: [{ id: 'frame', label: 'Frame' }, { id: 'slice', label: 'Slice' }], onChange: (v) => travel(() => setLook(v)) },
    ].concat(look === 'frame' ? [
      // Shape: what is posted. The paper grows to it, drawn as paper round the photo; Off follows the crop. Slices
      // have their own, each image drawn alone; Photo only is the crop itself, so it has none.
      { id: 'shape', name: 'Shape', at: fit === 'off' ? 'Off' : fit, value: fit, options: FITS.filter(offered).map((id) => shaped(id, rect.w / rect.h, rect.w / rect.h)), onChange: (id) => { easeNext(); set('fit', id); } },
      stepped('border', 'Border', 'border', ['None', 'Thin', 'Medium', 'Thick']),
      // The paper's colour; nothing to colour while the photo has nothing around it.
      { id: 'colour', name: 'Colour', at: PAPERS.find(([id]) => id === opts.paper)[1], off: bare, value: opts.paper, onChange: (v) => set('paper', v),
        options: PAPERS.map(([id, label]) => ({ id, label, glyph: h('span', { className: 'menu__paper', style: { background: F.PAPERS[id].bg } }) })) },
      // Without a border the photo's corners stay square (layout() in frame.js), so Corners reads Square and takes no taps.
      stepped('corners', 'Corners', 'radius', ['Square', 'Small', 'Medium', 'Large'], !opts.border),
    ] : [
      // The photo alone, cut into columns side by side: a carousel's cut.
      { id: 'shape', name: 'Shape', at: shape || 'Off', value: shape || 'off', options: ['off'].concat(SHAPES.map((x) => x.join(':')).filter(offered)).map((id) => shaped(id, cropped.w / cols / cropped.h)),
        onChange: (id) => { easeNext(); setSlice((c) => Object.assign({}, c, { shape: id === 'off' ? '' : id, at: 0.5 })); } },
      { id: 'slices', name: 'Slices', at: String(cols), strip: h(Ruler, {
        label: 'Slices', unit: '', min: 1, max: 20, step: 1, px: 28, home: F.slicesFor(cropped.w / cropped.h), value: cols, onChange: (v) => setSlice((c) => Object.assign({}, c, { cols: v })),
      }) },
    ]);
    // Edit's filters, in the owner's order: id, name, value, its setter and its steps, the first of them none of it, and its
    // whole name for a screen reader where that is longer. A new one is a line here. Beside Motion blur, what it blurs, dimmed while
    // there is no blur.
    const looks = [
      ['blur', 'Motion blur', blur, setBlur, BLURS],
      ['area', 'Blur area', area, setArea, [['all', 'All'], ['back', 'Background'], ['subject', 'Subject']]],
      ['hdf', 'Diffusion', hdf, setHdf, HDFS, 'Highlight diffusion'],
      ['halation', 'Halation', halation, setHalation, HALATIONS],
      ['grain', 'Grain', grain, setGrain, GRAINS],
      ['bw', 'B&W', bw, setBw, BWS, 'Black and white'],
    ].map(([id, name, value, onChange, steps, full]) => ({ id, name, full, value, onChange, options: steps.map(([k, label], i) => ({ id: k, label, glyph: drawn(id, i) })), at: id === 'area' && finding ? 'Finding…' : steps.find(([k]) => k === value)[1], off: id === 'area' && blur === 'none' }));
    // Words to print (Settings' credit): typed, at most `max` characters, and empty prints nothing; Persian runs
    // right to left as it's typed. Clear sits in the field while it holds any; from the keyboard, focus goes back to it.
    // Credit's words, for a network (social) or none: empty is "@" for one, and a lone "@" is empty for none.
    const setCredit = (v, to = opts.social) => set('artist', to === 'none' ? (v.trim() === '@' ? '' : v) : v.trim() ? v : '@');
    // A letter typed past the line is refused, as a full field's; a paste too long is cut at its last whole word.
    const within = (v, was, max) => { const n = Array.from(v).length, m = Array.from(was).length; return n <= max || n < m ? v : n - m > 1 ? F.wordsTo(v, max) : was; };
    // start: what an emptied field goes back to, with nothing to clear then.
    const typed = (name, label, value, onChange, max, placeholder, start = '') => h('div', { className: 'line__field clearable' },
      h(G.Field, {
        label, name, placeholder, enterKeyHint: 'done', autoComplete: 'off', autoCorrect: 'off', spellCheck: false, autoCapitalize: start ? 'none' : undefined, dir: 'auto', value,
        onChange: (e) => onChange(within(e.target.value, value, max)),
      }),
      value !== start && h('button', {
        type: 'button', className: 'field-clear', 'aria-label': 'Clear ' + label.toLowerCase(),
        onClick: (e) => { onChange(''); if (!e.detail) document.getElementById('gr-field-' + name).focus(); },
      }, h(Ico, { name: 'close', size: 16 })));
    // The caption typed in on the print: a field over each of its four parts, in the print's own type, empty ones saying what
    // they add; under it, Reset (the photo's own words) and Remove for the part in hand. A tap anywhere else, Return or Esc
    // ends it.
    const parts4 = photo && {
      camera: { label: 'camera', value: name, max: lim.camera, own: photo.camera, set: (v) => { setNameEdit(v); show('camera', true); }, reset: () => { setNameEdit(null); show('camera', true); }, remove: () => { setNameEdit(null); if (photo.camera) show('camera', false); } },
      settings: { label: 'exposure', value: exposure, max: lim.settings, own: photo.settings, set: (v) => { setExposureEdit(v); show('settings', true); }, reset: () => { setExposureEdit(null); show('settings', true); }, remove: () => { setExposureEdit(null); if (photo.settings) show('settings', false); } },
      // The place not named yet: asked for again.
      place: { label: 'place', value: place, max: lim.place, own: unnamed ? ' ' : placeOwn, set: setPlaceEdit, reset: () => { setPlaceEdit(null); if (unnamed) locate(true); }, remove: () => setPlaceEdit('') },
      line: { label: 'credit', value: line, max: lim.line, own: lineOwn, set: setLineEdit, reset: () => setLineEdit(null), remove: () => setLineEdit('') },
    };
    const show = (k, on) => setOpts((o) => (o.show[k] === on ? o : Object.assign({}, o, { show: Object.assign({}, o.show, { [k]: on }) })));
    const typeLayer = () => {
      const across = PARTS[(PARTS.indexOf(editing) + 2) % 4], p = parts4[editing], paper = F.PAPERS[opts.paper], end = () => document.activeElement.blur();
      const act = (label, on, go) => h(G.Button, { size: 'sm', 'aria-label': label + ' ' + p.label, 'aria-disabled': !on || undefined, onClick: () => on && go() }, label);
      return h('div', {
        ref: layer, className: 'type', style: { '--paper-ink': paper.ink, '--paper-muted': paper.muted },
        // A press on anything but the field in hand leaves the keyboard up; another part takes focus here, as iOS's own way
        // moves the page; one off the caption ends it.
        onMouseDown: (e) => { if (e.target !== document.activeElement) e.preventDefault(); if (e.target.name && e.target.name !== editing) edit(e.target.name); },
        onClick: (e) => {
          if (e.target !== e.currentTarget) return;
          // On the caption's paper, off its fields: the row nearer, on the half tapped.
          const c = canvas.current.getBoundingClientRect(), y = (e.clientY - c.y) / c.width * L.W - L.oy;
          if (y < L.b + L.crop.h || y > L.ph || e.clientX < c.x || e.clientX > c.right) return end();
          const low = y > (L.lines[0].y + L.lines[2].y) / 2, half = c.width > innerWidth ? innerWidth / 2 : c.x + c.width / 2;
          edit(e.clientX < half ? (low ? 'settings' : 'camera') : low ? 'line' : 'place');
        },
        onBlur: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) { setEditing(null); scrollTo(0, 0); } }, // iOS can leave the page moved
      }, h('div', { className: 'type__print' },
        PARTS.map((id) => h('input', {
          key: id, name: id, className: 'type__part type__part--' + id, 'aria-label': parts4[id].label[0].toUpperCase() + parts4[id].label.slice(1), placeholder: 'Add ' + parts4[id].label, value: parts4[id].value,
          enterKeyHint: 'done', autoComplete: 'off', autoCorrect: 'off', spellCheck: false, dir: 'auto',
          onFocus: () => setEditing(id), onKeyDown: (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); end(); } },
          onChange: (e) => {
            const el = e.target, at = el.selectionStart, v = id === 'place' ? F.middot(el.value) : el.value;
            if (v !== el.value) { el.value = v; el.setSelectionRange(at, at); } // here, or React's own change sends the caret to the end
            parts4[id].set(within(v, parts4[id].value, parts4[id].max));
          },
        })),
        h('div', { className: 'type-tools' },
          p.value && Array.from(p.value).length >= p.max && h('p', { className: 'gr-fineprint' }, 'Its line on the frame holds ' + p.max + ' letters.'),
          act('Reset', p.own && p.own !== p.value, p.reset), act('Remove', p.value, p.remove),
          h(G.IconButton, { icon: LEFT.includes(editing) ? 'chevron-right' : 'chevron-left', label: 'Edit the ' + parts4[across].label, className: 'type-tools__side' + (LEFT.includes(editing) ? '' : ' is-left'), onClick: () => edit(across) }))));
    };
    const side = (i, label, placeholder) => h('input', {
      className: 'gr-field__input', name: i ? 'ratio-h' : 'ratio-w', 'aria-label': label, inputMode: 'decimal', enterKeyHint: i ? 'done' : 'next', autoComplete: 'off', placeholder, value: opts.custom[i],
      'aria-invalid': bad[i] || undefined, 'aria-describedby': bad[i] ? 'ratio-error' : undefined, onChange: (e) => set('custom', i ? [opts.custom[0], e.target.value] : [e.target.value, opts.custom[1]]),
      onKeyDown: i ? undefined : (e) => { if (e.key === 'Enter' || e.key === ':') { e.preventDefault(); e.currentTarget.parentNode.lastChild.focus(); } },
    });
    // The box's way round: a preset to its other orientation (4:5 to 5:4), a custom ratio's sides swapped (5:6 to 6:5);
    // the box re-centres and eases into its new shape. Original and 1:1 have no other way round.
    const turnable = isPreset || (crop.ratio === 'custom' && !customBad);
    const way = crop.ratio === 'custom' && !customBad ? (ch > cw ? 'tall' : 'wide') : crop.ratio === 'orig' && pic ? (pic.H > pic.W ? 'tall' : 'wide') : crop.portrait ? 'tall' : 'wide';
    const turn = (v) => {
      if (v === way || !turnable) return;
      if (crop.ratio === 'custom') { setCropTo(centre()); set('custom', [opts.custom[1], opts.custom[0]]); } else setCropTo(Object.assign({ portrait: v === 'tall' }, centre()));
    };
    const ruler = (label) => h(Ruler, {
      key: mode, label, off: !warps, value: pose[mode], saved: untouched.current ? untouched.current.pose[mode] : 0, max: LIMIT[mode], onHold: setLevelling, onChange: (v) => setPose((p) => Object.assign({}, p, { [mode]: v })),
    });
    // Crop's: the box's ratio, what turns the photo (at once), and its angles, each on the ruler. The preset that is the
    // photo's own ratio is Original again, so it shows only while chosen. The box's way round is under the ratios, and beside
    // Custom's two sides.
    const deg = (v) => (v < 0 ? '−' : '') + Math.abs(v) + '°';
    const ratios = pic ? [{ id: 'orig', label: 'Original', glyph: h(Glyph, { ratio: pic.W / pic.H }) }].concat(presets.filter((r) => r.id === crop.ratio || !alike(r.value, pic.W / pic.H)).map((r) => ({ id: r.id, label: r.label, glyph: h(Glyph, { ratio: r.value }) })), [{ id: 'custom', label: 'Custom', glyph: h(Ico, { name: 'pencil', size: 28 }) }]) : [];
    const ways = h(Seg, { label: 'Orientation', off: !turnable, value: way, onChange: turn, options: [{ id: 'tall', label: h(Way, { tall: true }) }, { id: 'wide', label: h(Way, {}) }] });
    const cropping = !pic ? [] : [
      { id: 'ratio', name: 'Ratio', at: crop.ratio === 'custom' && !customBad ? opts.custom.join(':') : ratios.find((r) => r.id === crop.ratio).label, value: crop.ratio, options: ratios, foot: ways, onChange: (id) => setCropTo(Object.assign({ ratio: id }, centre())) },
      { id: 'left', name: 'Rotate', full: 'Rotate left', at: ['0°', '90°', '180°', '−90°'][pose.q], act: () => reposeBy('left') },
      { id: 'flipH', name: 'Flip', full: 'Flip horizontally', at: pose.flip ? 'On' : 'Off', act: () => reposeBy('flipH') },
      { id: 'a', name: 'Straighten', at: deg(pose.a), body: ruler('Straighten') },
      { id: 'v', name: 'Vertical', full: 'Vertical perspective', at: deg(pose.v), body: ruler('Vertical perspective') },
      { id: 'hz', name: 'Horizontal', full: 'Horizontal perspective', at: deg(pose.hz), body: ruler('Horizontal perspective') },
    ];
    // Custom's two sides, one field round a fixed colon. Coming to a side selects it, so typing replaces it; Enter or a colon
    // typed in the width goes on to the height (iOS's number keys have neither: its arrows, or a tap, do). Beside it, the lock:
    // on, a dragged corner keeps the ratio.
    const customCard = { id: 'custom', name: 'Custom', body: h(React.Fragment, null, ways,
      h('div', { className: 'ratio gr-field' + (customBad ? ' gr-field--error' : ''), onFocus: (e) => { setTyping(true); e.target.select(); }, onBlur: (e) => setTyping(e.currentTarget.contains(e.relatedTarget)) },
        side(0, 'Ratio width', 'W'), h('span', { className: 'ratio__colon', 'aria-hidden': true }, ':'), side(1, 'Ratio height', 'H')),
      h('button', { type: 'button', className: 'gr-icon-btn ratio-lock', 'aria-label': 'Lock ratio', title: 'Lock ratio', 'aria-pressed': opts.locked, onClick: () => set('locked', !opts.locked) }, h(Ico, { name: opts.locked ? 'lock' : 'lock-open' })),
      customBad && !typing && h('p', { id: 'ratio-error', className: 'gr-fineprint error', role: 'alert' }, 'Use two numbers above 0, like 4 and 3.')) };
    // A quarter turn to the left, or a flip across (how: F.repose's; three turns make a right one, a flip and two turns
    // an upside-down one), the box turning with the photo so it holds what it held, and Straighten and Perspective with
    // it. Whole pixels move, none is resampled.
    const reposeBy = (how) => {
      spin.current = { how, w: canvas.current.offsetWidth };
      setPose((p) => F.repose(p, how));
      const turned = (c) => Object.assign({}, c, how === 'left' ? { portrait: !c.portrait, cx: c.cy, cy: pic.W - c.cx } : { cx: pic.W - c.cx });
      setCrop(turned);
      if (how === 'left' && crop.ratio === 'custom') set('custom', [opts.custom[1], opts.custom[0]]);
    };
    // Auto's pill gives its answer (found above), shown only while it has one that isn't the pose.
    const aim = auto && auto.key === autoKey && auto.got, aimed = !aim || (aim.a === pose.a && aim.v === pose.v && aim.hz === pose.hz), unlevel = useRef(null);
    const autoAngles = (ev) => {
      if (aimed) return;
      const had = document.activeElement === ev.currentTarget;
      easeNext();
      ReactDOM.flushSync(() => setPose((p) => Object.assign({}, p, aim)));
      // The pill leaves: focus goes to the ruler, which reads its new angle out, or in Ratio to Reset angle, the way back,
      // rather than to the page.
      if (had) (document.querySelector('.ruler') || unlevel.current).focus();
    };
    const level = !pose.a && !pose.v && !pose.hz;
    // The way back to the whole shape: in the crop view's Ratio once the box moved, on the print once a pinch or a drag
    // there did.
    const resetCrop = h('button', { type: 'button', className: 'hint-pill crop-pill' + (moved && !angling ? '' : ' is-off'), onClick: () => setCropTo(centre()) },
      h(Ico, { name: 'crop', size: 18 }), 'Reset crop');
    // Scrubbing across the tab bar switches as the finger goes.
    const scrub = (e) => {
      if (e.type === 'pointermove' && !e.buttons) return;
      // The tab under the finger, by the buttons' boxes.
      const b = [...e.currentTarget.querySelectorAll('[data-tab]')].find((t) => {
        const r = t.getBoundingClientRect();
        return e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom;
      });
      if (b) toTab(b.dataset.tab);
    };

    const exporting = preview === 'export';
    // In the preview a tap anywhere closes it, the margins and the hint included; an export has its Cancel.
    return h('main', { className: 'app' + (photo ? '' : ' is-empty') + (preview ? ' is-preview' : '') + (editing ? ' is-typing' : '') + (exporting ? ' is-export' : ''), onClick: preview && !exporting ? () => showPreview(false) : undefined },
      h('input', { ref: input, type: 'file', accept: 'image/jpeg,image/png,image/x-adobe-dng,.dng', hidden: true, onChange: choose }),
      // The top band. With a photo, a bar as GR III's NavBar: Back, the photo's name over the output's size, and Photo
      // info (what the original carries, in the sheet). On the start screen, the app's name and Settings.
      photo ? h('header', { className: 'top top--photo' },
        h(G.IconButton, { icon: 'chevron-left', label: 'Back', title: 'Back', variant: 'plain', disabled: busy, onClick: back }),
        h('div', { key: photo.id, className: 'top__name' }, h('h1', null, photo.name), h('p', null, outSize)), // a new name fades in
        h('button', { type: 'button', className: 'gr-icon-btn gr-icon-btn--plain', 'aria-label': 'Photo info', title: 'Photo info', 'aria-haspopup': 'dialog', onClick: () => openSheet('info') }, h(Ico, { name: 'info' })))
      : h('header', { className: 'top' },
        h('h1', null, 'Frame'),
        h('div', { className: 'top__actions' },
          h(G.IconButton, { icon: 'settings', label: 'Settings', 'aria-haspopup': 'dialog', onClick: () => openSheet('settings') }))),
      !photo && h('p', { className: 'meta' }, ' '),

      // In the preview the photo takes no drags.
      // A tap just under the print, meant for the caption, reaches it too.
      h('div', { className: 'stage', ref: stage, onClick: (e) => { const part = photo && !preview && e.target === e.currentTarget && partAt(e); if (part) edit(part); } },
        // The hint rides on the photo itself, so it points at what moves.
        photo && h('div', { className: 'shot' },
          h('canvas', {
            key: photo.id, ref: canvas, className: cropView && !near ? 'is-crop' : sliced && !cropView ? 'is-cut' : '',
            // The crop view takes keys, so a screen reader passes them on to it; the framed view opens the preview, where
            // it is a picture.
            role: cropView ? 'application' : preview ? 'img' : 'button', tabIndex: preview ? undefined : 0,
            onKeyDown: cropView ? onKey : preview ? undefined : onFramedKey, onClick: cropView || preview ? undefined : onTap,
            onPointerDown: onPointer, onPointerMove: onPointer, onPointerUp: onPointer, onPointerCancel: onPointer, onLostPointerCapture: onPointer, onWheel, onContextMenu: (e) => e.preventDefault(),
            'aria-label': near ? 'The crop, up close. Drag to move the photo, pinch to zoom. Arrow keys move the crop; plus and minus zoom.' : cropView ? 'Crop box. Drag a corner to resize it, drag inside to move it. Arrow keys move it; plus and minus resize it.'
              : (look === 'frame' ? 'Framed photo.' : 'Photo.') + (preview ? '' : ' Tap to see it alone; drag to move the photo, pinch to zoom.'),
          }),
          // What is still to export, in shade: one over the print, or one over each slice.
          exporting && h('div', { className: 'shades', 'aria-hidden': true }, Array.from({ length: sliced ? parts.length : 1 }, (_, i) => h('div', { key: i, className: 'shade' }, h('i')))),
          // Both pills stay while they may come back, so they can leave as they came (is-off, in app.css).
          cropView && h('div', { className: 'hint-pill' + (opts.hinted || near ? ' is-off' : ''), 'aria-hidden': true }, h(Ico, { name: 'move', size: 18 }),
            // Two halves, so a narrow photo breaks the line after the comma.
            h('span', null, h('span', null, 'Drag a corner to resize,'), ' ', h('span', null, 'or inside to move'))),
          // In Edit, once a filter is on: how to compare, until it has been done once; then what shows while it is held.
          tab === 'edit' && !preview && h('div', { className: 'hint-pill compare-pill' + (before || (filtered && !opts.compared && !finding) ? '' : ' is-off'), 'aria-hidden': true }, before || opts.compared ? 'Before' : 'Hold to compare'),
          // While Blur area's subject is looked for, that it is, on the photo, as the tile's word alone is missed; the other pills there wait.
          !cropView && !preview && h('div', { className: 'hint-pill' + (finding && !before && !editing ? '' : ' is-off'), 'aria-hidden': true }, h(G.Spinner, { size: 16 }), 'Finding the subject…'),
          // Over the caption, that a tap changes it: a field's quiet fill and a pencil, on the screen alone. A finger reaches the
          // canvas through it (onTap); it is a button for the keyboard and a screen reader.
          tab === 'frame' && look === 'frame' && !preview && !editing && L.lines.length > 0 && h('button', {
            type: 'button', className: 'caption-cue', 'aria-label': 'Edit the caption', onClick: () => edit(PARTS.find((id) => parts4[id].value.trim())),
            style: { '--pencil': F.PAPERS[opts.paper].bg, '--pencil-on': F.PAPERS[opts.paper].ink },
          }, h(Ico, { name: 'pencil', size: 12 })),
          tab === 'frame' && look === 'frame' && !preview && h('div', { className: 'hint-pill' + (!opts.tapped && !editing && !finding ? '' : ' is-off'), 'aria-hidden': true }, (matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click') + ' to see it full screen'),
          // On the print, side by side: the last photo's filters, for a set, offered in Edit until this one has any of its
          // own; and Reset crop, once a pinch or a drag here changed the crop.
          !preview && !cropView && !editing && h('div', { className: 'crop-pills' },
            tab === 'frame' && look === 'frame' && !L.lines.length && h('button', { type: 'button', className: 'hint-pill crop-pill', onClick: () => edit('place') }, h(Ico, { name: 'pencil', size: 18 }), 'Add caption'),
            tab === 'edit' && prior && h('button', { type: 'button', className: 'hint-pill crop-pill' + (filtered ? ' is-off' : ''), onClick: () => wear(prior) },
              h(Ico, { name: 'history', size: 18 }), 'Same as last photo'),
            crop.framed && resetCrop),
          // In the crop view, in every mode, side by side: Auto, while it has an answer that isn't the pose; the way back to
          // level (turns and flips stay: a tap or three undoes each); and in Ratio, Reset crop. All stay, so a change of mode
          // or a tap fades one out and another in (the owner's choice, December 2026: Auto in Ratio, and it stays in Ratio).
          !preview && cropView && h('div', { className: 'crop-pills' },
            h('button', { type: 'button', className: 'hint-pill crop-pill' + (warps && !aimed ? '' : ' is-off'), onClick: autoAngles },
              h(Ico, { name: 'wand', size: 18 }), 'Auto angles'),
            h('button', { type: 'button', ref: unlevel, className: 'hint-pill crop-pill' + (!level ? '' : ' is-off'), onClick: () => { easeNext(); setPose((p) => Object.assign({}, p, { a: 0, v: 0, hz: 0 })); } },
              h(Ico, { name: 'angle', size: 18 }), 'Reset angle'),
            resetCrop)),
        !photo && h('div', { className: 'empty' },
          // The icon's two corner marks around the way in: an empty frame waiting for a photo.
          h(Mark), h(Mark),
          h('p', { className: 'empty__title' }, 'No photo yet'),
          // A phone has nothing to drag: it says where a photo comes from instead.
          h('p', { className: 'empty__sub' }, matchMedia(PHONE).matches ? 'A JPEG, PNG or DNG, from Photos or Files.' : 'Drag a JPEG, PNG or DNG here.'),
          h(G.Button, { variant: 'primary', onClick: pick }, 'Choose a photo'),
          left && h(G.Button, { className: 'empty__continue', autoFocus: true, onClick: () => open(left.file, left.was) }, h('span', null, 'Continue with ' + left.file.name.replace(/\.[^.]+$/, '')))),
        loading && h('div', { className: 'loading', role: 'status' }, h(G.Spinner, { size: 28, label: 'Opening' }), h('span', null, 'Opening ' + loading + '…')),
        h('div', { className: 'drop' + (dragging ? '' : ' is-off') }, h(Ico, { name: 'open', size: 28 }), 'Drop to open')),
      // Under the print, a quiet line says how out; it is a button, so a keyboard and VoiceOver have a way out too.
      exporting && h('div', { className: 'export-line' },
        h('span', { role: 'progressbar', 'aria-label': 'Exporting', 'aria-valuemin': 0, 'aria-valuemax': 100 },
          sliced ? 'Exporting ' + parts.length + ' images' : 'Exporting', h('span', { className: 'export-line__pct' }, '0%')),
        h('button', { type: 'button', autoFocus: true, onClick: cancelExport }, 'Cancel')),
      preview && !exporting && h('button', { type: 'button', className: 'preview-hint', autoFocus: true }, (matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click') + ' anywhere to close'),

      editing && typeLayer(),
      photo && h('div', { className: 'panel' },
        // Every tool the same way (the owner's idea to try, December 2026): its controls as tiles, all in view with what each is
        // at; a ruler or Custom's sides open over them. One height, so the print holds still.
        [['crop', cropping], ['frame', layout], ['edit', looks]].map(([id, items]) => {
          const it = tab === id && (knob === 'custom' ? customCard : items.find((c) => c.id === knob && c.body));
          return tool(id, it ? h('div', { key: it.id, className: 'card float', role: 'group', 'aria-label': it.full || it.name },
            h('div', { className: 'open' }, h('button', { type: 'button', className: 'gr-icon-btn open__cancel', 'aria-label': 'Cancel', title: 'Cancel', onClick: (e) => closeKnob(e, untouched.current) }, h(Ico, { name: 'close' })), h('span', { className: 'open__name' }, it.full || it.name),
              h('button', { type: 'button', className: 'open__done', 'aria-label': 'Done', title: 'Done', onClick: (e) => closeKnob(e) }, h(Ico, { name: 'done', size: 22 }))),
            h('div', { className: 'open__body' }, it.body))
            : h(Knobs, { label: TOOLS.find((t) => t.id === id).label, items, open: knob, onPick: pickKnob }));
        }),
        // Its menu, outside the tool, whose edges would cut it.
        [cropping, layout, looks][TOOLS.findIndex((t) => t.id === tab)].filter((c) => c.id === knob && c.options).map((it) => h(Menu, {
          key: it.id, at: it.id, label: it.full || it.name, value: it.value, options: it.options, foot: it.foot, onChange: chooseIn(it), onClose: (e) => closeKnob(e),
        }))),

      // The tab bar: the tools in a floating pill, the current one an inverse pill with its name; then
      // Export, the one way out: it opens the Export sheet; once iOS wants a fresh tap, it shares the files waiting at once.
      // Only with a photo: until then the empty state's button is the one way in.
      photo && h('div', { className: 'dock' },
        h('nav', { className: 'tabbar float', 'aria-label': 'Tools', onPointerDown: scrub, onPointerMove: scrub },
          TOOLS.map((t) => h('button', {
            key: t.id, type: 'button', 'data-tab': t.id, 'data-on': tab === t.id ? '' : undefined,
            'aria-label': t.label, 'aria-current': tab === t.id ? 'page' : undefined, onClick: () => toTab(t.id),
          }, h(Ico, { name: t.icon }), h('span', { className: 'tab-name', 'aria-hidden': true }, h('span', null, t.label))))),
        h('button', {
          type: 'button', className: 'export-btn' + (busy ? ' is-busy' : ''), 'aria-haspopup': ready ? undefined : 'dialog',
          disabled: noExport, onClick: ready ? exportFrame : () => openSheet('export'),
        },
          h(G.Icon, { name: 'share', size: 22 }),
          h('span', { key: ready ? 'share' : 'export' }, ready ? 'Share' : 'Export'),
          ready && h('i', { className: 'lamp', 'aria-hidden': true }))),

      // Read out from the live regions below, which are always there; a region mounted with its words is often missed.
      notice && h('div', { key: notice.id, className: 'notice float' + (notice.danger ? ' is-danger' : '') + (notice.gone ? ' is-gone' : ''),
        onClick: () => setNotice((n) => Object.assign({}, n, { gone: true })), ...swipeAway(notice.id),
        // A notice stays 3.2s: its way out (app.css) is the clock, so it waits while the
        // pointer or focus is on it. A failure stays until it is tapped away.
        onAnimationEnd: (e) => { if (e.target === e.currentTarget && /^notice-(out|gone)$/.test(e.animationName)) setNotice((n) => (n && n.id === notice.id ? null : n)); } },
        h(Ico, { name: notice.icon, size: 20 }),
        h('div', { className: 'notice__text' },
          h('span', { className: 'notice__title' }, notice.title),
          notice.note && h('span', { className: 'notice__note' }, notice.note)),
        notice.danger && h('button', { type: 'button', className: 'gr-icon-btn notice__close', 'aria-label': 'Dismiss' }, h(Ico, { name: 'close', size: 18 }))),
      h('p', { className: 'sr-only', 'aria-live': 'polite' }, busy ? 'Exporting' : finding ? 'Finding the subject' : notice && !notice.danger ? notice.title + ' ' + (notice.note || '') : ''),
      // A failure interrupts. Blank while exporting, so the same failure again is read again.
      h('p', { className: 'sr-only', role: 'alert' }, !busy && notice && notice.danger ? notice.title + ' ' + (notice.note || '') : ''),

      // One sheet, three faces: Export (everything about the file that leaves, and the buttons that send it), Photo info
      // (what the original carries) or Settings (the app's own). The body stays one element, so the drag above always
      // finds it.
      h('dialog', {
        ref: sheet, className: 'sheet', 'aria-labelledby': 'sheet-title',
        onCancel: (e) => { e.preventDefault(); closeSheet(); },
        onClose: () => setSheetOpen(false), // Android's back, pressed twice, closes it without asking
        // A tap on the backdrop closes it; a key's click (at 0, 0) on a control inside never does.
        onClick: (e) => { const r = sheet.current.getBoundingClientRect(); if (e.target === sheet.current && (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right)) closeSheet(); },
      },
        h('div', { className: 'grab', 'data-grab': '', 'aria-hidden': true }),
        h('div', { className: 's-head', 'data-grab': '' },
          h('h2', { id: 'sheet-title' }, SHEETS[face]),
          h('button', { type: 'button', className: 'gr-icon-btn', 'aria-label': 'Close', onClick: closeSheet }, h(Ico, { name: 'close' }))),
        // What Export will make, following the choices below: its format and size.
        forExport && h('p', { className: 's-meta', 'data-grab': '' }, readout),
        // Photo info holds no control: focusable, so Safari's keyboard can scroll it too.
        h('div', { className: 's-body', tabIndex: face === 'info' ? 0 : undefined }, h(React.Fragment, { key: face }, ...(forExport ? [
          h('div', { key: 'proof', className: 'proof' }, h('canvas', { key: photo.id, ref: proof, className: sliced ? 'is-cut' : undefined, role: 'img', 'aria-label': look === 'frame' ? 'The framed photo to export' : sliced ? 'The ' + parts.length + ' images to export' : 'The photo to export' })),
          h(G.ListGroup, null,
            // Private by default: what the file will carry comes first, in sight at the sheet's first height.
            h('div', { className: 'gr-row gr-row--tall' },
              h('span', { className: 'gr-row__tile' }, h(G.Icon, { name: 'shield', size: 20 })),
              h('span', { className: 'gr-row__text' }, h('span', { className: 'gr-row__title' }, 'Remove metadata'),
                h('span', { className: 'gr-row__sub' }, opts.remove === 'all' ? 'The file stores no location, camera or date'
                  : !keeps ? 'This photo’s can’t be carried over, so the file stores none'
                  : opts.remove === 'location' ? 'The file keeps the camera, date and copyright'
                  : 'The file keeps the location, camera and date')),
              h(Seg, { label: 'Remove metadata', value: opts.remove, onChange: (v) => set('remove', v), options: [{ id: 'all', label: 'All' }, { id: 'location', label: 'Location' }, { id: 'none', label: 'None' }] })),
            h('div', { className: 'gr-row' },
              h('span', { className: 'gr-row__tile' }, h(G.Icon, { name: 'photo', size: 20 })),
              h('span', { className: 'gr-row__title' }, 'Format'),
              h(Seg, { label: 'Format', value: opts.format, onChange: (v) => set('format', v), options: [{ id: 'jpeg', label: 'JPEG' }, { id: 'png', label: 'PNG' }] })),
            h('div', { className: 'gr-row' },
              h('span', { className: 'gr-row__tile' }, h(Ico, { name: 'gauge', size: 20 })),
              h('span', { className: 'gr-row__title' }, 'Quality'),
              h(Seg, { label: 'JPEG quality', off: opts.format === 'png', value: opts.quality, onChange: (v) => set('quality', v), options: [{ id: 'high', label: 'High' }, { id: 'medium', label: 'Medium' }] }))),
          // Then what Remove can't take out: the words printed on the frame, which anyone who sees the image reads.
          shows.length > 0 && h('p', { className: 'gr-fineprint s-note' }, 'The frame itself shows the ' + (shows.length > 1 ? shows.slice(0, -1).join(', ') + ' and ' + shows[shows.length - 1] : shows[0]) + '.'),
          h('p', { className: 'gr-fineprint s-note' }, opts.format !== 'png' ? 'High keeps the most detail. Medium is about half the size.'
            : lossless ? 'Exports the original JPEG’s image, unchanged.'
            : 'PNG keeps every pixel as drawn, at several times the size of a JPEG.'),
        ] : face === 'info' ? [
          // What the original carries, which Export's Remove keeps or leaves out, then the file itself.
          h(G.SectionLabel, null, 'Metadata'),
          ...(photo.found.length ? [
            h(G.ListGroup, { className: 'found' }, photo.found.map(([icon, title, sub]) => h(Row, { key: title, icon, title, sub }))),
            h('p', { className: 'gr-fineprint s-note' }, opts.remove === 'all' ? 'Remove metadata is set to All, so the export stores none of this.'
              : !keeps ? 'This photo’s metadata can’t be carried over, so the export stores none of it.'
              : opts.remove === 'location' ? 'Remove metadata is set to Location, so the export leaves out everything from GPS' + (software ? ', and Software.' : '.')
              : 'Remove metadata is set to None, so the export keeps all of this' + (software ? ' except Software.' : '.')),
          ] : [
            h('p', { className: 'gr-fineprint s-note' }, 'No location, camera or date in this photo.'),
          ]),
          h(G.SectionLabel, null, 'File'),
          h(G.ListGroup, { className: 'found' }, photo.file.map(([icon, title, sub]) => h(Row, { key: title, icon, title, sub }))),
          photo.converted && h('p', { className: 'gr-fineprint s-note' }, 'Frame converts this profile to sRGB, so colours look the same everywhere.'),
        ] : [
          h(G.ListGroup, null,
            // Theme: the segmented control fills the row.
            h('div', { className: 'gr-row' },
              h('span', { className: 'gr-row__tile' }, h(Ico, { name: 'contrast', size: 20 })),
              h('span', { className: 'gr-row__title' }, 'Theme'),
              h(Seg, { label: 'Theme', value: opts.appTheme, onChange: setTheme, options: [{ id: 'auto', label: 'Auto' }, { id: 'dark', label: 'Dark' }, { id: 'light', label: 'Light' }] }))),
          // How every photo's place and day are printed (F.fmtWhere).
          h(G.SectionLabel, null, 'Caption'),
          h(G.ListGroup, null, [['map-pin', 'Place', 'place', [['city', 'City'], ['street', 'Street, city']]], ['calendar', 'Date', 'date', [['month', 'Month, year'], ['full', 'Full date']]]].map(([icon, name, key, options]) =>
            h('div', { key, className: 'gr-row fitted' },
              h('span', { className: 'gr-row__tile' }, h(Ico, { name: icon, size: 20 })),
              h('span', { className: 'gr-row__title' }, name),
              h(Seg, { label: name, value: opts[key], onChange: (v) => set(key, v), options: options.map(([id, label]) => ({ id, label })) })))),
          // Your credit, set once: printed under every photo, in place of the name a photo carries (the owner's choice, December 2026). With a network, whose
          // logo stands in place of the handle's @, the field starts with that @; a name already there is left as it is.
          h(G.SectionLabel, null, 'Credit'),
          h(G.ListGroup, null,
            h('div', { className: 'gr-row fitted' },
              h('span', { className: 'gr-row__tile' }, h(Ico, { name: 'at', size: 20 })),
              h('span', { className: 'gr-row__title' }, 'Social'),
              h(Seg, { label: 'Social logo', value: opts.social, onChange: (v) => { set('social', v); setCredit(opts.artist, v); }, options: SOCIALS })),
            h('div', { className: 'gr-row' },
              h('span', { className: 'gr-row__tile' }, h(Ico, { name: 'user', size: 20 })),
              h('span', { className: 'gr-row__title' }, 'Name'),
              typed('your-artist', 'Name', opts.artist, setCredit, ARTIST_MAX, 'Your name or @handle', social ? '@' : ''))),
          h('p', { className: 'gr-fineprint s-note' }, 'Printed under your photos. Left empty, the name stored in the photo is used.' + (!social ? '' : !credit.startsWith('@') ? ' For the logo, start it with an @.' : ' The logo takes the place of the @.')),
          h(G.SectionLabel, null, 'About'),
          h(G.ListGroup, null,
            version && h(Row, { icon: 'tag', title: 'Version', value: version }),
            h(Row, { icon: 'user', title: 'Framed by Majid Rouhi', sub: 'github.com/mrouhi13', href: 'https://github.com/mrouhi13' }),
            h(Row, { icon: 'code', title: 'Source code', sub: 'github.com/mrouhi13/frame', href: REPO }),
            h(Row, { icon: 'license', title: 'Licence', sub: 'MIT', href: REPO + '/blob/main/LICENSE' }),
            // An email with this copy's version as its subject, and nothing of the photo's.
            h(Row, { icon: 'bug', title: 'Report a problem', sub: MAIL, href: 'mailto:' + MAIL + '?subject=' + encodeURIComponent('Problem in Frame' + (version && ' ' + version)) })),
          // The terms and the colophon; then Privacy, last (the owner's ask, December 2026).
          h('p', { className: 'gr-fineprint s-note' }, 'Free and open source, as is, with no warranty. Keep your originals.'),
          h('p', { className: 'gr-fineprint s-foot' }, 'Place names ', h('a', { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener' }, '© OpenStreetMap contributors'),
            '. Camera names and logos are trademarks of their owners.'),
          h(G.SectionLabel, null, 'Privacy'),
          h(G.ListGroup, null,
            h('div', { className: 'gr-row' },
              h('span', { className: 'gr-row__tile' }, h(Ico, { name: 'info', size: 20 })),
              h('span', { className: 'gr-row__title' }, 'Usage'),
              h(Seg, { label: 'Usage counts', value: opts.counts ? 'on' : 'off', onChange: setCounts, options: [{ id: 'off', label: 'Off' }, { id: 'on', label: 'On' }] }))),
          h('p', { className: 'gr-fineprint s-note' }, 'Your photos stay on this device. A photo’s location is sent to OpenStreetMap to name its place.'),
          h('p', { className: 'gr-fineprint s-note' }, 'Usage counts are anonymous totals: opens, people per day, week and month, the kind of device, Home Screen or browser, and the Style and filters of an export. Never your photos or places.'),
          h('p', { className: 'gr-fineprint s-note' }, 'Cloudflare, which hosts Frame, also counts visits: country, browser, device, the site that linked here and loading times, with no cookies. Off doesn’t stop that.'),
        ]))),
        // Export's actions, pinned under the list so they stay in reach however far the list scrolls. iOS shares (to
        // Photos and anywhere else); elsewhere Save downloads, beside Share where the browser can share.
        forExport && h('div', { className: 's-action' },
          navigator.canShare && h(G.Button, { variant: IOS ? 'primary' : 'secondary', size: 'lg', block: true, icon: 'share', disabled: noExport, onClick: () => { closeSheet(); exportFrame(); } }, 'Share'),
          (!IOS || !navigator.canShare) && h(G.Button, { variant: 'primary', size: 'lg', block: true, disabled: noExport, onClick: () => { closeSheet(); exportFrame(true); } }, h(Ico, { name: 'download', size: 18 }), 'Save'))));
  }

  // A drawing that fails (iOS can refuse a canvas when memory runs short) would leave a blank screen, and a Home Screen
  // app has no reload: this offers the empty screen again instead, a fresh App (`n`) without the photo.
  class Guard extends React.Component {
    constructor(props) { super(props); this.state = { n: 0, failed: false }; }
    static getDerivedStateFromError() { return { failed: true }; }
    componentDidCatch(err) { console.error(err); }
    render() {
      if (!this.state.failed) return h(App, { key: this.state.n });
      return h('main', { className: 'app is-empty' }, h('div', { className: 'stage' }, h('div', { className: 'empty', role: 'alert' },
        h(Mark), h(Mark),
        h('p', { className: 'empty__title' }, 'Couldn’t show this photo.'),
        h('p', { className: 'empty__sub' }, 'Start over, then open it again or another.'),
        // Start over forgets the kept photo too, or the next launch would open it into the same failure.
        h(G.Button, { variant: 'primary', onClick: () => { kept.forget(); this.setState((s) => ({ n: s.n + 1, failed: false })); } }, 'Start over'))));
    }
  }
  ReactDOM.createRoot(document.getElementById('root')).render(h(Guard));
  countOpen(true);
  // An app left open comes back on another day without loading again.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) countOpen(false); });

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
})();
