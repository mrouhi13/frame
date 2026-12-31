// The owner's usage report (a Cloudflare Pages Function, GET /report), from the totals count.js keeps: one week, month or
// year at a time (?by=, ?at=, a day in it). Cloudflare Access lets only the owner in, on aefmr.app alone: any other address
// of the site, or a request Access didn't pass, finds nothing.
import { TABLE } from './count.js';

const DAY = 864e5, iso = (t) => new Date(t).toISOString().slice(0, 10), plus = (day, n) => iso(Date.parse(day) + n * DAY);
const DEVICES = { iphone: 'iPhone', ipad: 'iPad', android: 'Android', mac: 'Mac', windows: 'Windows', other: 'Other' };
const STYLES = { frame: 'Frame', slice: 'Slice', none: 'Photo only' }; // Photo only: a Style until December 2026, now one slice
const FILTERS = { bw: 'Black and white', blur: 'Motion blur', hdf: 'Diffusion', halation: 'Halation', grain: 'Grain' };
const STEPS = [['light', 'soft'], ['medium'], ['heavy', 'hard']]; // black and white has two
const ENOUGH = 20; // people or exports: under it a share or a change says nothing yet

const when = (day, o) => new Date(day).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
const long = (day) => when(day, { day: 'numeric', month: 'long', year: 'numeric' });
const num = (n) => n.toLocaleString('en-GB');
const many = (n, one, more = one + 's') => `${num(n)} ${n === 1 ? one : more}`;
const share = (n, of) => (n && n / of < 0.01 ? 'under 1%' : Math.round((n / of) * 100) + '%');
const range = (a, b) => (a === b ? when(a, { day: 'numeric', month: 'short' }) : `${when(a, a.slice(0, 7) === b.slice(0, 7) ? { day: 'numeric' } : { day: 'numeric', month: 'short' })} – ${when(b, { day: 'numeric', month: 'short' })}`);

// The week (from Monday), month or year that holds a day: its first day, its last and its name.
export function period(by, day) {
  const y = +day.slice(0, 4), m = +day.slice(5, 7) - 1;
  if (by === 'year') return { by, from: `${day.slice(0, 4)}-01-01`, to: `${day.slice(0, 4)}-12-31`, name: day.slice(0, 4) };
  if (by === 'month') return { by, from: iso(Date.UTC(y, m, 1)), to: iso(Date.UTC(y, m + 1, 0)), name: when(day, { month: 'long', year: 'numeric' }) };
  const from = plus(day, -((new Date(day).getUTCDay() + 6) % 7)), to = plus(from, 6);
  return { by, from, to, name: `${range(from, to)} ${to.slice(0, 4)}` };
}

// The report's numbers for one period, from the rows ({ day, name, n }) of it and of the one before; first is the first
// day ever counted. A person is counted once a day, a week and a month, never a year: a year's people are its months'.
export function summary(rows, p, today, first) {
  const sum = (from, to, test) => rows.reduce((n, r) => n + (r.day >= from && r.day <= to && test(...r.name.split(':')) ? r.n : 0), 0);
  const here = (test) => sum(p.from, p.to, test), last = p.to < today ? p.to : today;
  const person = p.by === 'week' ? 'week' : 'month', year = p.by === 'year';
  const bars = [];
  if (year) for (let m = 0; m < 12; m++) { const q = period('month', iso(Date.UTC(+p.name, m, 1))); bars.push({ ...q, n: sum(q.from, q.to, (k) => k === 'month') }); }
  else for (let d = p.from; d <= p.to; d = plus(d, 1)) bars.push({ from: d, to: d, n: sum(d, d, (k) => k === 'day') });
  // The period before, up to the same point in it, if all of it was counted.
  const b = period(p.by, plus(p.from, -1)), same = plus(b.from, (Date.parse(last) - Date.parse(p.from)) / DAY);
  const until = p.to <= today || same > b.to ? b.to : same;
  const before = !year && b.from >= first ? { from: b.from, to: until, people: sum(b.from, until, (k) => k === person) } : null;
  const people = here((k) => k === person);
  const list = (names, test) => Object.entries(names).map(([id, l]) => [l, here(test(id))]).filter(([, n]) => n).sort((x, y) => y[1] - x[1]);
  return {
    people, bars, before,
    days: here((k) => k === 'day'), launches: here((k) => k === 'open'), added: here((k) => k === 'added'), exports: here((k) => k === 'export'),
    home: here((k, d, at) => k === person && at === 'home'),
    devices: list(DEVICES, (id) => (k, d) => k === person && d === id),
    styles: list(STYLES, (id) => (k, s) => k === 'export' && s === id),
    filters: Object.entries(FILTERS).map(([id, l]) => [l, STEPS.map((names) => here((k, s) => k === id && names.includes(s)))])
      .map(([l, steps]) => [l, steps[0] + steps[1] + steps[2], steps]).sort((x, y) => y[1] - x[1]),
  };
}

