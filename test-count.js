// Self-check for functions/ (the usage counter and its report), on Node's own SQLite in place of D1.
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { onRequestPost } = require('./functions/count.js');
const { onRequestGet, summary } = require('./functions/report.js');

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
  assert.match(await (await get('https://aefmr.app/report', seen)).text(), /Black and white · Hard/);

  // Weeks start on Monday and run over a month's end; a month before January is last year's December.
  const s = summary([
    { day: '2026-12-27', name: 'week:mac:browser', n: 2 }, // a Sunday
    { day: '2026-12-28', name: 'week:mac:browser', n: 3 }, { day: '2027-01-02', name: 'week:ipad:home', n: 4 },
    { day: '2026-12-28', name: 'month:mac:browser', n: 5 }, { day: '2027-01-02', name: 'month:ipad:home', n: 6 },
    { day: '2027-01-02', name: 'day:ipad:home', n: 7 },
  ], '2027-01-03');
  assert.deepEqual(s.weeks, [['2026-12-28', 7], ['2026-12-21', 2]]);
  assert.deepEqual(s.months, [['2027-01', 6], ['2026-12', 5]]);
  assert.deepEqual(s.days.slice(0, 2), [['2027-01-03', 0], ['2027-01-02', 7]]);
  assert.equal(s.days.length, 8); // from the first day counted
  assert.deepEqual(s.places, [['Home Screen', 6], ['Browser', 0]]);
  console.log('functions: all checks pass');
})().catch((e) => { console.error(e); process.exit(1); });
