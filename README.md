<p align="center">
  <a href="https://z3n1337.dev">
    <img src=".github/assets/banner.png" alt="z3n1337.dev" width="100%">
  </a>
</p>

<p align="center">
  <a href="https://z3n1337.dev"><img alt="website" src="https://img.shields.io/badge/z3n1337.dev-online-cba6f7?style=for-the-badge&labelColor=1e1e2e&logo=firefoxbrowser&logoColor=cba6f7"></a>
  <img alt="no build step" src="https://img.shields.io/badge/build_step-none-f9e2af?style=for-the-badge&labelColor=1e1e2e">
  <img alt="catppuccin mocha" src="https://img.shields.io/badge/theme-catppuccin_mocha-f5c2e7?style=for-the-badge&labelColor=1e1e2e">
</p>

<p align="center">
  <img alt="HTML" src="https://img.shields.io/badge/HTML-1e1e2e?style=flat-square&logo=html5&logoColor=fab387">
  <img alt="CSS" src="https://img.shields.io/badge/CSS-1e1e2e?style=flat-square&logo=css&logoColor=89b4fa">
  <img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-1e1e2e?style=flat-square&logo=javascript&logoColor=f9e2af">
  <img alt="WebGL" src="https://img.shields.io/badge/WebGL-1e1e2e?style=flat-square&logo=webgl&logoColor=cba6f7">
  <img alt="Cloudflare Workers" src="https://img.shields.io/badge/Cloudflare_Workers-1e1e2e?style=flat-square&logo=cloudflare&logoColor=fab387">
  <img alt="GitHub Pages" src="https://img.shields.io/badge/GitHub_Pages-1e1e2e?style=flat-square&logo=github&logoColor=cdd6f4">
</p>

---

My personal landing page: a pixel-art night sky with my links in it.
Plain HTML, CSS and JavaScript, no frameworks and no build step. Open `index.html` and that's it.

<table>
  <tr>
    <td width="68%"><img src=".github/assets/preview-desktop.webp" alt="desktop"></td>
    <td width="32%"><img src=".github/assets/preview-mobile.webp" alt="phone"></td>
  </tr>
  <tr>
    <td align="center"><sub>desktop</sub></td>
    <td align="center"><sub>phone</sub></td>
  </tr>
</table>

## ✦ Features

- **Pixel night sky.** Drawn by a WebGL shader: a slowly moving milky way, stars that flicker in and out, shooting stars, a moon and ordered dithering. If WebGL is not available, a lighter canvas version is used instead.
- **Live Steam status.** A coloured dot next to the Steam link shows if I'm online, away or in game.
- **Now playing.** The current track from Spotify, with a pixelated cover and a 30 second preview you can play right on the page.
- **Pixel flames.** Every link gets a small flickering halo in its own colour on hover.
- **Hand-drawn details.** Cat ears and whiskers that wobble like a sketch, a "click me" hint, a custom loading bar.
- **Random splash text.** A new line next to the nickname and in the tab title on every visit.
- **Easter eggs.** A few of them. No spoilers, click around :3
- **Works on phones.** Its own layout for small screens.

## ✦ Tech

| Part | What it uses |
| --- | --- |
| Page | HTML, CSS (nesting, `:has()`, `@property`), vanilla JS ES modules |
| Sky | WebGL1 fragment shader, Bayer dithering, Canvas 2D fallback |
| Effects | Canvas 2D pixel halos, SVG `feTurbulence` filters |
| Data | Cloudflare Worker as a proxy for the Steam and Spotify APIs, iTunes Search for previews |
| Hosting | GitHub Pages via GitHub Actions |

## ✦ Project structure

```text
.
├── index.html               # the page
├── css/
│   └── style.css            # all styles
├── js/
│   ├── main.js              # entry point, imports every module
│   ├── bg.js                # WebGL sky
│   ├── bg-sky2d.js          # Canvas 2D copy of the sky for browsers without WebGL
│   ├── sky-config.js        # palette, pixel size, stars, moon, meteors (shared by both)
│   ├── flames.js            # pixel halos around the links
│   ├── player.js            # Spotify "now playing" player
│   ├── player-glow.js       # glow around the player
│   ├── steam.js             # Steam status dot
│   ├── eggs.js              # easter eggs
│   ├── splashes.js          # random splash lines
│   ├── qa.js                # "Ask me" dialog
│   ├── loader.js            # loading screen
│   ├── ears.js              # wobbly cat ears
│   └── ...                  # small helpers
├── img/                     # icons, favicon, share image
├── cloudflare/
│   ├── steam-worker.js      # API proxy (Steam + Spotify)
│   ├── qa-worker.js         # Q&A wall + Telegram bot webhook
│   ├── qa-wrangler.toml     # its wrangler config
│   ├── tg-relay.mjs         # local testing: forwards bot updates to wrangler dev
│   └── qa-schema.sql        # its D1 table
└── .github/workflows/
    └── pages.yml            # deploy to GitHub Pages
```

## ✦ Run locally

Any static server works. ES modules don't load from `file://`, so a server is needed:

```bash
python -m http.server 8080
```

Then open <http://localhost:8080>. Add `?debug` to the URL to see the dev panel.

## ✦ Worker