// Every word on the page is this file's own (a date aside), so nothing needs escaping.
const section = (title, says, body) => `<section><h2>${title}</h2>${says ? `<p class="says">${says}</p>` : ''}${body}</section>`;
const none = (what) => `<p class="note">${what}</p>`;
// One line a name: its bar, its number, and its share once there is enough to share out (the share alone
// for a year's people, as their number adds up the months).
const lines = (list, of, only, bar = (n) => `<i style="flex:${n}"></i>`) => {
  const top = Math.max(1, ...list.map(([, n]) => n));
  return `<table class="lines">${list.map(([l, n, steps]) => `<tr><th scope="row">${l}</th><td class="bar"><div style="width:${(n / top) * 100}%">${bar(n, steps)}</div></td>${only && of >= ENOUGH ? '' : `<td>${num(n)}</td>`}${of >= ENOUGH ? `<td class="share">${n ? share(n, of).replace('under ', '&lt;') : '0%'}</td>` : ''}</tr>`).join('')}</table>`;
};
const ICON = { back: 'M15 6l-6 6l6 6', on: 'M9 6l6 6l-6 6' };
const step = (p, day, label, icon) => {
  const svg = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[icon]}"/></svg>`;
  return day ? `<a class="step" href="?by=${p.by}&amp;at=${day}" aria-label="${label}">${svg}</a>` : `<span class="step">${svg}</span>`;
};

function chart(s, p, today, first) {
  const top = Math.max(...s.bars.map((b) => b.n));
  const unit = 10 ** Math.floor(Math.log10(Math.max(top, 1))), max = Math.max(2, [1, 2, 4, 6, 8, 10].map((k) => k * unit).find((v) => v >= top));
  const year = p.by === 'year', name = (b) => (year ? b.name : when(b.from, { weekday: 'short', day: 'numeric', month: 'short' }));
  const tick = (b, i) => (year ? when(b.from, { month: 'short' }).slice(0, 3) : p.by === 'week' ? when(b.from, { weekday: 'short' }) : i % 7 ? '' : i + 1);
  const tell = (b) => `${name(b)}: ${b.to < first ? 'not counted yet' : b.from > today ? 'still to come' : many(b.n, 'person', 'people') + (b.to >= today ? ' so far' : '')}`;
  const best = s.bars.find((b) => b.n === top), said = top ? `Busiest: ${name(best)}, ${many(top, 'person', 'people')}` : '';
  const counted = s.bars.filter((b) => b.to >= first && b.from <= today);
  return `<div class="head"><h3>People per ${year ? 'month' : 'day'}</h3><output>${said}</output></div>
<div class="plot" tabindex="0" role="img" aria-label="People per ${year ? 'month' : 'day'}, ${p.name}. ${said}. The numbers are in the table below."><div class="grid"><span>${num(max)}</span><span>${num(max / 2)}</span><span>0</span></div>
<div class="cols">${s.bars.map((b, i) => `<div data-say="${tell(b)}"><i${b.from <= today && b.to >= today ? ' class="now"' : ''} style="height:${(b.n / max) * 100}%"></i><b>${tick(b, i)}</b></div>`).join('')}</div></div>
${s.bars.some((b) => b.from <= today && b.to >= today) ? `<p class="key"><i class="now"></i>${year ? 'This month' : 'Today'}, so far</p>` : ''}
<details><summary>Show as a table</summary><table class="all">${counted.map((b) => `<tr><th scope="row">${name(b)}</th><td>${num(b.n)}</td></tr>`).join('')}</table></details>`;
}

