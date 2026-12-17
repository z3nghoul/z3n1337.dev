// Cloudflare Worker: the Q&A wall. Visitors ask on the site, I answer from Telegram.
//
// GET  /qa  answered questions (never the pending ones)
// POST /qa  new question {q, token}: Turnstile check, rate limit, store as pending, send to my Telegram
// POST /tg  Telegram webhook: a reply to the bot's message is the answer, a reply "/del" deletes it
//
// D1 binding DB (schema in qa-schema.sql). Secrets: TG_BOT_TOKEN, TG_CHAT_ID, TG_WEBHOOK_SECRET, TURNSTILE_SECRET

const ALLOWED_ORIGIN = /^(https:\/\/z3n1337\.dev|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;
const MAX_Q = 500;
const MAX_A = 2000;
const PER_HOUR = 3;   // questions one IP may send per hour

function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': origin,
      'Vary': 'Origin',
      ...(status === 200 && data.items ? { 'Cache-Control': 'public, max-age=60' } : {}),
    },
  });
}

// TG_API is only set in local tests, to point at a fake Telegram
async function tg(env, method, body) {
  const res = await fetch(`${env.TG_API ?? 'https://api.telegram.org'}/bot${env.TG_BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) throw new Error(`telegram ${method}: ${data.description ?? res.status}`);
  return data.result;
}

// the IP is stored only as a salted hash, just enough for the rate limit
async function ipHash(ip, env) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip + env.TG_WEBHOOK_SECRET));
  return btoa(String.fromCharCode(...new Uint8Array(buf))).slice(0, 22);
}

async function listAnswered(env) {
  const { results } = await env.DB.prepare(
    'SELECT id, q, a, created, answered FROM questions WHERE a IS NOT NULL ORDER BY answered DESC LIMIT 50'
  ).all();
  return { items: results };
}

async function ask(request, env) {
  const body = await request.json().catch(() => null);
  const q = typeof body?.q === 'string' ? body.q.trim() : '';
  if (!q || q.length > MAX_Q) return [{ error: `1 to ${MAX_Q} characters` }, 400];

  const ip = request.headers.get('CF-Connecting-IP') ?? '';
  const check = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: String(body.token ?? ''), remoteip: ip }),
  }).then(r => r.json()).catch(() => ({}));
  if (!check.success) return [{ error: 'captcha failed, try again' }, 403];

  const hash = await ipHash(ip, env);
  const now = Date.now();
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM questions WHERE ip = ? AND created > ?')
    .bind(hash, now - 3600_000).first();
  if (n >= PER_HOUR) return [{ error: 'too many questions, try again in an hour' }, 429];

  const { id } = await env.DB.prepare('INSERT INTO questions (q, ip, created) VALUES (?, ?, ?) RETURNING id')
    .bind(q, hash, now).first();
  try {
    const msg = await tg(env, 'sendMessage', {
      chat_id: env.TG_CHAT_ID,
      text: `#${id}\n\n${q}\n\n↩ reply to answer · /del to delete`,
    });
    await env.DB.prepare('UPDATE questions SET tg_msg = ? WHERE id = ?').bind(msg.message_id, id).run();
  } catch (e) {
    // I would never see it, so don't keep it and let the visitor retry
    await env.DB.prepare('DELETE FROM questions WHERE id = ?').bind(id).run();
    console.error(e);
    return [{ error: 'could not deliver, try later' }, 502];
  }
  // the site keeps the id in the visitor's browser to pin and mark their own question
  return [{ ok: true, id, created: now }, 200];
}

async function webhook(request, env) {
  if (request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.TG_WEBHOOK_SECRET) {
    return new Response('forbidden', { status: 403 });
  }
  const msg = (await request.json().catch(() => ({}))).message;
  // only me, in my private chat with the bot (in a private chat the chat id is my user id).
  // Anyone else, and any group the bot is added to, gets silence. Always 200, or Telegram keeps retrying
  const me = String(env.TG_CHAT_ID);
  if (!msg?.text || String(msg.chat?.id) !== me || String(msg.from?.id) !== me) return new Response('ok');

  const say = text => tg(env, 'sendMessage', { chat_id: msg.chat.id, text, reply_to_message_id: msg.message_id });
  const replyTo = msg.reply_to_message?.message_id;
  const row = replyTo && await env.DB.prepare('SELECT id FROM questions WHERE tg_msg = ?').bind(replyTo).first();

  if (!row) {
    await say('reply to a question message: your text becomes the answer, /del deletes it');
  } else if (msg.text.trim() === '/del') {
    await env.DB.prepare('DELETE FROM questions WHERE id = ?').bind(row.id).run();
    await say(`🗑 #${row.id} deleted`);
  } else if (msg.text.length > MAX_A) {
    await say(`too long, max ${MAX_A} characters`);
  } else {
    // replying again to the same question edits the answer
    await env.DB.prepare('UPDATE questions SET a = ?, answered = ? WHERE id = ?')
      .bind(msg.text, Date.now(), row.id).run();
    await say(`✓ #${row.id} is on the site`);
  }
  return new Response('ok');
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/tg' && request.method === 'POST') {
      // an error still answers 200, a retried update would be applied twice
      return webhook(request, env).catch(e => (console.error(e), new Response('ok')));
    }

    const origin = request.headers.get('Origin') ?? '';
    if (pathname !== '/qa' || !ALLOWED_ORIGIN.test(origin)) return new Response('not found', { status: 404 });

    try {
      if (request.method === 'GET') return json(await listAnswered(env), 200, origin);
      if (request.method === 'POST') return json(...await ask(request, env), origin);
    } catch (e) {
      console.error(e);
      return json({ error: 'server error' }, 500, origin);
    }
    return new Response('method not allowed', { status: 405 });
  },
};
