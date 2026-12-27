// The owner's usage report (a Cloudflare Pages Function, GET /report), from the totals count.js keeps. Cloudflare Access
// lets only the owner in, on aefmr.app alone: any other address of the site, or a request Access didn't pass, finds nothing.
import { TABLE } from './count.js';

const DAY = 864e5, iso = (t) => new Date(t).toISOString().slice(0, 10);
const monday = (day) => iso(Date.parse(day) - ((new Date(day).getUTCDay() + 6) % 7) * DAY);
const DEVICES = { iphone: 'iPhone', ipad: 'iPad', android: 'Android', mac: 'Mac', windows: 'Windows', other: 'Other' };
const STYLES = { frame: 'Frame', slice: 'Slice', none: 'Photo only' };
const FILTERS = { bw: 'Black and white', blur: 'Motion blur', hdf: 'Diffusion', halation: 'Halation', grain: 'Grain' };
const upper = (s) => s[0].toUpperCase() + s.slice(1);

// The report's numbers from the rows ({ day, name, n }), as lists of [label, number].
export function summary(rows, today) {
  const month = today.slice(0, 7), from30 = iso(Date.parse(today) - 29 * DAY);
  const sum = (test) => rows.reduce((n, r) => n + (test(r.day, r.name.split(':')) ? r.n : 0), 0);
  const first = rows.reduce((d, r) => (r.day < d ? r.day : d), today);
  const days = Array.from({ length: 14 }, (_, i) => iso(Date.parse(today) - i * DAY)).filter((d) => d >= first);
  const weeks = Array.from({ length: 12 }, (_, i) => iso(Date.parse(monday(today)) - i * 7 * DAY)).filter((d) => d >= monday(first));
  const months = Array.from({ length: 12 }, (_, i) => iso(Date.UTC(+month.slice(0, 4), +month.slice(5) - 1 - i, 1)).slice(0, 7)).filter((m) => m >= first.slice(0, 7));
  const now = (d) => d.startsWith(month), lately = (d) => d >= from30;
  return {
    days: days.map((x) => [x, sum((d, [k]) => k === 'day' && d === x)]),
    weeks: weeks.map((x) => [x, sum((d, [k]) => k === 'week' && monday(d) === x)]),
    months: months.map((x) => [x, sum((d, [k]) => k === 'month' && d.startsWith(x))]),
    launches: sum((d, [k]) => k === 'open' && now(d)),
    places: [['Home Screen', 'home'], ['Browser', 'browser']].map(([l, p]) => [l, sum((d, [k, , at]) => k === 'month' && at === p && now(d))]),
    devices: Object.entries(DEVICES).map(([id, l]) => [l, sum((d, [k, dev]) => k === 'month' && dev === id && now(d))]),
    added: months.map((x) => [x, sum((d, [k]) => k === 'added' && d.startsWith(x))]),
    exports: sum((d, [k]) => k === 'export' && lately(d)),
    styles: Object.entries(STYLES).map(([id, l]) => [l, sum((d, [k, s]) => k === 'export' && s === id && lately(d))]),
    filters: Object.entries(FILTERS).flatMap(([id, l]) => (id === 'bw' ? ['soft', 'hard'] : ['light', 'medium', 'heavy'])
      .map((step) => [l + ' · ' + upper(step), sum((d, [k, s]) => k === id && s === step && lately(d))])),
  };
}

// Every word on the page is this file's own (a day aside), so nothing needs escaping.
const bars = (title, note, list, of) => {
  const top = Math.max(1, ...list.map(([, n]) => n));
  return `<section><h2>${title}</h2><p>${note}</p><table>${list.map(([l, n]) =>
    `<tr><th scope="row">${l}</th><td class="bar"><i style="width:${(n / top) * 100}%"></i></td><td>${n}${of ? ` <small>${Math.round((n / of) * 100)}%</small>` : ''}</td></tr>`).join('')}</table></section>`;
};
const page = (s) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Frame usage</title>
<link rel="stylesheet" href="/vendor/tokens.css"><link rel="stylesheet" href="/vendor/fonts.css"><style>
body{margin:0 auto;max-width:1080px;padding:32px 20px 64px;background:var(--canvas);color:var(--ink);font:400 14px/1.45 var(--font-sans)}
h1{font-size:24px;margin:0 0 24px}h2{font-size:15px;margin:0}p,small{color:var(--ink-muted);font-size:12px;margin:2px 0 10px}
dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:16px;margin:0 0 40px}dt{color:var(--ink-muted);font-size:12px}dd{margin:0;font-size:28px;font-weight:600}
main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:40px 48px}
table{width:100%;border-collapse:collapse}th,td{padding:4px 0;font-weight:400;text-align:left;white-space:nowrap}td:last-child{text-align:right;padding-left:12px;font-variant-numeric:tabular-nums}
.bar{width:60%;padding-left:12px}.bar i{display:block;height:10px;border-radius:0 4px 4px 0;background:var(--ink-muted)}</style>
<h1>Frame usage</h1><dl>${[['People today', s.days[0][1]], ['People this week', s.weeks[0][1]], ['People this month', s.months[0][1]], ['Launches this month', s.launches], ['Exports, last 30 days', s.exports]].map(([l, n]) => `<div><dt>${l}</dt><dd>${n}</dd></div>`).join('')}</dl><main>${[
  bars('People per day', 'Devices that opened Frame, by UTC day', s.days),
  bars('People per week', 'Week starting Monday', s.weeks),
  bars('People per month', 'A phone and a laptop count as two', s.months),
  bars('Where they open it', 'People this month', s.places),
  bars('Devices', 'People this month', s.devices),
  bars('Added to the Home Screen', 'First opens from the Home Screen, per month', s.added),
  bars('Styles', 'Exports, last 30 days', s.styles, s.exports),
  bars('Filters', 'Share of exports, last 30 days', s.filters, s.exports)].join('')}</main></html>`;

export async function onRequestGet({ request, env }) {
  if (new URL(request.url).hostname !== 'aefmr.app' || !request.headers.get('cf-access-jwt-assertion') || !env.COUNTS) return new Response('Not found', { status: 404 });
  const today = iso(Date.now()), since = iso(Date.now() - 366 * DAY);
  await env.COUNTS.prepare(TABLE).run(); // before the first count there is none
  const { results } = await env.COUNTS.prepare('SELECT day, name, n FROM counts WHERE day >= ?').bind(since).all();
  return new Response(page(summary(results, today)), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
