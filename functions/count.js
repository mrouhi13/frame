// The usage counter (a Cloudflare Pages Function, POST /count): the app sends a few fixed words, each adds 1 to its total
// for the day. No row is ever about one person or visit, and the IP address is neither read nor stored.
const WORD = /^((day|week|month|open):(iphone|ipad|android|mac|windows|other):(home|browser)|added:(iphone|ipad|android|mac|windows|other)|export:(frame|slice|none)|(blur|hdf|halation|grain):(light|medium|heavy)|bw:(soft|hard))$/;
export const TABLE = 'CREATE TABLE IF NOT EXISTS counts (day TEXT, name TEXT, n INTEGER NOT NULL, PRIMARY KEY (day, name)) WITHOUT ROWID';

export async function onRequestPost({ request, env }) {
  if (request.headers.get('origin') !== new URL(request.url).origin) return new Response(null, { status: 403 });
  if (+request.headers.get('content-length') > 500) return new Response(null, { status: 413 });
  const words = [...new Set((await request.text()).split(' '))];
  if (words.length > 10 || !words.every((w) => WORD.test(w))) return new Response(null, { status: 400 });
  // Only production has the database: a preview counts nothing.
  if (env.COUNTS) {
    const day = new Date().toISOString().slice(0, 10);
    const add = env.COUNTS.prepare('INSERT INTO counts VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET n = n + 1');
    await env.COUNTS.batch([env.COUNTS.prepare(TABLE), ...words.map((w) => add.bind(day, w))]);
  }
  return new Response(null, { status: 204 });
}
