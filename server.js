import http from 'node:http';
import { readFile } from 'node:fs/promises';

const port = Number(process.env.PORT || 3000);
const origin = process.env.APP_ORIGIN || 'http://localhost:' + port;
const apiKey = process.env.YOUTUBE_API_KEY;
const cache = new Map(), limits = new Map();
const files = new Map([['/', 'mp3.html'], ['/mp3.html', 'mp3.html'], ['/music_player.html', 'mp3.html'], ['/mp3.js', 'mp3.js'], ['/style.css', 'style.css']]);
const types = {html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8'};

function json(res, status, data) {
  res.writeHead(status, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'});
  res.end(JSON.stringify(data));
}

async function search(q, latest) {
  const cacheKey = JSON.stringify([q.toLowerCase(), latest]);
  const hit = cache.get(cacheKey);
  if (hit && hit.expires > Date.now()) return hit.data;
  const url = new URL('https://www.googleapis.com/youtube/v3/search');
  url.search = new URLSearchParams({
    key: apiKey, part: 'snippet', type: 'video', videoCategoryId: '10',
    videoEmbeddable: 'true', maxResults: '15', q
  });
  if (latest) {
    url.searchParams.set('order', 'date');
    url.searchParams.set('publishedAfter', new Date(Date.now() - 90 * 86400000).toISOString());
  }
  const response = await fetch(url, {signal: AbortSignal.timeout(12000)});
  if (!response.ok) throw new Error('YouTube search failed (' + response.status + ').');
  const data = await response.json();
  const result = data.items.filter(item => item.id?.videoId && item.snippet).map(item => ({
    id: item.id.videoId,
    title: item.snippet.title,
    artist: item.snippet.channelTitle,
    published: item.snippet.publishedAt
  }));
  if (cache.size >= 500) cache.delete(cache.keys().next().value);
  cache.set(cacheKey, {data: result, expires: Date.now() + 600000});
  return result;
}

http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https://i.ytimg.com data:; frame-src https://www.youtube-nocookie.com; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  if (origin.startsWith('https:')) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  try {
    const url = new URL(req.url, origin), path = url.pathname;
    if (req.method !== 'GET') return json(res, 405, {error: 'Method not allowed.'});
    if (files.has(path)) {
      const file = files.get(path);
      const content = await readFile(new URL(file, import.meta.url));
      res.writeHead(200, {'Content-Type': types[file.split('.').pop()]});
      return res.end(content);
    }
    if (path === '/api/settings') return json(res, 200, {searchEnabled: Boolean(apiKey)});
    if (path === '/api/search') {
      const q = (url.searchParams.get('q') || '').trim().slice(0, 120);
      if (!q) return json(res, 200, []);
      if (!apiKey) return json(res, 503, {error: 'Set YOUTUBE_API_KEY for in-app search, or paste a YouTube video link.'});
      const ip = req.socket.remoteAddress, now = Date.now();
      const limit = limits.get(ip) || {count: 0, expires: 0};
      if (limit.expires < now) {limit.count = 0; limit.expires = now + 60000;}
      if (++limit.count > 30) return json(res, 429, {error: 'Please wait before searching again.'});
      limits.set(ip, limit);
      return json(res, 200, await search(q, url.searchParams.get('latest') === '1'));
    }
    return json(res, 404, {error: 'Not found.'});
  } catch (error) {
    if (!res.headersSent) json(res, 502, {error: error.message.startsWith('YouTube search failed') ? error.message : 'Request could not be completed.'});
    else res.end();
  }
}).listen(port, '127.0.0.1', () => console.log('Music player: ' + origin));

setInterval(() => {
  for (const map of [cache, limits]) for (const [id, value] of map) if (value.expires < Date.now()) map.delete(id);
}, 60000).unref();
