// Cloudflare Worker: keeps the Steam and Spotify keys secret and lets the site read the data.
// STEAM_API_KEY, STEAM_ID, SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET and SPOTIFY_REFRESH_TOKEN are worker secrets
//
// /steam returns the status, /lastfm the current Spotify track (old name kept for the frontend)

// only the site itself (and a local dev server) may call the worker
const ALLOWED_ORIGIN = /^(https:\/\/z3n1337\.dev|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;

// answers are kept for a short time, so many visitors at once don't hit the Steam / Spotify limits.
// Cache API does not work on *.workers.dev, so this is a plain in-memory cache per worker instance
const CACHE_S = { '/steam': 30, '/lastfm': 10 };
const cache = new Map();

function headers(origin) {
  return {
    'Access-Control-Allow-Origin':  origin,
    'Access-Control-Allow-Methods': 'GET',
    'Content-Type': 'application/json',
    'Vary': 'Origin',
  };
}

async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`upstream ${res.status}`);
  return res.json();
}

async function handleSteam(env) {
  const data   = await getJSON(`https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/`
                             + `?key=${env.STEAM_API_KEY}&steamids=${env.STEAM_ID}`);
  const player = data?.response?.players?.[0];

  if (!player) return { personastate: 0 };

  return {
    personastate:  player.personastate,
    gameextrainfo: player.gameextrainfo ?? null,
    personaname:   player.personaname   ?? null,
  };
}

// access token lives ~1h; kept per worker instance and refreshed shortly before it expires
let spotifyToken = null, spotifyTokenExp = 0, spotifyRefresh = null;

async function getSpotifyToken(env) {
  if (spotifyToken && Date.now() < spotifyTokenExp - 60_000) return spotifyToken;

  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Authorization': 'Basic ' + btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`),
      'Content-Type':  'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type:    'refresh_token',
      refresh_token: spotifyRefresh ?? env.SPOTIFY_REFRESH_TOKEN,
    }),
  });
  if (!res.ok) throw new Error(`spotify token ${res.status}`);

  const data = await res.json();
  spotifyToken    = data.access_token;
  spotifyTokenExp = Date.now() + data.expires_in * 1000;
  // a secret can't be rewritten from the worker, so a rotated refresh token is kept in memory
  if (data.refresh_token) spotifyRefresh = data.refresh_token;
  return spotifyToken;
}

// route stays /lastfm so the frontend doesn't change
async function handleNowPlaying(env, retry = true) {
  const res = await fetch('https://api.spotify.com/v1/me/player/currently-playing', {
    headers: { 'Authorization': `Bearer ${await getSpotifyToken(env)}` },
  });

  if (res.status === 401 && retry) {
    spotifyToken = null;
    return handleNowPlaying(env, false);
  }
  if (res.status === 204) return { nowplaying: false };
  if (!res.ok) throw new Error(`upstream ${res.status}`);

  const data = await res.json();
  const item = data.item;
  // paused, an ad or a podcast episode: show nothing
  if (!data.is_playing || data.currently_playing_type !== 'track' || !item) return { nowplaying: false };

  return {
    nowplaying: true,
    title:  item.name,
    artist: item.artists.map(a => a.name).join(', '),
    image:  item.album?.images?.[0]?.url ?? null,
  };
}

const ROUTES = { '/steam': handleSteam, '/lastfm': handleNowPlaying };

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    if (!ALLOWED_ORIGIN.test(origin)) return new Response('forbidden', { status: 403 });

    const h = headers(origin);
    if (request.method === 'OPTIONS') return new Response(null, { headers: h });

    const path = new URL(request.url).pathname;
    const route = ROUTES[path];
    if (!route) return new Response(JSON.stringify({ error: 'not found' }), { status: 404, headers: h });

    const hit = cache.get(path);
    if (hit && Date.now() - hit.at < CACHE_S[path] * 1000) {
      return new Response(hit.body, { headers: h });
    }

    try {
      const body = JSON.stringify(await route(env));
      cache.set(path, { at: Date.now(), body });
      return new Response(body, { headers: h });
    } catch (e) {
      console.error(path, e.message);
      // upstream is down: serve the last good answer if there is one
      if (hit) return new Response(hit.body, { headers: h });
      return new Response(JSON.stringify({ error: 'upstream error' }), { status: 502, headers: h });
    }
  },
};
