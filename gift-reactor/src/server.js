'use strict';
/**
 * gift-reactor server
 *   /overlay.html   -> add as an OBS / TikTok LIVE Studio Browser Source (1080x1920)
 *   /dashboard.html -> operator panel: live queue, leaderboard, simulator, controls
 *   /ws             -> WebSocket used by both pages
 *   POST /api/gift  -> inject a gift from any other tool (TikFinity, Streamer.bot, scripts)
 *
 * Env: CONFIG (path, default ./config.json), PORT (default 7355), HOST (default 127.0.0.1),
 *      CONTROL_TOKEN (optional; required on /api/* and dashboard controls if set),
 *      EULER_API_KEY, YT_ACCESS_TOKEN / YT_API_KEY.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const { loadConfig, allClips } = require('./config');
const { ReactionEngine } = require('./engine');
const { startTikTok } = require('./sources/tiktok');
const { startYouTube } = require('./sources/youtube');

const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = process.env.CONFIG || path.join(ROOT, fs.existsSync(path.join(ROOT, 'config.json')) ? 'config.json' : 'config.example.json');
const PORT = Number(process.env.PORT || 7355);
const HOST = process.env.HOST || '127.0.0.1';
const TOKEN = process.env.CONTROL_TOKEN || '';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.gif': 'image/gif', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
};

function createApp(config, { configPath = CONFIG_PATH, log = console.log } = {}) {
  const clipsDir = path.resolve(path.dirname(configPath), config.clipsDir || 'clips');
  const publicDir = path.join(ROOT, 'public');
  const engine = new ReactionEngine(config);
  const statuses = {};
  const recentLog = [];

  for (const c of allClips(config)) {
    if (!/^https?:/.test(c.src) && !fs.existsSync(path.join(clipsDir, c.src))) log(`[warn] clip not found: ${path.join(clipsDir, c.src)} (run: npm run clips)`);
  }

  // ------------------------------------------------------------ http
  const sendFile = (res, file) => {
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404); res.end('not found'); return; }
      const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
      const range = res.req.headers.range; // video elements seek with Range requests
      if (range) {
        const m = /bytes=(\d*)-(\d*)/.exec(range);
        const start = m && m[1] ? Number(m[1]) : 0;
        const end = m && m[2] ? Number(m[2]) : st.size - 1;
        if (start >= st.size || end >= st.size || start > end) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); res.end(); return; }
        res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 });
        fs.createReadStream(file, { start, end }).pipe(res);
      } else {
        res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' });
        fs.createReadStream(file).pipe(res);
      }
    });
  };
  const safeJoin = (base, rel) => {
    const p = path.resolve(base, '.' + path.posix.normalize('/' + decodeURIComponent(rel)));
    return p.startsWith(base + path.sep) || p === base ? p : null;
  };
  const authorized = (req, url) => !TOKEN || req.headers['x-control-token'] === TOKEN || url.searchParams.get('token') === TOKEN;

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/api/gift' && req.method === 'POST') {
      if (!authorized(req, url)) { res.writeHead(401); res.end('unauthorized'); return; }
      let body = '';
      req.on('data', (c) => { body += c; if (body.length > 1e5) req.destroy(); });
      req.on('end', () => {
        try {
          const g = JSON.parse(body);
          if (!g.giftName || !(Number(g.unitCoins) >= 0)) throw new Error('giftName and unitCoins required');
          const item = engine.handleGift({ platform: g.platform || 'api', ...g });
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, queued: item ? item.id : null }));
        } catch (e) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: e.message }));
        }
      });
      return;
    }
    if (url.pathname === '/api/state') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(engine.snapshot()));
      return;
    }
    if (url.pathname === '/' || url.pathname === '') { res.writeHead(302, { Location: '/dashboard.html' }); res.end(); return; }
    if (url.pathname.startsWith('/clips/')) {
      const f = safeJoin(clipsDir, url.pathname.slice('/clips/'.length));
      if (!f) { res.writeHead(400); res.end(); return; }
      return sendFile(res, f);
    }
    const f = safeJoin(publicDir, url.pathname.slice(1));
    if (!f) { res.writeHead(400); res.end(); return; }
    sendFile(res, f);
  });

  // ------------------------------------------------------------ websocket
  const wss = new WebSocketServer({ server, path: '/ws' });
  const broadcast = (msg) => {
    const s = JSON.stringify(msg);
    for (const c of wss.clients) if (c.readyState === 1) c.send(s);
  };
  const clipUrl = (clip) => clip && { ...clip, url: /^https?:/.test(clip.src) ? clip.src : `/clips/${clip.src.split('/').map(encodeURIComponent).join('/')}` };
  const pubItem = (item) => ({ ...item, clip: clipUrl(item.clip) });

  engine.on('play', (item) => broadcast({ type: 'play', item: pubItem(item) }));
  engine.on('stop', (item, reason) => broadcast({ type: 'stop', id: item.id, reason }));
  engine.on('state', (snap) => broadcast({ type: 'state', state: snap }));
  engine.on('log', (entry) => {
    recentLog.push(entry);
    if (recentLog.length > 200) recentLog.shift();
    broadcast({ type: 'log', entry });
  });

  const hello = () => ({
    type: 'hello',
    overlay: config.overlay,
    baseLoop: clipUrl(config.baseLoop),
    menu: config.tiers.filter((t) => t.menuText).map((t) => ({ id: t.id, minCoins: t.minCoins, text: t.menuText, icon: t.menuIcon })),
    state: engine.snapshot(),
    statuses,
    log: recentLog.slice(-50),
    giftCatalog: config.giftCatalog || [],
    needsToken: Boolean(TOKEN),
  });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url, 'http://x');
    const canControl = authorized(req, url);
    ws.send(JSON.stringify(hello()));
    ws.on('message', (buf) => {
      let msg;
      try { msg = JSON.parse(buf); } catch { return; }
      if (msg.type === 'ended') { engine.finish(msg.id, 'ended'); return; }
      if (!canControl) return;
      switch (msg.type) {
        case 'simulate': engine.handleGift({ platform: 'sim', userId: msg.userName, userName: msg.userName, giftName: msg.giftName, unitCoins: msg.unitCoins, count: msg.count }); break;
        case 'social': engine.handleSocial({ platform: 'sim', type: msg.socialType, userName: msg.userName, likeCount: msg.likeCount }); break;
        case 'chat': engine.handleChat({ platform: 'sim', userId: msg.userId, userName: msg.userName, text: msg.text }); break;
        case 'skip': engine.skip(); break;
        case 'pause': engine.setPaused(msg.value); break;
        case 'clear': engine.clearQueue(); break;
        case 'endBattle': engine.endBattleRound(); break;
        default: break;
      }
    });
  });

  // ------------------------------------------------------------ sources
  const sink = {
    gift: (g) => engine.handleGift(g),
    streak: (g) => broadcast({ type: 'streak', streak: { userName: g.userName, giftName: g.giftName, count: g.count, imageUrl: g.imageUrl, groupId: g.groupId } }),
    social: (ev) => engine.handleSocial(ev),
    chat: (ev) => engine.handleChat(ev),
    status: (s) => {
      statuses[s.source] = { ...s, t: Date.now() };
      log(`[${s.source}] ${s.state}: ${s.message || ''}`);
      broadcast({ type: 'status', status: statuses[s.source] });
    },
  };
  const running = [];
  const src = config.sources || {};
  if (src.tiktok && src.tiktok.enabled && src.tiktok.username) running.push(startTikTok(src.tiktok, sink));
  if (src.youtube && src.youtube.enabled && (src.youtube.videoId || src.youtube.liveChatId)) running.push(startYouTube({ ...src.youtube, currency: config.currency }, sink));

  return {
    server, engine, wss,
    close() { running.forEach((r) => r.stop()); engine.dispose(); wss.close(); server.close(); },
  };
}

if (require.main === module) {
  const config = loadConfig(CONFIG_PATH);
  const app = createApp(config);
  app.server.listen(PORT, HOST, () => {
    console.log(`gift-reactor using ${CONFIG_PATH}`);
    console.log(`  dashboard: http://${HOST}:${PORT}/dashboard.html`);
    console.log(`  overlay  : http://${HOST}:${PORT}/overlay.html   (Browser Source, 1080x1920)`);
  });
  const shutdown = () => { app.close(); process.exit(0); };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { createApp };