export function page(s, p, today, first) {
  const year = p.by === 'year', open = p.to >= today, enough = s.people >= ENOUGH;
  const best = s.bars.reduce((x, y) => (y.n > x.n ? y : x)), shown = year ? best.n : s.people;
  const at = open ? today : p.to, prev = p.from > first && plus(p.from, -1), next = !open && plus(p.to, 1);
  const pct = s.before && Math.round((s.people / s.before.people - 1) * 100);
  const change = !s.before ? (year ? '' : `There is no full ${p.by} before this one to compare with: counting started on ${long(first)}.`)
    : Math.min(s.people, s.before.people) < ENOUGH ? `${num(s.before.people)} in ${range(s.before.from, s.before.to)}. Too few to call a trend.`
      : `${pct ? `${pct > 0 ? 'Up' : 'Down'} ${Math.abs(pct)}%` : 'Level'} on ${range(s.before.from, s.before.to)}, which had ${num(s.before.people)}.`;
  const facts = [[s.launches, 'Launches'], [s.exports, 'Exports'], [s.added, 'Home Screen adds']];
  if (!year && enough) facts.push([(s.days / s.people).toFixed(1), 'Days used per person']);
  const says = (ok, text) => (ok ? text : '');
  const [style] = s.styles, used = s.filters.filter(([, n]) => n), idle = s.filters.filter(([, n]) => !n).map(([l]) => l);
  // Until a month or so in, everyone who already had Frame on the Home Screen is a new one at their next open there.
  const early = s.added > 0 && p.from < plus(first, 35);
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="color-scheme" content="light dark"><title>Frame usage, ${p.name}</title>
<link rel="stylesheet" href="/vendor/tokens.css"><link rel="stylesheet" href="/vendor/fonts.css"><style>
:root{--s1:#6b6b6a;--s2:#a8a7a4;--s3:#f3f1ed;color-scheme:light dark}@media(prefers-color-scheme:light){:root{--s1:#8f8e89;--s2:#5c5b57;--s3:#131215}}
*{box-sizing:border-box}body{margin:0 auto;max-width:1000px;padding:24px 20px 64px;background:var(--canvas);color:var(--ink);font:400 14px/1.45 var(--font-sans);-webkit-text-size-adjust:100%}
h1,h2,h3,p{margin:0}a{color:inherit;text-decoration:none}:focus-visible{outline:2px solid var(--ink);outline-offset:3px}
header{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px 24px}h1{flex:1 0 100%;font-size:16px;font-weight:600}
.by{display:flex;padding:3px;border-radius:99px;background:var(--surface-2)}.by a{padding:0 18px;line-height:38px;border-radius:99px;color:var(--ink-muted);font-weight:500}.by a[aria-current]{background:var(--ink);color:var(--canvas)}
.at{display:flex;align-items:center;gap:4px;font-weight:600;font-size:16px}.at span:not(.step){min-width:150px;text-align:center}.step{display:grid;place-items:center;width:44px;height:44px;border-radius:99px}a.step:hover{background:var(--surface-2)}span.step{opacity:.25}
svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}
.lead{margin:40px 0 32px;display:grid;gap:24px 48px}.big{font-size:24px;font-weight:600;line-height:1.2;letter-spacing:-.01em}.big b{display:block;font-size:72px;line-height:1;letter-spacing:-.03em;margin-bottom:6px}.lead p{margin-top:8px;color:var(--ink-muted);max-width:52ch}
dl{margin:0;display:grid;grid-template-columns:1fr 1fr;gap:16px 24px;align-content:end}dl div{border-top:1px solid var(--line);padding-top:10px}dt{color:var(--ink-muted);font-size:13px}dd{margin:0;font-size:22px;font-weight:600}
.head{display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 16px;margin-bottom:20px}h3{font-size:14px;font-weight:600}output{color:var(--ink-muted);font-variant-numeric:tabular-nums}
.plot{position:relative;padding-left:36px;border-radius:4px;touch-action:pan-y}.grid{position:absolute;inset:0 0 24px;display:flex;flex-direction:column;justify-content:space-between}.grid span{height:0;border-top:1px solid var(--line);color:var(--ink-muted);font-size:11px;line-height:1}.grid span::first-line{line-height:1}
.cols{position:relative;display:flex;height:224px}.cols div{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;padding-bottom:24px;position:relative}.cols i{display:block;width:calc(100% - 2px);max-width:24px;border-radius:4px 4px 0 0;background:var(--s3)}i.now,.cols i.now{background:var(--s1)}.cols b{position:absolute;bottom:0;font-size:11px;font-weight:400;color:var(--ink-muted);white-space:nowrap}.cols .on::before{content:"";position:absolute;inset:0 0 24px;background:var(--ink);opacity:.1}
.key{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:12px;color:var(--ink-muted);font-size:12px}.key i{width:10px;height:10px;border-radius:3px}.key i:not(:first-child){margin-left:10px}
details{margin:8px 0 20px;font-size:13px}summary{color:var(--ink-muted);cursor:pointer;line-height:44px;width:max-content}table{width:100%;border-collapse:collapse}th,td{font-weight:400;text-align:left;padding:0}td{font-variant-numeric:tabular-nums}.all{max-width:320px}.all th,.all td{padding:6px 0;border-top:1px solid var(--line)}.all td{text-align:right}
main{display:grid;gap:0 64px}section{border-top:1px solid var(--line);padding:28px 0 36px}h2{font-size:14px;font-weight:600;color:var(--ink-muted)}.says{margin:4px 0 20px;font-size:18px;line-height:1.35;font-weight:600;text-wrap:balance;max-width:36ch}h2+table,h2+.note{margin-top:16px}.note{color:var(--ink-muted);margin-top:14px;max-width:60ch}
.lines th{white-space:nowrap;padding:7px 14px 7px 0;width:1%}.lines td{text-align:right;padding-left:12px;width:1%;white-space:nowrap}.lines .bar{width:auto;padding-left:0}.bar div{display:flex;gap:2px;height:14px}.bar i{background:var(--s3)}.bar i:last-child{border-radius:0 4px 4px 0}.lines .share{color:var(--ink-muted);min-width:44px}
i.s0,.bar i.s0{background:var(--s1)}i.s1,.bar i.s1{background:var(--s2)}i.s2,.bar i.s2{background:var(--s3)}
footer{border-top:1px solid var(--line);padding-top:20px}footer .note{margin:0;font-size:13px}
@media(min-width:760px){body{padding:40px 40px 80px}.lead{grid-template-columns:1fr 1fr;margin:56px 0 48px}.big b{font-size:96px}main{grid-template-columns:1fr 1fr}.cols{height:264px}}
@media(max-width:480px){.by{width:100%}.by a{flex:1;text-align:center}.at{width:100%;justify-content:space-between}}
@media(forced-colors:active){i{forced-color-adjust:none}}</style>
<header><h1>Frame usage</h1><nav class="by" aria-label="Period">${['week', 'month', 'year'].map((b) => `<a href="?by=${b}&amp;at=${at}"${b === p.by ? ' aria-current="page"' : ''}>${b[0].toUpperCase() + b.slice(1)}</a>`).join('')}</nav>
<nav class="at" aria-label="Move">${step(p, prev, 'Earlier', 'back')}<span>${p.name}</span>${step(p, next, 'Later', 'on')}</nav></header>
<div class="lead"><div class="big"><b>${num(shown)}</b>${shown === 1 ? 'person' : 'people'} ${year ? (shown ? `in the busiest month, ${when(best.from, { month: 'long' })}` : 'counted') : open ? `this ${p.by} so far` : `that ${p.by}`}${change ? `<p style="font-size:14px;font-weight:400;line-height:1.45;letter-spacing:0">${change}</p>` : ''}</div>
<dl>${facts.map(([n, l]) => `<div><dt>${l}</dt><dd>${typeof n === 'number' ? num(n) : n}</dd></div>`).join('')}</dl></div>
<div>${chart(s, p, today, first)}</div>
${s.people && !enough ? `<p class="note" style="margin:8px 0 32px">Under ${ENOUGH} people so far, so this shows plain numbers. Shares and trends appear once there are enough to mean something.</p>` : ''}<main>${[
    section('Where they open it', says(enough, `${share(s.home, s.people)} open it from the Home Screen.`.replace(/^u/, 'U')),
      (s.people ? lines([['Home Screen', s.home], ['Browser', s.people - s.home]], s.people, year) : none(`No one opened Frame this ${p.by}.`))
      + (early ? none('Home Screen adds are too high at first: people who already had Frame there count as new the next time they open it.') : '')),
    section('Devices', says(enough, s.devices[0] && `${s.devices[0][0]} leads, with ${share(s.devices[0][1], s.people)} of people.`),
      s.people ? lines(s.devices, s.people, year) : none('No devices to show.')),
    section('What they export', says(s.exports >= ENOUGH, style && `${style[0]} is the choice for ${share(style[1], s.exports)} of exports${s.launches >= ENOUGH ? `, and there ${Math.round((s.exports / s.launches) * 100) === 1 ? 'is' : 'are'} ${many(Math.round((s.exports / s.launches) * 100), 'export')} for every 100 launches` : ''}.`),
      s.exports ? lines(s.styles, s.exports) : none(`No exports this ${p.by}${open ? ' yet' : ''}.`)),
    section('Filters', says(s.exports >= ENOUGH, !used.length ? 'No one exported with a filter.' : `${used[0][0]} is the favourite, on ${share(used[0][1], s.exports)} of exports.${idle.length ? ` Never used: ${idle.join(', ')}.` : ''}`),
      used.length ? lines(s.filters, s.exports, false, (n, steps) => steps.map((v, i) => (v ? `<i class="s${i}" style="flex:${v}"></i>` : '')).join(''))
        + '<p class="key"><i class="s0"></i>Light or Soft<i class="s1"></i>Medium<i class="s2"></i>Heavy or Hard</p>'
        + `<details><summary>Show the strengths as a table</summary><table class="all"><tr><th scope="col">Filter</th><td>Light, Soft</td><td>Medium</td><td>Heavy, Hard</td></tr>${s.filters.map(([l, , steps]) => `<tr><th scope="row">${l}</th>${steps.map((v, i) => `<td>${l === FILTERS.bw && i === 1 ? '' : num(v)}</td>`).join('')}</tr>`).join('')}</table></details>`
        : s.exports ? none('No filters used.') : none(`Nothing to show until there are exports.`))].join('')}</main>
<footer><p class="note">People are devices and browsers: a phone and a laptop count as two, and so do Safari and the Home Screen on one iPhone.${year ? ' No one is counted once a year, so shares of people here add up the months.' : ''} One export can carry several filters. Days are in UTC. Counting started on ${long(first)}.</p></footer>
<script>
const plot = document.querySelector('.plot'), out = document.querySelector('output'), cols = [...plot.querySelectorAll('.cols div')], rest = out.textContent;
let on = -1;
const show = (i) => { cols[on]?.classList.remove('on'); on = i; cols[on]?.classList.add('on'); out.textContent = cols[on]?.dataset.say || rest; };
const near = (e) => { const r = cols[0].parentNode.getBoundingClientRect(); show(Math.max(0, Math.min(cols.length - 1, Math.floor((e.clientX - r.left) / r.width * cols.length)))); };
plot.onpointermove = plot.onpointerdown = near;
plot.onpointerleave = (e) => { if (e.pointerType === 'mouse') show(-1); };
plot.onblur = () => show(-1);
plot.onkeydown = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); show(on < 0 ? (d > 0 ? 0 : cols.length - 1) : Math.max(0, Math.min(cols.length - 1, on + d))); } };
</script></html>`;
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  if (url.hostname !== 'aefmr.app' || !request.headers.get('cf-access-jwt-assertion') || !env.COUNTS) return new Response('Not found', { status: 404 });
  await env.COUNTS.prepare(TABLE).run(); // before the first count there is none
  const today = iso(Date.now()), all = (sql, ...args) => env.COUNTS.prepare(sql).bind(...args).all().then((r) => r.results);
  const first = (await all('SELECT MIN(day) AS day FROM counts'))[0].day || today;
  const by = ['week', 'month', 'year'].find((b) => b === url.searchParams.get('by')) || 'month';
  // Any other day, or none, is today; a day outside the counts is the nearest one in them.
  const asked = Date.parse(url.searchParams.get('at')), day = Number.isNaN(asked) ? today : [first, iso(asked), today].sort()[1];
  const p = period(by, day);
  const rows = await all('SELECT day, name, n FROM counts WHERE day BETWEEN ? AND ?', period(by, plus(p.from, -1)).from, p.to);
  return new Response(page(summary(rows, p, today, first), p, today, first), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
