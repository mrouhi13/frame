// Self-check for functions/ (the usage counter and its report), on Node's own SQLite in place of D1.
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { onRequestPost } = require('./functions/count.js');
const { onRequestGet, period, summary } = require('./functions/report.js');

const db = new DatabaseSync(':memory:');
const stmt = (sql, args = []) => ({ bind: (...a) => stmt(sql, a), run: async () => db.prepare(sql).run(...args), all: async () => ({ results: db.prepare(sql).all(...args) }) });
const COUNTS = { prepare: (sql) => stmt(sql), batch: (list) => Promise.all(list.map((s) => s.run())) };
const post = async (body, origin = 'https://aefmr.app', env = { COUNTS }) => (await onRequestPost({ env, request: new Request('https://aefmr.app/count', { method: 'POST', body, headers: { origin } }) })).status;
const get = async (url, headers = {}) => onRequestGet({ env: { COUNTS }, request: new Request(url, { headers }) });
const seen = { 'cf-access-jwt-assertion': 'x' };

(async () => {
  assert.equal((await get('https://aefmr.app/report', seen)).status, 200); // before the first count
  assert.equal(await post('day:iphone:home open:iphone:home added:iphone'), 204);
  assert.equal(await post('open:iphone:home open:iphone:home'), 204); // a word counts once a request
  assert.equal(await post('export:slice bw:hard grain:medium'), 204);
  const n = Object.fromEntries(db.prepare('SELECT name, n FROM counts').all().map((r) => [r.name, r.n]));
  assert.deepEqual(n, { 'day:iphone:home': 1, 'open:iphone:home': 2, 'added:iphone': 1, 'export:slice': 1, 'bw:hard': 1, 'grain:medium': 1 });
  // Nothing but the known words, from the app itself, gets in: one bad word refuses them all.
  for (const bad of ['', 'hello', 'open:iphone:home hello', 'bw:heavy', 'open:iphone:home\nx', "x'); DROP TABLE counts;--", 'x'.repeat(5000)]) assert.ok([400, 413].includes(await post(bad)), bad.slice(0, 30));
  assert.equal(await post('open:mac:browser', 'https://example.com'), 403);
  assert.equal(await post('open:mac:browser', undefined, {}), 204); // a preview: no database, nothing kept
  assert.equal(db.prepare('SELECT SUM(n) n FROM counts').get().n, 7);
  // The report shows on aefmr.app alone, and only past Access.
  assert.equal((await get('https://griii.pages.dev/report', seen)).status, 404);
  assert.equal((await get('https://aefmr.app/report')).status, 404);
  assert.match(await (await get('https://aefmr.app/report', seen)).text(), /Black and white/);

  // Any address opens a period: an odd one the current month, a day before the first count the first one's.
  for (const q of ['?by=week', '?by=year&at=1999-01-01', '?by=x&at=2026-99-99', '?at=<b>', '?at=9999-12-31']) {
    const r = await get('https://aefmr.app/report' + q, seen), html = await r.text();
    assert.equal(r.status, 200, q);
    assert.doesNotMatch(html, /NaN|undefined|Infinity|null|1999|9999/, q);
  }

  // Weeks start on Monday and run over a month's end; a year is its months.
  assert.deepEqual(period('week', '2027-01-03'), { by: 'week', from: '2026-12-28', to: '2027-01-03', name: '28 Dec – 3 Jan 2027' });
  assert.deepEqual([period('month', '2028-02-10').to, period('year', '2027-05-05').from], ['2028-02-29', '2027-01-01']);
  const rows = [
    { day: '2026-12-31', name: 'month:mac:browser', n: 5 }, { day: '2027-01-02', name: 'month:mac:browser', n: 30 },
    { day: '2027-02-03', name: 'month:ipad:home', n: 9 }, { day: '2027-02-28', name: 'month:mac:home', n: 11 },
    { day: '2027-03-03', name: 'month:iphone:home', n: 24 }, { day: '2027-03-03', name: 'day:iphone:home', n: 25 },
    { day: '2027-03-01', name: 'week:iphone:home', n: 7 }, { day: '2027-03-02', name: 'export:frame', n: 3 },
    { day: '2027-03-02', name: 'grain:heavy', n: 2 }, { day: '2027-03-02', name: 'bw:soft', n: 1 },
  ];
  const at = (by, today, first = '2026-12-27', day = today) => summary(rows, period(by, day), today, first);
  const march = at('month', '2027-03-04');
  assert.equal(march.people, 24);
  assert.equal(march.bars.length, 31);
  assert.equal(march.bars[2].n, 25);
  assert.deepEqual(march.before, { from: '2027-02-01', to: '2027-02-04', people: 9 }); // the same days of February
  assert.equal(at('month', '2027-03-30').before.to, '2027-02-28'); // February has no 30th
  assert.equal(at('month', '2027-04-02', undefined, '2027-02-10').before.people, 30); // a finished month against a whole one
  assert.equal(at('month', '2027-01-20').before, null); // December was counted from the 27th only
  assert.deepEqual(march.filters.slice(0, 2), [['Grain', 2, [0, 0, 2]], ['Black and white', 1, [1, 0, 0]]]);
  assert.deepEqual([march.home, march.devices, march.styles], [24, [['iPhone', 24]], [['Frame', 3]]]);
  assert.equal(at('week', '2027-03-04').people, 7);
  assert.deepEqual(at('year', '2027-03-04').bars.slice(0, 4).map((b) => b.n), [30, 20, 24, 0]);
  console.log('functions: all checks pass');
})().catch((e) => { console.error(e); process.exit(1); });
