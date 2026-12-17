// Local testing only. Telegram can't call localhost, so this pulls the bot's updates (getUpdates)
// and forwards them to wrangler dev's /tg, with the secret header, exactly like the webhook would.
// Reads TG_BOT_TOKEN and TG_WEBHOOK_SECRET from cloudflare/.dev.vars. Works only while the bot has no webhook set.
//   node cloudflare/tg-relay.mjs [http://localhost:8787/tg]
import { readFileSync } from 'node:fs';

const vars = Object.fromEntries(
  readFileSync(new URL('.dev.vars', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .filter(l => l.includes('=') && !l.trimStart().startsWith('#'))
    .map(l => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()])
);
const api = `https://api.telegram.org/bot${vars.TG_BOT_TOKEN}`;
const target = process.argv[2] ?? 'http://localhost:8787/tg';
const sleep = ms => new Promise(r => setTimeout(r, ms));

console.log('relaying Telegram updates to', target);
let offset = 0;
for (;;) {
  try {
    const res = await fetch(`${api}/getUpdates?timeout=30&offset=${offset}&allowed_updates=${encodeURIComponent('["message"]')}`);
    const data = await res.json();
    if (!data.ok) { console.error('telegram:', data.description); await sleep(5000); continue; }
    for (const u of data.result) {
      offset = u.update_id + 1;
      // the chat id is printed so it can be copied into TG_CHAT_ID
      console.log(`chat ${u.message?.chat?.id} · ${(u.message?.text ?? '').slice(0, 40)}`);
      const r = await fetch(target, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': vars.TG_WEBHOOK_SECRET },
        body: JSON.stringify(u),
      });
      if (!r.ok) console.error('worker answered', r.status);
    }
  } catch (e) {
    console.error(e.message);
    await sleep(5000);
  }
}