The Steam and Spotify keys live in a Cloudflare Worker, so they never reach the browser.
The worker has two routes, `/steam` and `/lastfm` (the Spotify track, old name kept), and needs these secrets:

```bash
wrangler secret put STEAM_API_KEY
wrangler secret put STEAM_ID
wrangler secret put SPOTIFY_CLIENT_ID
wrangler secret put SPOTIFY_CLIENT_SECRET
wrangler secret put SPOTIFY_REFRESH_TOKEN
```

The worker URL is set in [`js/config.js`](js/config.js).

## ✦ Q&A wall

Visitors ask anonymously in the "Ask me" dialog (Turnstile, up to 500 characters, 3 per IP per hour).
The worker in [`cloudflare/qa-worker.js`](cloudflare/qa-worker.js) saves the question to D1 as pending and the bot sends it to me.
In Telegram I **reply** to that bot message: the reply text becomes the answer and the question shows up on the site.
Replying again changes the answer. Replying `/del` or `/del <reason>` deletes it (without a reply: `/del <number> <reason>`, the number is the `#` shown on the site and in the bot message): it leaves the wall, and the person who asked sees it greyed out with "Deleted. Reason: …" (for 30 days, in the browser they asked from). A question I ignore just stays hidden. `/ban [reason]` (or `/ban <number> [reason]`) deletes the question and blocks its sender's IP from asking again, `/unban <number>` lifts it. A first-time visitor has to accept the rules (in `index.html`, `#qa-rules`) before the form shows up; bump `RULES_V` in `js/qa.js` when they change. `/list` in the bot shows every question with its number and status, `/pending` only the ones still waiting. Only my chat id is accepted.

Setup, once (run from `cloudflare/`):

1. **Bot token.** In Telegram, message [@BotFather](https://t.me/BotFather), send `/newbot`, pick a name and a username. It answers with the token.
   Then in BotFather: `/mybots` → your bot → Bot Settings → Allow Groups? → **Turn groups off**, so nobody can add it to a group.
   The worker answers only your own user id in your private chat with the bot and stays silent for everyone else.
2. **Chat id.** Send your new bot any message, then open `https://api.telegram.org/bot<TOKEN>/getUpdates` in a browser. The number at `"chat":{"id":...}` is your chat id.
3. **D1 database.**
   ```bash
   wrangler d1 create qa
   ```
   Put the printed `database_id` into [`qa-wrangler.toml`](cloudflare/qa-wrangler.toml), then create the table:
   ```bash
   wrangler d1 execute qa --remote --file qa-schema.sql -c qa-wrangler.toml
   ```
4. **Turnstile.** Cloudflare dashboard → Turnstile → Add widget, hostname `z3n1337.dev`, mode Managed.
   The site key goes to `TURNSTILE_SITEKEY` in [`js/config.js`](js/config.js), the secret key is the `TURNSTILE_SECRET` below.
5. **Secrets.** `TG_WEBHOOK_SECRET` is any random string of letters, digits, `_` and `-` (for example from `openssl rand -hex 32`).
   ```bash
   wrangler secret put TG_BOT_TOKEN      -c qa-wrangler.toml
   wrangler secret put TG_CHAT_ID        -c qa-wrangler.toml
   wrangler secret put TG_WEBHOOK_SECRET -c qa-wrangler.toml
   wrangler secret put TURNSTILE_SECRET  -c qa-wrangler.toml
   ```
6. **Deploy** with `wrangler deploy -c qa-wrangler.toml`. If the printed URL is not `https://qa.steamstatusz3n.workers.dev`, change `QA_URL` in [`js/config.js`](js/config.js).
7. **Webhook.** Tell Telegram where to send replies (same secret as in step 5):
   ```bash
   curl "https://api.telegram.org/bot<TOKEN>/setWebhook" -d url=https://qa.steamstatusz3n.workers.dev/tg -d secret_token=<TG_WEBHOOK_SECRET> -d 'allowed_updates=["message"]'
   ```

Local run: on `localhost` the page talks to `http://localhost:8787` and uses Turnstile's test key that always passes.
Create `cloudflare/.dev.vars` (git-ignored) with the same four names, `TURNSTILE_SECRET=1x0000000000000000000000000000000AA`, then:

```bash
wrangler d1 execute qa --local --file qa-schema.sql -c qa-wrangler.toml
wrangler dev -c qa-wrangler.toml
```

Questions reach Telegram from there, but Telegram can't call `localhost` back. For replies, run the relay next to it:

```bash
node tg-relay.mjs
```

It pulls the bot's updates and forwards them to `localhost:8787/tg` with the secret header, the same way the webhook would.
It also prints the chat id of every message, so the first message you send the bot gives you `TG_CHAT_ID`.
It works only while the bot has no webhook (`deleteWebhook` removes one), so run it before step 7 or after `deleteWebhook`.

## ✦ Deploy

Every push to `main` or `beta` runs [`pages.yml`](.github/workflows/pages.yml):

- `main` → <https://z3n1337.dev>
- `beta` → <https://z3n1337.dev/beta> (hidden from search engines)

---

<p align="center">
  <sub>made with 💜 and too many monsters · somewhere in ukraine</sub>
</p>
