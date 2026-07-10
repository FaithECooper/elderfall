/* Elderfall server — zero dependencies.
   Serves the game and persists saved games to data/save.json
   (same spirit as BlockCraft's data/ world saves).
   Run: node server.mjs        (or PORT=4000 node server.mjs)      */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(ROOT, 'data');
const SAVE_FILE = path.join(DATA_DIR, 'save.json');
const SCORES_FILE = path.join(DATA_DIR, 'scores.json');
const PORT = process.env.PORT || 5173;

function readScores(){
  try{
    const h = JSON.parse(fs.readFileSync(SCORES_FILE, 'utf8'));
    return {scores: Array.isArray(h.scores)? h.scores : [], lastName: h.lastName || ''};
  }catch(e){ return {scores:[], lastName:''}; }
}

const MIME = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.mjs':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.json':'application/json', '.png':'image/png', '.svg':'image/svg+xml',
  '.ico':'image/x-icon', '.md':'text/plain; charset=utf-8',
};

fs.mkdirSync(DATA_DIR, {recursive:true});

const server = http.createServer((req, res)=>{
  const u = new URL(req.url, `http://${req.headers.host}`);

  // --- save API ---
  if(u.pathname === '/api/load' && req.method === 'GET'){
    if(!fs.existsSync(SAVE_FILE)){ res.writeHead(404); return res.end('no save'); }
    res.writeHead(200, {'Content-Type':'application/json'});
    return fs.createReadStream(SAVE_FILE).pipe(res);
  }
  if(u.pathname === '/api/save' && req.method === 'POST'){
    let body = '';
    req.on('data', ch=>{ body += ch; if(body.length > 5e6) req.destroy(); });
    req.on('end', ()=>{
      try{
        JSON.parse(body);                       // validate before writing
        fs.writeFileSync(SAVE_FILE + '.tmp', body);
        fs.renameSync(SAVE_FILE + '.tmp', SAVE_FILE);
        res.writeHead(200); res.end('ok');
      }catch(e){ res.writeHead(400); res.end('bad save'); }
    });
    return;
  }
  if(u.pathname === '/api/save' && req.method === 'DELETE'){
    if(fs.existsSync(SAVE_FILE)) fs.unlinkSync(SAVE_FILE);
    res.writeHead(200); return res.end('deleted');
  }

  // --- Hall of Ages (pinball-style high scores) ---
  if(u.pathname === '/api/scores' && req.method === 'GET'){
    res.writeHead(200, {'Content-Type':'application/json'});
    return res.end(JSON.stringify(readScores()));
  }
  if(u.pathname === '/api/scores' && req.method === 'POST'){
    let body = '';
    req.on('data', ch=>{ body += ch; if(body.length > 1e5) req.destroy(); });
    req.on('end', ()=>{
      try{
        const e = JSON.parse(body);
        const entry = {
          name: String(e.name||'Wanderer').slice(0,20),
          faction: String(e.faction||'').slice(0,30),
          score: Math.max(0, Math.floor(Number(e.score)||0)),
          result: String(e.result||'').slice(0,20),
          turn: Math.max(0, Math.floor(Number(e.turn)||0)),
          date: new Date().toISOString().slice(0,10),
        };
        const hall = readScores();
        hall.lastName = entry.name;
        hall.scores.push(entry);
        hall.scores.sort((a,b)=>b.score-a.score);
        hall.scores = hall.scores.slice(0,10);
        fs.writeFileSync(SCORES_FILE + '.tmp', JSON.stringify(hall, null, 2));
        fs.renameSync(SCORES_FILE + '.tmp', SCORES_FILE);
        res.writeHead(200, {'Content-Type':'application/json'});
        res.end(JSON.stringify(hall));
      }catch(err){ res.writeHead(400); res.end('bad score'); }
    });
    return;
  }

  // --- static files ---
  let p = decodeURIComponent(u.pathname);
  if(p === '/') p = '/index.html';
  const file = path.join(ROOT, path.normalize(p));
  if(!file.startsWith(ROOT)){ res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf)=>{
    if(err){ res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, {'Content-Type': MIME[path.extname(file)] || 'application/octet-stream'});
    res.end(buf);
  });
});

server.listen(PORT, ()=>{
  console.log(`⚜ Elderfall — open http://localhost:${PORT}`);
  console.log(`  saves: ${SAVE_FILE} (delete data/ for a fresh start)`);
});
