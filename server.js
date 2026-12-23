/* Duck race server. Needs only Node 18 or newer: node server.js */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { Game } = require('./core.js');
const PORT = +process.env.PORT || 3000, FILE = process.env.DATA_FILE || path.join(__dirname, 'race-data.json');
let saved = {};
try { saved = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') { fs.copyFileSync(FILE, FILE + '.broken-' + Date.now()); console.log('Saved data could not be read. A copy was kept.'); } }
const KEY = process.env.HOST_KEY || saved.key || crypto.randomBytes(5).toString('hex');
const write = () => { try { fs.writeFileSync(FILE + '.tmp', JSON.stringify({ key: KEY, game: game.state })); fs.renameSync(FILE + '.tmp', FILE); } catch (e) { console.log('Could not save:', e.message); } };
let timer; const later = () => { clearTimeout(timer); timer = setTimeout(write, 150); };
const game = Game(saved.game, n => crypto.randomInt(n), Date.now, later);
const page = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8').replace('data-mode="demo"', 'data-mode="live"');
const lan = () => Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => `http://${i.address}:${PORT}`);
const isHost = k => { const a = crypto.createHash('sha256').update(String(k || '')).digest(), b = crypto.createHash('sha256').update(KEY).digest(); return crypto.timingSafeEqual(a, b); };
const send = (res, code, o) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'), p = u.pathname;
  if (req.method === 'GET') {
    if (p === '/' || p === '/screen') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'referrer-policy': 'no-referrer' }); return res.end(page); }
    return send(res, 404, { error: 'Not found' });
  }
  if (req.method !== 'POST' || !p.startsWith('/api/')) return send(res, 404, { error: 'Not found' });
  let raw = '';
  req.on('data', d => { raw += d; if (raw.length > 4000) req.destroy(); });
  req.on('end', () => {
    let b; try { b = JSON.parse(raw || '{}'); } catch (e) { return send(res, 400, { error: 'Bad request' }); }
    if (!b || typeof b !== 'object') return send(res, 400, { error: 'Bad request' });
    if (p === '/api/join') return send(res, 200, game.join(b));
    if (p === '/api/me') return send(res, 200, game.me(String(b.t || '')));
    if (p === '/api/all' || p === '/api/act') {
      if (!isHost(b.key)) return send(res, 403, { error: 'This screen link is not valid. Use the link from the server window.' });
      return send(res, 200, p === '/api/all' ? Object.assign(game.all(b.v), { url: process.env.PUBLIC_URL || '', lan: lan() }) : game.act(b));
    }
    send(res, 404, { error: 'Not found' });
  });
}).listen(PORT, () => {
  write();
  console.log('\n  DUCK RACE IS RUNNING\n');
  console.log('  Big screen (keep this link private):');
  console.log(`    http://localhost:${PORT}/screen#${KEY}\n`);
  console.log('  Guests on the same Wi-Fi:');
  (lan().length ? lan() : ['    no network found']).forEach(a => console.log('    ' + a));
  console.log('\n  Keep this window open during the event.\n');
}).on('error', e => { console.log(e.code === 'EADDRINUSE' ? `\n  Port ${PORT} is busy. The race may already be running in another window.\n` : e); process.exit(1); });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { write(); process.exit(0); });
