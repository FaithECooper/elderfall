/* Entry point: start screen (name + faction), game boot, server save/load,
   and the pinball-style Hall of Ages score submission. */
import {FACTIONS, TECHS} from './config.js';
import {G, hooks, newGame, techAvailable, logEv, finalScore} from './core.js';
import './ai.js';                                  // registers hooks.aiTurn
import {initRender, loop, centerOn, requestDraw} from './render.js';
import {$, bindInput, refresh, renderLog, nextUnit, showEndScreen, escapeHtml} from './ui.js';
import {serialize, deserialize, SAVE_VERSION} from './save.js';

let serverAvailable = false;

async function probeServer(){
  try{
    const r = await fetch('/api/load', {method:'GET'});
    serverAvailable = r.ok || r.status===404;      // API exists (404 = no save yet)
    return r.ok ? await r.json() : null;
  }catch(e){ serverAvailable = false; return null; }
}
async function fetchHall(){
  if(!serverAvailable) return null;
  try{
    const r = await fetch('/api/scores');
    return r.ok ? await r.json() : null;
  }catch(e){ return null; }
}

async function autosave(){
  if(!serverAvailable || !G || G.over) return;
  try{
    await fetch('/api/save', {method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify(serialize())});
  }catch(e){ /* server went away — keep playing in memory */ }
}

/* Game over: tally the player's final score, submit it to the Hall of Ages,
   then show the end screen with the breakdown and standings. */
async function onGameEnd(winner, kind){
  const p = G.factions[G.playerFid];
  const won = winner && winner.id===p.id;
  const myScore = finalScore(p, kind, won).total;
  let hall = null;
  if(serverAvailable){
    try{
      const r = await fetch('/api/scores', {method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({
          name: G.playerName || 'Wanderer',
          faction: p.name,
          score: myScore,
          result: won ? ({conquest:'Conquest', wonder:'Wonder', score:'Points'}[kind]||'Victory') : 'Defeat',
          turn: G.turn,
        })});
      if(r.ok) hall = await r.json();
      // finished game: clear the autosave so the menu doesn't offer a dead Continue
      fetch('/api/save', {method:'DELETE'}).catch(()=>{});
    }catch(e){ /* offline — show breakdown without the hall */ }
  }
  showEndScreen(winner, kind, hall, myScore);
}

function renderStartHall(hall){
  const el = $('hallStart');
  if(!hall || !hall.scores || !hall.scores.length){ el.innerHTML=''; return; }
  el.innerHTML = '<div class="hallTitle">🏆 Hall of Ages — beat your best</div><table class="tally hall">' +
    hall.scores.slice(0,5).map((e,i)=>
      `<tr><td>${i+1}.</td><td>${escapeHtml(e.name)}</td><td>${escapeHtml(e.faction)}</td>`+
      `<td>${e.score.toLocaleString()}</td><td>${e.result||''}</td></tr>`).join('') + '</table>';
}

function buildStartScreen(save, hall){
  const wrap = $('factions');
  let selKey = 'men';
  FACTIONS.forEach(f=>{
    const d = document.createElement('div');
    d.className = 'fcard' + (f.key===selKey ? ' sel' : '');
    d.innerHTML = `<span class="banner" style="background:${f.color}"></span>
      <h3 style="color:${f.color}">${f.name}</h3>
      <div class="lead">${f.leader}</div>
      <div class="perk">${f.perk}</div>`;
    d.onclick = ()=>{
      selKey = f.key;
      document.querySelectorAll('.fcard').forEach(x=>x.classList.remove('sel'));
      d.classList.add('sel');
    };
    wrap.appendChild(d);
  });
  if(hall && hall.lastName) $('playerName').value = hall.lastName;
  renderStartHall(hall);
  $('beginBtn').addEventListener('click', ()=>{
    const name = ($('playerName').value || '').trim().slice(0,20) || 'Wanderer';
    boot(()=>{ newGame(selKey); G.playerName = name; });
  });
  const cont = $('continueBtn');
  if(save && save.v===SAVE_VERSION && !save.over){
    cont.style.display = 'inline-block';
    cont.textContent = `Continue — ${save.playerName||'Wanderer'}, turn ${save.turn}, ${FACTIONS[save.playerFid].name}`;
    cont.addEventListener('click', ()=> boot(()=> deserialize(save)));
  }
  if(!serverAvailable){
    $('saveNote').textContent = 'Static hosting detected — saves and the Hall of Ages need "npm start".';
  }
}

function boot(makeGame){
  $('start').style.display = 'none';
  $('app').style.display = 'flex';
  initRender($('map'), $('minimap'));
  makeGame();
  bindInput();
  hooks.autosave = autosave;
  hooks.onEnd = onGameEnd;
  const p = G.factions[G.playerFid];
  if(!p.research && techAvailable(p).length && G.turn===1) p.research = 'agriculture';
  const home = G.cities.find(c=>c.fid===p.id) || G.units.find(u=>u.fid===p.id);
  if(home) centerOn(home.x, home.y);
  if(serverAvailable && G.turn===1) logEv('Progress autosaves to <b>data/</b> each turn.');
  if(G.turn===1) logEv('Tip: the gold button (bottom right) always shows your <b>next move</b>.');
  nextUnit();
  refresh();
  renderLog();
  requestDraw();
  loop();
}

const save = await probeServer();
const hall = await fetchHall();
buildStartScreen(save, hall);
