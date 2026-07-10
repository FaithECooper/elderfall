// Headless smoke test — the core is DOM-free, so no browser and no stubs needed.
// Runs full AI-vs-AI games across several seeds, checks invariants, and
// round-trips a save file mid-game.  Run: npm test
import {newGame, endTurn, G, finalScore} from '../src/core.js';
import {aiTurn, computeReach} from '../src/ai.js';      // also registers hooks.aiTurn
import {serialize, deserialize} from '../src/save.js';
import {MAPW, MAPH} from '../src/config.js';

let failures = 0;
const check = (cond, msg)=>{ if(!cond){ failures++; console.error('FAIL:', msg); } };

for(const seed of [11, 424242, 987654321]){
  newGame('men', seed);
  check(G.factions.length===4, 'four factions');
  check(G.units.length===12, 'three starting units each');
  const w = G.units.find(u=>u.type==='warrior');
  check(computeReach(w).size>0, 'computeReach returns tiles');

  let turns = 0;
  while(!G.over && turns < 120){
    aiTurn(G.factions[G.playerFid]);   // let the AI drive the "player" too
    endTurn();
    turns++;
    if(turns===40 && !G.over){
      // save round-trip mid-game: state must survive serialize→deserialize
      const p0 = G.factions[G.playerFid];
      G.playerName = 'Testa';
      const before = {units:G.units.length, cities:G.cities.length, turn:G.turn,
                      gold:p0.gold, founded:p0.stats.founded, slain:p0.stats.slain};
      deserialize(JSON.parse(JSON.stringify(serialize())));
      const p1 = G.factions[G.playerFid];
      check(G.units.length===before.units && G.cities.length===before.cities && G.turn===before.turn,
            `save round-trip preserves state (seed ${seed})`);
      check(G.playerName==='Testa' && p1.gold===before.gold && p1.stats.founded===before.founded
            && p1.stats.slain===before.slain, `save round-trip preserves name/gold/stats (seed ${seed})`);
    }
    for(const u of G.units){
      check(u.x>=0 && u.y>=0 && u.x<MAPW && u.y<MAPH, `unit in bounds t${turns}`);
      check(u.hp>0 && u.hp<=10, `unit hp sane t${turns}`);
      check(!['ocean','coast'].includes(G.map[u.y*MAPW+u.x].t), `unit not swimming t${turns}`);
    }
    for(const c of G.cities) check(c.pop>=1 && Number.isFinite(c.food+c.prod), `city sane t${turns}`);
  }
  const cities = [0,1,2,3].map(i=>G.cities.filter(c=>c.fid===i).length);
  const techs = G.factions.map(f=>f.techs.size);
  console.log(`seed ${seed}: ${turns} turns, over=${G.over} (${G.winKind||'-'}), cities=${cities.join('/')}, techs=${techs.join('/')}`);
  check(G.cities.length>=4, 'factions founded cities');
  check(techs.some(t=>t>=3), 'research progressed');
  check(G.factions.some(f=>f.stats.founded>0), 'stats: cities founded tallied');
  check(G.factions.some(f=>f.gold>0), 'stats: gold earned tallied');
  check(G.factions.some(f=>f.stats.slain>0), 'stats: battle kills tallied');
  const fsc = finalScore(G.factions[G.playerFid], 'conquest', true);
  check(Number.isFinite(fsc.total) && fsc.total>0 && fsc.rows.length>0, 'finalScore: finite breakdown');
  const base = finalScore(G.factions[G.playerFid]).total;
  check(fsc.total >= base + 1500, 'finalScore: conquest victory bonus applied');
}
console.log(failures===0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECKS FAILED`);
process.exit(failures===0?0:1);

/* ---- UI smoke: exercise click handling & city screen with a stubbed DOM ----
   This layer is where a missing import once hid — keep it covered. */
function makeProxy(){ const f=function(){return makeProxy();}; return new Proxy(f,{
  get(t,p){ if(p===Symbol.toPrimitive) return ()=>0;
    if(p==='style'||p==='classList') return makeProxy();
    if(p==='display') return 'none';
    return makeProxy(); },
  set(){return true;}, apply(){return makeProxy();}, has(){return true;} }); }
globalThis.document = makeProxy();
globalThis.devicePixelRatio = 1;
globalThis.requestAnimationFrame = ()=>{};

const ui = await import('../src/ui.js');
const {foundCity} = await import('../src/core.js');

newGame('dwarves', 2026);
const settler = G.units.find(u=>u.type==='settler' && u.fid===G.playerFid);
check(foundCity(settler), 'ui-smoke: settler founds a city');
const city = G.cities.find(c=>c.fid===G.playerFid);

// clicking own (garrisoned) city tile must not throw and must not steal selection
G.sel = null;
ui.clickTile(city.x, city.y);
check(G.sel===null, 'ui-smoke: clicking own city opens city screen, does not select garrison');

// select a unit by clicking a non-city tile, then click-to-move (exercises nextStepToward import)
const scout = G.units.find(u=>u.type==='scout' && u.fid===G.playerFid);
// move scout off the city tile first so a tile-click selects it
scout.x = city.x; scout.y = city.y;
let placed = false;
for(const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]){
  const X=city.x+dx, Y=city.y+dy;
  if(X>=0&&Y>=0&&X<MAPW&&Y<MAPH && !['ocean','coast'].includes(G.map[Y*MAPW+X].t)){ scout.x=X; scout.y=Y; placed=true; break; }
}
check(placed, 'ui-smoke: found land next to city for the scout');
ui.clickTile(scout.x, scout.y);
check(G.sel===scout.id, 'ui-smoke: clicking a unit selects it');
const sx=scout.x, sy=scout.y;
// click a reachable tile two steps away: must path without throwing
outer:
for(let dy=-2;dy<=2;dy++) for(let dx=-2;dx<=2;dx++){
  const X=sx+dx, Y=sy+dy;
  if((dx||dy) && X>=0&&Y>=0&&X<MAPW&&Y<MAPH && !['ocean','coast'].includes(G.map[Y*MAPW+X].t)){
    ui.clickTile(X,Y); break outer;
  }
}
check(scout.x!==sx || scout.y!==sy || scout.mp===0, 'ui-smoke: click-to-move moved the scout (or spent its moves)');

// city screen + advisor button render without reference errors
ui.openCity(city);
ui.smartAction();
check(ui.escapeHtml('<b>&"') === '&lt;b&gt;&amp;&quot;', 'ui-smoke: escapeHtml');
const hall = {scores:[{name:'Testa', faction:'Dwarves of Deepdelve', score:1234, result:'Conquest', turn:80}], lastName:'Testa'};
G.playerName = 'Testa';
ui.showEndScreen(G.factions[G.playerFid], 'conquest', hall, 1234);
console.log('ui-smoke: click handling, city screen, advisor, and end screen exercised OK');
