/* @ds-bundle: {"format":4,"namespace":"GR3","components":[{"name":"Icon"},{"name":"Spinner"},{"name":"CameraArt"},{"name":"Button"},{"name":"IconButton"},{"name":"PowerButton"},{"name":"NavBar"},{"name":"ScreenHeader"},{"name":"TabBar"},{"name":"StatusPill"},{"name":"MediaBadge"},{"name":"FilterChips"},{"name":"SegmentedControl"},{"name":"Toggle"},{"name":"Slider"},{"name":"PresetPicker"},{"name":"ThemePicker"},{"name":"ThumbnailStrip"},{"name":"SectionLabel"},{"name":"ListGroup"},{"name":"ListRow"},{"name":"ActionTile"},{"name":"StatTile"},{"name":"Sheet"},{"name":"CameraCard"},{"name":"PhotoGrid"},{"name":"CompareView"}]} */
(function () {
  var React = window.React;
  var h = React.createElement;

  function cx() {
    var out = [];
    for (var i = 0; i < arguments.length; i++) if (arguments[i]) out.push(arguments[i]);
    return out.join(' ');
  }
  function omit(p, keys) {
    var o = {};
    for (var k in p) if (keys.indexOf(k) < 0) o[k] = p[k];
    return o;
  }
  function pick(fn, id) { return function () { if (fn) fn(id); }; }

  // Outline glyphs on a 24 grid, round caps and joins, drawn in the Tabler Icons style. Paths separated by "|".
  var CIRCLE = 'M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0';
  var PATHS = {
    'chevron-left': 'M15 6l-6 6l6 6',
    'chevron-right': 'M9 6l6 6l-6 6',
    'chevron-down': 'M6 9l6 6l6 -6',
    'arrow-left': 'M5 12h14|M5 12l6 6|M5 12l6 -6',
    'selector': 'M10 8l-4 4l4 4|M14 8l4 4l-4 4',
    'settings': 'M10.325 4.317c.426 -1.756 2.924 -1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543 -.94 3.31 .826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756 .426 1.756 2.924 0 3.35a1.724 1.724 0 0 0 -1.066 2.573c.94 1.543 -.826 3.31 -2.37 2.37a1.724 1.724 0 0 0 -2.572 1.065c-.426 1.756 -2.924 1.756 -3.35 0a1.724 1.724 0 0 0 -2.573 -1.066c-1.543 .94 -3.31 -.826 -2.37 -2.37a1.724 1.724 0 0 0 -1.065 -2.572c-1.756 -.426 -1.756 -2.924 0 -3.35a1.724 1.724 0 0 0 1.066 -2.573c-.94 -1.543 .826 -3.31 2.37 -2.37c1 .608 2.296 .07 2.572 -1.065z|M9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0',
    'dots': 'M4 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0|M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0|M18 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0',
    'plus': 'M12 5v14|M5 12h14',
    'camera': 'M5 7h1a2 2 0 0 0 2 -2a1 1 0 0 1 1 -1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2|M9 13a3 3 0 1 0 6 0a3 3 0 0 0 -6 0',
    'library': 'M7 5.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667z|M4.012 7.26a2.005 2.005 0 0 0 -1.012 1.737v10c0 1.1 .9 2 2 2h10c.75 0 1.158 -.385 1.5 -1|M17 7h.01|M7 13l3.644 -3.644a1.21 1.21 0 0 1 1.712 0l3.644 3.644|M15 12l1.644 -1.644a1.21 1.21 0 0 1 1.712 0l2.644 2.644',
    'aperture': CIRCLE + '|M3.6 15h10.55|M6.551 4.938l3.26 10.034|M17.032 4.636l-8.535 6.201|M20.559 14.51l-8.535 -6.201|M12.257 20.916l3.261 -10.034',
    'palette': 'M12 21a9 9 0 0 1 0 -18c4.97 0 9 3.582 9 8c0 1.06 -.474 2.078 -1.318 2.828c-.844 .75 -1.989 1.172 -3.182 1.172h-2.5a2 2 0 0 0 -1 3.75a1.3 1.3 0 0 1 -1 2.25|M7.5 10.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0|M11.5 7.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0|M15.5 10.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0',
    'map-pin': 'M9 11a3 3 0 1 0 6 0a3 3 0 0 0 -6 0|M17.657 16.657l-4.243 4.243a2 2 0 0 1 -2.827 0l-4.244 -4.243a8 8 0 1 1 11.314 0z',
    'location-background': 'M10 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0|M12 3v2|M12 19v2|M3 12h2|M19 12h2|M6.3 6.3a8 8 0 0 1 11.4 0|M17.7 17.7a8 8 0 0 1 -11.4 0',
    'power': 'M7 6a7.75 7.75 0 1 0 10 0|M12 4v8',
    'wifi': 'M12 18h.01|M9.172 15.172a4 4 0 0 1 5.656 0|M6.343 12.343a8 8 0 0 1 11.314 0|M3.515 9.515c4.686 -4.687 12.284 -4.687 17 0',
    'bluetooth': 'M7 8l10 8l-5 4v-16l5 4l-10 8',
    'bluetooth-off': 'M3 3l18 18|M16.438 16.45l-4.438 3.55v-8m0 -4v-4l5 4l-2.776 2.22m-2.222 1.779l-5 4',
    'bluetooth-nearby': 'M5 8l9 8l-5 4v-16l5 4l-9 8|M17.5 9.5a3.5 3.5 0 0 1 0 5|M20 7a7 7 0 0 1 0 10',
    'clock': CIRCLE + '|M12 7v5l3 3',
    'calendar': 'M4 7a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z|M16 3v4|M8 3v4|M4 11h16|M8 15h2v2h-2z',
    'pencil': 'M4 20h4l10.5 -10.5a2.828 2.828 0 1 0 -4 -4l-10.5 10.5v4|M13.5 6.5l4 4',
    'trash': 'M4 7h16|M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12|M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3',
    'folder': 'M5 4h4l3 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2',
    'album': 'M5 4a1 1 0 0 1 1 -1h12a1 1 0 0 1 1 1v16a1 1 0 0 1 -1 1h-12a1 1 0 0 1 -1 -1z|M9 3v6l2 -1.5l2 1.5v-6|M8 17l2.5 -3l2 2l1.5 -1.5l2 2.5',
    'world': CIRCLE + '|M3.6 9h16.8|M3.6 15h16.8|M11.5 3a17 17 0 0 0 0 18|M12.5 3a17 17 0 0 1 0 18',
    'stopwatch': 'M5 13a7 7 0 1 0 14 0a7 7 0 0 0 -14 0|M14.5 10.5l-2.5 2.5|M17 8l1 -1|M14 3h-4',
    'bug': 'M9 9v-1a3 3 0 0 1 6 0v1|M8 9h8a6 6 0 0 1 1 3v3a5 5 0 0 1 -10 0v-3a6 6 0 0 1 1 -3|M3 13h4|M17 13h4|M12 20v-6|M4 19l3.35 -2|M20 19l-3.35 -2|M4 7l3.75 2.4|M20 7l-3.75 2.4',
    'share': 'M8 9h-1a2 2 0 0 0 -2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-8a2 2 0 0 0 -2 -2h-1|M12 14v-11|M9 6l3 -3l3 3',
    'info': CIRCLE + '|M12 9h.01|M11 12h1v4h1',
    'shield': 'M12 3a12 12 0 0 0 8.5 3a12 12 0 0 1 -8.5 15a12 12 0 0 1 -8.5 -15a12 12 0 0 0 8.5 -3|M12 8h.01|M12 11v4',
    'help': CIRCLE + '|M12 17v.01|M12 13.5a1.5 1.5 0 0 1 1 -1.5a2.6 2.6 0 1 0 -3 -4',
    'photo': 'M15 8h.01|M3 6a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v12a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3z|M3 16l5 -5c.928 -.893 2.072 -.893 3 0l5 5|M14 14l1 -1c.928 -.893 2.072 -.893 3 0l3 3',
    'battery': 'M9 5h6a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-6a1 1 0 0 1 -1 -1v-14a1 1 0 0 1 1 -1z|M11 3h2',
    'view-split': 'M4 5a1 1 0 0 1 1 -1h14a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-14a1 1 0 0 1 -1 -1z|M12 2v20|M6 8h4|M6 12h4|M6 16h4',
    'view-columns': 'M4 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z|M14 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z',
    'view-single': 'M4 5a1 1 0 0 1 1 -1h14a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-14a1 1 0 0 1 -1 -1z',
    'maximize': 'M4 8v-2a2 2 0 0 1 2 -2h2|M4 16v2a2 2 0 0 0 2 2h2|M16 4h2a2 2 0 0 1 2 2v2|M16 20h2a2 2 0 0 0 2 -2v-2',
    'arrow-up': 'M12 5l0 14|M18 11l-6 -6|M6 11l6 -6',
    'arrow-right': 'M5 12l14 0|M13 18l6 -6|M13 6l6 6',
    'check': 'M5 12l5 5l10 -10',
    'archive': 'M3 6a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2|M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-10|M10 12l4 0',
    'message': 'M3 20l1.3 -3.9c-2.324 -3.437 -1.426 -7.872 2.1 -10.374c3.526 -2.501 8.59 -2.296 11.845 .48c3.255 2.777 3.695 7.266 1.029 10.501c-2.666 3.235 -7.615 4.215 -11.574 2.293l-4.7 1',
    'link': 'M9 15l6 -6|M11 6l.463 -.536a5 5 0 0 1 7.071 7.072l-.534 .464|M13 18l-.397 .534a5.068 5.068 0 0 1 -7.127 0a4.972 4.972 0 0 1 0 -7.071l.524 -.463'
  };

  function Icon(p) {
    var size = p.size || 24;
    var d = PATHS[p.name] || PATHS.photo;
    return h('svg', {
      className: cx('gr-icon', p.className), width: size, height: size, viewBox: '0 0 24 24',
      fill: 'none', stroke: 'currentColor', strokeWidth: p.strokeWidth || 1.75, strokeLinecap: 'round', strokeLinejoin: 'round',
      role: p.label ? 'img' : undefined, 'aria-label': p.label, 'aria-hidden': p.label ? undefined : 'true', focusable: 'false'
    }, d.split('|').map(function (s, i) { return h('path', { key: i, d: s }); }));
  }
  Icon.names = Object.keys(PATHS);

  function Spinner(p) {
    var s = p.size || 16;
    return h('svg', { className: cx('gr-spinner', p.className), width: s, height: s, viewBox: '0 0 24 24', role: 'status', 'aria-label': p.label || 'Loading' },
      h('circle', { cx: 12, cy: 12, r: 9.5, fill: 'none', stroke: 'currentColor', strokeWidth: 2.25, strokeLinecap: 'round', strokeDasharray: '16 100' }));
  }

  // A generic compact-camera outline. Swap in the product's own line art via CameraCard's `art`.
  function CameraArt(p) {
    return h('svg', { className: cx('gr-camera-art', p.className), viewBox: '0 0 300 176', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, role: 'img', 'aria-label': p.label || 'Camera' },
      h('defs', null, h('pattern', { id: 'gr-grip', width: 6, height: 6, patternUnits: 'userSpaceOnUse' },
        h('circle', { cx: 3, cy: 3, r: 0.7, fill: 'currentColor', stroke: 'none', opacity: 0.45 }))),
      h('rect', { x: 6, y: 1, width: 26, height: 8, rx: 3 }),
      h('rect', { x: 40, y: 0.75, width: 40, height: 10, rx: 4 }),
      h('path', { d: 'M48 2.5v6M53 2.5v6M58 2.5v6M63 2.5v6M68 2.5v6M73 2.5v6', strokeWidth: 1 }),
      h('rect', { x: 1, y: 9, width: 298, height: 166, rx: 12 }),
      h('path', { d: 'M1 30h298M86 30v145' }),
      h('rect', { x: 4, y: 33, width: 79, height: 139, fill: 'url(#gr-grip)', stroke: 'none' }),
      h('circle', { cx: 101, cy: 20, r: 3 }),
      h('circle', { cx: 190, cy: 102, r: 64 }),
      h('circle', { cx: 190, cy: 102, r: 57 }),
      h('circle', { cx: 190, cy: 102, r: 45 }),
      h('rect', { x: 172, y: 84, width: 36, height: 36, rx: 9 }),
      h('circle', { cx: 190, cy: 102, r: 11 }));
  }

  function Button(p) {
    var v = p.variant || 'secondary';
    var s = p.size || (v === 'primary' ? 'lg' : 'sm');
    return h('button', Object.assign({ type: 'button' }, omit(p, ['variant', 'size', 'block', 'icon', 'className', 'children']), {
      className: cx('gr-btn', 'gr-btn--' + v, 'gr-btn--' + s, p.block && 'gr-btn--block', p.className)
    }), p.icon && h(Icon, { name: p.icon, size: 18 }), p.children);
  }

  function IconButton(p) {
    return h('button', Object.assign({ type: 'button' }, omit(p, ['icon', 'label', 'variant', 'className']), {
      className: cx('gr-icon-btn', p.variant === 'plain' && 'gr-icon-btn--plain', p.className), 'aria-label': p.label
    }), h(Icon, { name: p.icon, size: 22 }));
  }

  function PowerButton(p) {
    var st = p.state || 'off';
    return h('button', Object.assign({ type: 'button' }, omit(p, ['state', 'label', 'className']), {
      className: cx('gr-power', 'gr-power--' + st, p.className),
      'aria-label': p.label || (st === 'on' ? 'Turn camera off' : 'Turn camera on'),
      'aria-pressed': st === 'on', 'aria-busy': st === 'busy'
    }), st === 'busy' ? h(Spinner, { size: 28, label: 'Turning on' }) : h(Icon, { name: 'power', size: 26 }));
  }

  function NavBar(p) {
    return h('header', { className: cx('gr-navbar', p.className) },
      h('div', { className: 'gr-navbar__side' },
        p.back === false ? null : h(IconButton, { icon: 'chevron-left', label: p.backLabel || 'Back', variant: 'plain', onClick: p.onBack })),
      h('h1', { className: 'gr-navbar__title' }, p.title),
      h('div', { className: 'gr-navbar__side gr-navbar__side--end' }, p.trailing));
  }

  function ScreenHeader(p) {
    return h('header', { className: cx('gr-header', p.className) },
      p.top && h('div', { className: 'gr-header__top' }, p.top),
      h('div', { className: 'gr-header__row' },
        h('h1', { className: 'gr-header__title' }, p.title),
        p.status && h('span', { className: 'gr-header__status' }, h(Spinner, { size: 12 }), p.status),
        p.actions && h('div', { className: 'gr-header__actions' }, p.actions)));
  }

  function TabBar(p) {
    return h('nav', { className: cx('gr-tabbar', p.className), 'aria-label': p.label || 'Sections' },
      (p.items || []).map(function (it) {
        var on = it.id === p.value;
        return h('button', {
          key: it.id, type: 'button', className: cx('gr-tab', on && 'is-active'),
          'aria-current': on ? 'page' : undefined, 'aria-label': it.label, onClick: pick(p.onChange, it.id)
        }, h(Icon, { name: it.icon, size: 22 }),
          // Always rendered, folded to nothing on the other tabs, so the switch can open and fold it.
          h('span', { className: 'gr-tab__name', 'aria-hidden': 'true' }, h('span', null, it.label)));
      }));
  }

  function StatusPill(p) {
    var Tag = p.onClick ? 'button' : 'span';
    return h(Tag, Object.assign({}, p.onClick ? { type: 'button' } : null, {
      className: cx('gr-pill', p.tile && 'gr-pill--tile', p.className), onClick: p.onClick, 'aria-label': p.ariaLabel
    }),
      p.tile ? h('span', { className: 'gr-pill__tile' }, h(Icon, { name: p.icon || 'camera', size: 16 }))
        : p.icon && h(Icon, { name: p.icon, size: 20, className: p.iconTone && 'gr-tone--' + p.iconTone }),
      p.label && h('span', { className: 'gr-pill__label' }, p.label),
      p.dot && h('span', { className: 'gr-pill__dot', 'aria-hidden': 'true' }),
      p.meta && h('span', { className: cx('gr-pill__meta', p.metaTone === 'accent' && 'gr-tone--accent') }, p.meta),
      p.chevron && h(Icon, { name: 'chevron-right', size: 16, className: 'gr-tone--faint' }));
  }

  function MediaBadge(p) {
    return h('span', { className: cx('gr-badge', p.className) }, p.children);
  }

  function FilterChips(p) {
    return h('div', { className: cx('gr-chips', p.className), role: 'group', 'aria-label': p.label || 'Filter' },
      (p.items || []).map(function (it) {
        var on = it.id === p.value;
        return h('button', { key: it.id, type: 'button', className: cx('gr-chip', on && 'is-active'), 'aria-pressed': on, onClick: pick(p.onChange, it.id) },
          it.label, it.count != null && h('span', { className: 'gr-chip__count' }, it.count));
      }));
  }

  function SegmentedControl(p) {
    var icons = (p.options || []).every(function (o) { return o.icon && !o.label; });
    return h('div', { className: cx('gr-seg', icons && 'gr-seg--icons', p.className), role: 'radiogroup', 'aria-label': p.label },
      (p.options || []).map(function (o) {
        var on = o.id === p.value;
        return h('button', {
          key: o.id, type: 'button', role: 'radio', 'aria-checked': on, 'aria-label': o.label ? undefined : o.ariaLabel || o.id,
          className: cx('gr-seg__opt', on && 'is-active'), onClick: pick(p.onChange, o.id)
        }, o.icon ? h(Icon, { name: o.icon, size: 20 }) : null, o.label);
      }));
  }

  function Toggle(p) {
    var on = !!p.checked;
    return h('button', Object.assign({ type: 'button' }, omit(p, ['checked', 'onChange', 'label', 'className']), {
      role: 'switch', 'aria-checked': on, 'aria-label': p.label, className: cx('gr-toggle', p.className),
      onClick: function () { if (p.onChange) p.onChange(!on); }
    }));
  }

  function Slider(p) {
    var v = p.value == null ? 0 : p.value;
    return h('label', { className: cx('gr-slider', p.className) },
      h('span', { className: 'gr-slider__head' },
        h('span', { className: 'gr-slider__label' }, p.label),
        h('span', { className: 'gr-slider__value' }, p.format ? p.format(v) : String(v))),
      h('input', {
        type: 'range', min: p.min == null ? -4 : p.min, max: p.max == null ? 4 : p.max, step: p.step || 1, value: v,
        onChange: function (e) { if (p.onChange) p.onChange(Number(e.target.value)); }
      }));
  }

  function PresetPicker(p) {
    return h('div', { className: cx('gr-picker', p.className) },
      h('button', { type: 'button', className: 'gr-picker__cell', 'aria-label': 'Previous', disabled: !p.onPrev, onClick: p.onPrev }, h(Icon, { name: 'chevron-left', size: 20 })),
      h('button', { type: 'button', className: 'gr-picker__cell gr-picker__main', onClick: p.onOpen },
        h('span', { className: 'gr-picker__title' }, p.title, h(Icon, { name: 'chevron-down', size: 16, className: 'gr-tone--muted' })),
        p.subtitle && h('span', { className: 'gr-picker__sub' }, p.subtitle)),
      h('button', { type: 'button', className: 'gr-picker__cell', 'aria-label': 'Next', disabled: !p.onNext, onClick: p.onNext }, h(Icon, { name: 'chevron-right', size: 20 })));
  }

  // Each card previews another theme at once, so its colours are data, not tokens.
  var THEMES = [
    { id: 'auto', name: 'Auto' },
    { id: 'light', name: 'Light', canvas: '#ffffff', ink: '#131215', accent: '#131215' },
    { id: 'dark', name: 'Dark', canvas: '#0a0a0a', ink: '#f3f1ed', accent: '#f3f1ed' },
    { id: 'darkroom', name: 'Darkroom', canvas: '#0e0908', ink: '#f3e9e3', accent: '#ff6037' },
    { id: 'paper', name: 'Paper', canvas: '#f7f2e8', ink: '#1e1912', accent: '#a9471d' },
    { id: 'cyanotype', name: 'Cyanotype', canvas: '#071726', ink: '#e9f2f8', accent: '#7fd6f9' }
  ];
  function themeFace(t, extra) {
    return h('span', { className: cx('gr-theme__face', extra), style: { background: t.canvas } },
      h('span', { className: 'gr-theme__bar', style: { background: t.ink } }),
      h('span', { className: 'gr-theme__row' },
        h('span', { className: 'gr-theme__sw', style: { background: 'var(--swatch-olive)' } }),
        h('span', { className: 'gr-theme__sw', style: { background: 'var(--swatch-stone)' } }),
        h('span', { className: 'gr-theme__sw', style: { background: 'var(--swatch-clay)' } }),
        h('span', { className: 'gr-theme__dot', style: { background: t.accent } })));
  }
  function ThemePicker(p) {
    var list = p.themes || THEMES;
    var light = THEMES[1], dark = THEMES[2];
    return h('div', { className: cx('gr-themes', p.className), role: 'radiogroup', 'aria-label': p.label || 'Theme' },
      list.map(function (t) {
        var on = t.id === p.value;
        return h('button', { key: t.id, type: 'button', role: 'radio', 'aria-checked': on, className: cx('gr-theme', on && 'is-active'), onClick: pick(p.onChange, t.id) },
          h('span', { className: 'gr-theme__card' },
            t.canvas ? themeFace(t) : h(React.Fragment, null, themeFace(light), themeFace(dark, 'gr-theme__face--half'))),
          h('span', { className: 'gr-theme__name' }, t.name));
      }));
  }

  function ThumbnailStrip(p) {
    return h('div', { className: cx('gr-thumbs', p.className), role: 'radiogroup', 'aria-label': p.label || 'Sample photo' },
      (p.items || []).map(function (it) {
        var on = it.id === p.value;
        return h('button', {
          key: it.id, type: 'button', role: 'radio', 'aria-checked': on, 'aria-label': it.alt || it.id,
          className: cx('gr-thumb', on && 'is-active'), style: it.tone ? { background: it.tone } : undefined, onClick: pick(p.onChange, it.id)
        }, it.src && h('img', { src: it.src, alt: '' }));
      }));
  }

  function SectionLabel(p) {
    return h('h2', { className: cx('gr-section-label', p.className) }, p.children);
  }

  function ListGroup(p) {
    return h('div', { className: cx('gr-group', p.inset && 'gr-group--inset', p.className) }, p.children);
  }

  function ListRow(p) {
    var Tag = p.onClick ? 'button' : 'div';
    var end = p.value != null || p.chevron || p.trailing;
    return h(Tag, {
      type: p.onClick ? 'button' : undefined, onClick: p.onClick,
      className: cx('gr-row', p.tone && 'gr-row--' + p.tone, p.onClick && 'gr-row--action', p.className)
    },
      p.icon && h('span', { className: 'gr-row__tile' }, h(Icon, { name: p.icon, size: 20 })),
      h('span', { className: 'gr-row__text' },
        h('span', { className: 'gr-row__title' }, p.title),
        p.subtitle && h('span', { className: 'gr-row__sub' }, p.subtitle)),
      end && h('span', { className: 'gr-row__end' },
        p.value != null && h('span', { className: 'gr-row__value' }, p.value),
        p.trailing,
        p.chevron && h(Icon, { name: 'chevron-right', size: 18, className: 'gr-tone--faint' })));
  }

  function ActionTile(p) {
    return h('button', Object.assign({ type: 'button' }, omit(p, ['icon', 'label', 'className']), { className: cx('gr-tile', p.className) }),
      h(Icon, { name: p.icon, size: 28 }), h('span', null, p.label));
  }

  function StatTile(p) {
    return h('div', { className: cx('gr-stat', p.className) },
      h('span', { className: 'gr-stat__label' }, p.label),
      p.value != null && h('span', { className: 'gr-stat__value' }, p.value),
      p.lines && h('span', { className: 'gr-stat__lines' }, p.lines.map(function (l, i) {
        return h('span', { key: i, className: 'gr-stat__line' }, l.label, h('b', null, l.value));
      })),
      p.caption && h('span', { className: 'gr-stat__caption' }, p.caption));
  }

  function Sheet(p) {
    return h('div', { className: cx('gr-sheet', p.className), role: 'dialog', 'aria-modal': 'true', 'aria-label': p.label },
      h('span', { className: 'gr-sheet__grabber', 'aria-hidden': 'true' }), p.children);
  }

  function CameraCard(p) {
    return h('section', { className: cx('gr-camera-card', p.className), 'aria-label': p.name },
      h('div', { className: 'gr-camera-card__top' }, p.connection, h(IconButton, { icon: 'dots', label: 'Camera options', onClick: p.onMore })),
      h('div', { className: 'gr-camera-card__art' }, p.art || h(CameraArt)),
      h('div', { className: 'gr-camera-card__id' },
        h('div', null,
          h('h2', { className: 'gr-camera-card__name' }, p.name),
          p.serial && h('p', { className: 'gr-camera-card__serial' }, p.serial)),
        h(PowerButton, { state: p.power || 'off', onClick: p.onPower })),
      p.actions && h('div', { className: 'gr-camera-card__actions' }, p.actions),
      p.children);
  }

  function PhotoGrid(p) {
    return h('section', { className: cx('gr-photos', p.className) },
      (p.title || p.meta) && h('header', { className: 'gr-photos__head' },
        h('h3', { className: 'gr-photos__title' }, p.title),
        p.meta && h('span', { className: 'gr-photos__meta' }, p.meta)),
      h('div', { className: 'gr-photos__grid' }, (p.items || []).map(function (it) {
        return h('button', {
          key: it.id, type: 'button', className: 'gr-photo', 'aria-label': it.alt || it.id,
          style: it.tone ? { background: it.tone } : undefined, onClick: pick(p.onOpen, it.id)
        },
          it.src ? h('img', { src: it.src, alt: '', loading: 'lazy' }) : (!it.tone ? h(Icon, { name: 'photo', size: 28 }) : null),
          it.badge && h(MediaBadge, null, it.badge));
      })));
  }

  function CompareView(p) {
    var st = React.useState(p.position == null ? 0.5 : p.position);
    var pos = st[0], setPos = st[1];
    var ref = React.useRef(null);
    function move(e) {
      if (!ref.current || (e.type === 'pointermove' && !e.buttons)) return;
      var r = ref.current.getBoundingClientRect();
      setPos(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
    }
    function key(e) {
      if (e.key === 'ArrowLeft') setPos(Math.max(0, pos - 0.05));
      if (e.key === 'ArrowRight') setPos(Math.min(1, pos + 0.05));
    }
    var pct = (pos * 100).toFixed(1) + '%';
    return h('div', { ref: ref, className: cx('gr-compare', p.className), style: p.ratio ? { aspectRatio: p.ratio } : undefined, onPointerDown: move, onPointerMove: move },
      h('div', { className: 'gr-compare__layer' }, p.before),
      h('div', { className: 'gr-compare__layer', style: { clipPath: 'inset(0 0 0 ' + pct + ')' } }, p.after),
      h(MediaBadge, { className: 'gr-compare__label gr-compare__label--before' }, p.beforeLabel || 'Before'),
      h(MediaBadge, { className: 'gr-compare__label gr-compare__label--after' }, p.afterLabel || 'Approximate'),
      h('span', { className: 'gr-compare__line', style: { left: pct } }),
      h('span', {
        className: 'gr-compare__handle', style: { left: pct }, role: 'slider', tabIndex: 0, 'aria-label': 'Compare position',
        'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(pos * 100), onKeyDown: key
      }, h(Icon, { name: 'selector', size: 18, strokeWidth: 2.25 })));
  }

  // A state's word: Archived, Test, a request's kind. Not a control.
  function Tag(p) {
    return h('span', { className: cx('gr-tag', p.className) },
      p.icon && h(Icon, { name: p.icon, size: 14 }),
      h('span', { className: 'gr-tag__word' }, p.children));
  }

  // A text field holding its one action: the text, then a 36px inverse circle at its end.
  function Field(p) {
    var id = p.id || 'gr-field-' + (p.name || 'text');
    var Input = p.multiline ? 'textarea' : 'input';
    var a = p.action;
    return h('div', { className: p.className },
      p.label && h('label', { className: 'gr-sr', htmlFor: id }, p.label),
      h('div', { className: cx('gr-field', p.error && 'gr-field--error') },
        h(Input, Object.assign({ id: id, className: 'gr-field__input', rows: p.multiline ? 1 : undefined, 'aria-invalid': p.error ? true : undefined },
          omit(p, ['multiline', 'action', 'error', 'label', 'className', 'id']))),
        a && h('button', { type: 'button', className: 'gr-field__action', 'aria-label': a.label, disabled: a.disabled || a.busy, onClick: a.onClick },
          a.busy ? h(Spinner, { size: 20, label: a.label }) : h(Icon, { name: a.icon || 'arrow-up', size: 22 }))),
      p.error && h('p', { className: 'gr-field__error', role: 'alert' }, p.error));
  }

  // A page's actions: up to three share the row; with more, two sets do, and ⋯ slides between them.
  function ActionRow(p) {
    var actions = p.actions || [];
    var shown = actions.length > 3 ? actions.slice(0, 2) : actions;
    var rest = actions.slice(shown.length);
    var st = React.useState(false), second = st[0], setSecond = st[1];
    var track = React.useRef(null), drag = React.useRef(null);
    function button(a, then) {
      return h(Button, { key: a.id, variant: a.primary ? 'primary' : 'secondary', size: 'sm', icon: a.icon, disabled: a.disabled,
        onClick: function () { if (a.onClick) a.onClick(); if (then) then(); } }, a.label);
    }
    if (!rest.length) {
      return h('div', { className: cx('gr-actions--plain', p.className), role: 'toolbar', 'aria-label': p.label || 'Actions' },
        shown.map(function (a) { return button(a); }));
    }
    function down(e) { if (e.pointerType === 'touch') drag.current = { x: e.clientX, y: e.clientY, side: null, dx: 0 }; }
    function move(e) {
      var d = drag.current, el = track.current;
      if (!d || !el) return;
      var dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (d.side === null) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        d.side = Math.abs(dx) > Math.abs(dy);
        if (!d.side) { drag.current = null; return; }
        e.currentTarget.setPointerCapture(e.pointerId);
        el.classList.add('is-dragging');
      }
      // The row follows the finger, resisting past either end.
      var half = el.offsetWidth / 2, raw = (second ? -half : 0) + dx;
      var x = raw > 0 ? raw / 4 : raw < -half ? -half + (raw + half) / 4 : raw;
      el.style.transition = 'none';
      el.style.transform = 'translateX(' + x + 'px)';
      d.dx = dx;
    }
    function up() {
      var d = drag.current, el = track.current;
      drag.current = null;
      if (!d || !d.side || !el) return;
      var third = el.offsetWidth / 6;
      el.classList.remove('is-dragging');
      el.style.transition = '';
      el.style.transform = '';
      setSecond(second ? !(d.dx > third) : d.dx < -third);
    }
    var names = shown.map(function (a) { return a.label; }).join(' and ');
    return h('div', { className: cx('gr-actions', p.className), role: 'toolbar', 'aria-label': p.label || 'Actions',
      onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up },
      h('div', { ref: track, className: cx('gr-actions__track', second && 'is-second') },
        h('div', { className: 'gr-actions__set', inert: second ? '' : undefined },
          shown.map(function (a) { return button(a); }),
          h(IconButton, { icon: 'dots', label: 'More actions', className: 'gr-actions__more', onClick: function () { setSecond(true); } })),
        h('div', { className: 'gr-actions__set', inert: second ? undefined : '' },
          h(IconButton, { icon: 'dots', label: 'Back to ' + names, className: 'gr-actions__more', onClick: function () { setSecond(false); } }),
          rest.map(function (a) { return button(a, function () { setSecond(false); }); }))));
  }

  var api = {
    Icon: Icon, Spinner: Spinner, CameraArt: CameraArt, Button: Button, IconButton: IconButton, PowerButton: PowerButton,
    NavBar: NavBar, ScreenHeader: ScreenHeader, TabBar: TabBar, StatusPill: StatusPill, MediaBadge: MediaBadge,
    FilterChips: FilterChips, SegmentedControl: SegmentedControl, Toggle: Toggle, Slider: Slider, PresetPicker: PresetPicker,
    ThemePicker: ThemePicker, ThumbnailStrip: ThumbnailStrip, SectionLabel: SectionLabel, ListGroup: ListGroup, ListRow: ListRow,
    ActionTile: ActionTile, StatTile: StatTile, Sheet: Sheet, CameraCard: CameraCard, PhotoGrid: PhotoGrid, CompareView: CompareView,
    Tag: Tag, Field: Field, ActionRow: ActionRow,
    themes: THEMES
  };
  window.GR3 = Object.assign(window.GR3 || {}, api);
})();
