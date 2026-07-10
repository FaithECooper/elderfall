/* Core game state & rules: map gen, units, combat, cities, research, turns.
   DOM-free — runs headlessly. UI/AI attach via the hooks object. */
import {MAPW, MAPH, MAX_TURNS, TERRAIN, FACTIONS, UNITS, FLAVOR, BUILDINGS, TECHS} from './config.js';
import {srand, rnd, rint, hash2, fractal} from './rng.js';

export const hooks = {renderLog:null, onEnd:null, onNewTurn:null, aiTurn:null, autosave:null};

export let G = null;               // the whole game state
export const idx = (x,y)=> y*MAPW+x;
export const inB = (x,y)=> x>=0 && y>=0 && x<MAPW && y<MAPH;
export const tileAt = (x,y)=> G.map[idx(x,y)];
export const terr = (t)=> TERRAIN[t.t];
export const chd = (x1,y1,x2,y2)=> Math.max(Math.abs(x1-x2), Math.abs(y1-y2)); // chebyshev dist

export const DIRS8 = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];

export function genMap(seed){
  srand(seed);
  const map = new Array(MAPW*MAPH);
  const es = rint(1e6), ms = rint(1e6);
  for(let y=0;y<MAPH;y++) for(let x=0;x<MAPW;x++){
    // radial falloff → one big continent with ragged edges
    const nx = x/MAPW*2-1, ny = y/MAPH*2-1;
    const d = Math.sqrt(nx*nx*1.15 + ny*ny*1.35);
    let e = fractal(x,y,es) - d*0.42 + 0.12;
    const m = fractal(x,y,ms);
    const lat = Math.abs(ny); // 0 equator → 1 pole
    let t;
    if(e < 0.18) t = 'ocean';
    else if(e < 0.24) t = 'coast';
    else if(e > 0.62) t = 'mountain';
    else if(e > 0.52) t = 'hills';
    else if(lat > 0.82) t = 'snow';
    else if(m < 0.32 && lat < 0.45) t = 'desert';
    else if(m > 0.72 && e < 0.34) t = 'swamp';
    else if(m > 0.55) t = 'forest';
    else if(m > 0.42) t = 'grass';
    else t = 'plains';
    map[idx(x,y)] = {t, x, y, city:null};
  }
  return map;
}

export function landValue(map,x,y){ // how good a city spot is
  let v=0;
  for(const [dx,dy] of [[0,0],...DIRS8]){
    const X=x+dx, Y=y+dy;
    if(!inB(X,Y)) continue;
    const tt = TERRAIN[map[idx(X,Y)].t];
    v += tt.food*1.5 + tt.prod;
  }
  return v;
}

export function pickStarts(map){
  // candidate tiles: decent land, then greedy max-min-distance spread
  const cands=[];
  for(let y=2;y<MAPH-2;y++) for(let x=2;x<MAPW-2;x++){
    const t=map[idx(x,y)].t;
    if(t==='grass'||t==='plains') if(landValue(map,x,y)>=14) cands.push({x,y,v:landValue(map,x,y)});
  }
  cands.sort((a,b)=>b.v-a.v);
  const picks=[];
  for(const c of cands){
    if(picks.every(p=>chd(p.x,p.y,c.x,c.y)>=12)) picks.push(c);
    if(picks.length===4) break;
  }
  // fallback: relax distance if map was stingy
  let need = 4-picks.length, relax = 9;
  while(need>0 && relax>=4){
    for(const c of cands){
      if(picks.length===4) break;
      if(picks.every(p=>chd(p.x,p.y,c.x,c.y)>=relax)) picks.push(c);
    }
    need = 4-picks.length; relax -= 2;
  }
  return picks;
}

export function newGame(playerKey, seed){
  seed = seed || (Date.now() & 0x7fffffff);
  const map = genMap(seed);
  G = {
    seed, map, turn:1, over:false, winner:null,
    factions:[], units:[], cities:[], nextId:1,
    playerFid:0, log:[], sel:null, playerName:'Wanderer',
  };
  const starts = pickStarts(map);
  FACTIONS.forEach((fd,i)=>{
    const f = {
      id:i, key:fd.key, name:fd.name, adj:fd.adj, color:fd.color, dark:fd.dark,
      leader:fd.leader, isAI: fd.key!==playerKey, alive:true,
      techs:new Set(), research:null, beakers:0,
      explored:new Uint8Array(MAPW*MAPH), nameIdx:0, capital:null,
      gold:0, stats:{founded:0, conquered:0, lost:0, buildings:0, trained:0, slain:0, unitsLost:0},
    };
    G.factions.push(f);
    if(!f.isAI) G.playerFid = i;
    const s = starts[i] || {x:2+rint(MAPW-4), y:2+rint(MAPH-4)};
    spawnUnit(f.id,'settler',s.x,s.y);
    spawnUnit(f.id,'warrior',s.x,s.y);
    spawnUnit(f.id,'scout',s.x,s.y);
    reveal(f, s.x, s.y, 3);
  });
  logEv(`The Sundered Age begins. Lead the <b>${G.factions[G.playerFid].name}</b> to glory.`);
  return G;
}

export function reveal(f,x,y,r){
  for(let dy=-r;dy<=r;dy++) for(let dx=-r;dx<=r;dx++){
    const X=x+dx, Y=y+dy;
    if(inB(X,Y)) f.explored[idx(X,Y)] = 1;
  }
}

export function sightRange(u){
  const t = tileAt(u.x,u.y).t;
  let r = 2;
  if(t==='hills'||t==='mountain') r++;
  if(u.type==='scout' && G.factions[u.fid].key==='elves') r++;
  return r;
}

export function logEv(html){
  G.log.push({turn:G.turn, html});
  if(G.log.length>80) G.log.shift();
  if(hooks.renderLog) hooks.renderLog();
}

/* ---------------- units ---------------- */
export function unitDef(u){ return UNITS[u.type]; }
export function unitName(u){
  const f = G.factions[u.fid];
  return (FLAVOR[f.key] && FLAVOR[f.key][u.type]) || UNITS[u.type].name;
}
export function spawnUnit(fid, type, x, y, vet){
  const d = UNITS[type];
  const f = G.factions[fid];
  let atk = d.atk, def = d.def;
  if(f.key==='orcs' && d.atk>0 && !d.siege) atk += 1;
  if(vet){ atk += (d.atk>0?1:0); def += 1; }
  const u = {id:G.nextId++, fid, type, x, y, hp:10, mp:d.mp, atk, def,
             fortified:false, movedThisTurn:false, vet:!!vet};
  G.units.push(u);
  return u;
}
export function unitsAt(x,y){ return G.units.filter(u=>u.x===x && u.y===y); }
export function enemyUnitsAt(fid,x,y){ return G.units.filter(u=>u.x===x&&u.y===y&&u.fid!==fid); }
export function cityAt(x,y){ const t=tileAt(x,y); return t.city!=null ? G.cities.find(c=>c.id===t.city) : null; }
export function removeUnit(u){
  const i = G.units.indexOf(u);
  if(i>=0) G.units.splice(i,1);
  if(G.sel===u.id) G.sel=null;
}

export function moveCost(x,y){
  const tt = TERRAIN[tileAt(x,y).t];
  return tt.move; // 0 == water == impassable
}
export function passable(u,x,y){
  if(!inB(x,y)) return false;
  if(moveCost(x,y)===0) return false;
  return true;
}

// Try to move/attack one step. Returns true if something happened.
export function stepUnit(u, dx, dy){
  const X=u.x+dx, Y=u.y+dy;
  if(!passable(u,X,Y) || u.mp<=0) return false;
  const foes = enemyUnitsAt(u.fid, X, Y);
  const c = cityAt(X,Y);
  if(foes.length>0){
    if(u.atk<=0) return false;           // settlers can't attack
    battle(u, X, Y);
    u.mp = 0; u.movedThisTurn = true; u.fortified=false;
    return true;
  }
  if(c && c.fid!==u.fid){
    if(u.atk<=0) return false;
    captureCity(c, u.fid);
    // move in
    u.x=X; u.y=Y; u.mp=0; u.movedThisTurn=true; u.fortified=false;
    reveal(G.factions[u.fid], X, Y, sightRange(u));
    return true;
  }
  // plain move
  const cost = moveCost(X,Y);
  u.x=X; u.y=Y;
  u.mp = Math.max(0, u.mp - cost);
  u.movedThisTurn = true; u.fortified = false;
  reveal(G.factions[u.fid], X, Y, sightRange(u));
  return true;
}

/* ---------------- combat ---------------- */
export function defenderAt(x,y){
  const list = enemyUnitsAt(-1, x, y); // everyone; caller filters
  return list;
}
export function terrainDefMult(x,y,def){
  const t = tileAt(x,y).t;
  let m = TERRAIN[t].def;
  if(G.factions[def.fid].key==='elves' && t==='forest') m *= 1.5;
  const c = cityAt(x,y);
  if(c && c.fid===def.fid){
    m *= 1.5;
    if(c.buildings.has('walls')) m *= 2;
  }
  if(def.fortified) m *= 1.5;
  return m;
}
export function battle(att, X, Y){
  const foes = enemyUnitsAt(att.fid, X, Y);
  if(foes.length===0) return;
  // best defender
  let def = foes[0], best=-1;
  for(const f of foes){
    const p = f.def * terrainDefMult(X,Y,f) * (f.hp/10);
    if(p>best){ best=p; def=f; }
  }
  let aPow = att.atk;
  const c = cityAt(X,Y);
  if(att.type==='catapult' && c) aPow *= 2;
  let dPow = def.def * terrainDefMult(X,Y,def);
  aPow = Math.max(0.5, aPow); dPow = Math.max(0.5, dPow);
  // rounds
  let guard = 40;
  while(att.hp>0 && def.hp>0 && guard-->0){
    if(Math.random() < aPow/(aPow+dPow)) def.hp -= 3; else att.hp -= 3;
  }
  const an = unitName(att), dn = unitName(def);
  const af = G.factions[att.fid], df = G.factions[def.fid];
  if(def.hp<=0){
    removeUnit(def);
    af.stats.slain++; df.stats.unitsLost++;
    logEv(`<b>${af.adj} ${an}</b> slew a ${df.adj} ${dn} at (${X},${Y}).`);
    if(att.hp>0 && enemyUnitsAt(att.fid,X,Y).length===0 && !cityAt(X,Y)){
      // advance into the tile if melee (not catapult) and it's empty
      if(!unitDef(att).siege){ att.x=X; att.y=Y; reveal(af,X,Y,sightRange(att)); }
    }
  }
  if(att.hp<=0){
    removeUnit(att);
    df.stats.slain++; af.stats.unitsLost++;
    logEv(`<b>${df.adj} ${dn}</b> repelled a ${af.adj} ${an}.`);
  }
}

/* ---------------- cities ---------------- */
export function foundCity(u){
  if(u.type!=='settler') return false;
  const t = tileAt(u.x,u.y);
  if(t.city!=null) return false;
  const tt = TERRAIN[t.t];
  if(tt.water || t.t==='mountain') return false;
  // not adjacent to another city
  for(const c of G.cities) if(chd(c.x,c.y,u.x,u.y) < 3) return false;
  const f = G.factions[u.fid];
  const fd = FACTIONS[f.id];
  const name = fd.cityNames[f.nameIdx % fd.cityNames.length] + (f.nameIdx>=fd.cityNames.length? ' '+(1+Math.floor(f.nameIdx/fd.cityNames.length)) : '');
  f.nameIdx++;
  const c = {id:G.nextId++, fid:u.fid, name, x:u.x, y:u.y, pop:1, food:0, prod:0,
             build:{kind:'unit', key:'warrior'}, buildings:new Set(), isCapital:f.capital===null};
  if(f.capital===null) f.capital = c.id;
  G.cities.push(c);
  t.city = c.id;
  f.stats.founded++;
  removeUnit(u);
  reveal(f, c.x, c.y, 3);
  logEv(`<b>${name}</b> founded by the ${f.name}.`);
  return true;
}

export function captureCity(c, byFid){
  const oldF = G.factions[c.fid];
  const newF = G.factions[byFid];
  c.fid = byFid;
  newF.stats.conquered++;
  newF.gold += 25;                       // plunder
  oldF.stats.lost++;
  c.pop = Math.max(1, c.pop-1);
  c.buildings.delete('walls');
  c.build = {kind:'unit', key:'warrior'};
  c.food = 0; c.prod = 0;
  reveal(newF, c.x, c.y, 3);
  logEv(`<b style="color:${newF.color}">${c.name}</b> has fallen to the ${newF.name}!`);
  checkElimination(oldF);
  checkVictory();
}

export function checkElimination(f){
  if(!f.alive) return;
  const hasCity = G.cities.some(c=>c.fid===f.id);
  const hasSettler = G.units.some(u=>u.fid===f.id && u.type==='settler');
  if(!hasCity && !hasSettler){
    f.alive = false;
    G.units = G.units.filter(u=>u.fid!==f.id);
    logEv(`☠ The <b>${f.name}</b> have been destroyed.`);
  }
}

export function cityWorkedYields(c){
  // city works its own tile + best (pop) tiles within radius 2
  const f = G.factions[c.fid];
  const dwarf = f.key==='dwarves';
  const tiles=[];
  for(let dy=-2;dy<=2;dy++) for(let dx=-2;dx<=2;dx++){
    if(dx===0&&dy===0) continue;
    const X=c.x+dx, Y=c.y+dy;
    if(!inB(X,Y)) continue;
    const t=tileAt(X,Y), tt=TERRAIN[t.t];
    let fo=tt.food, pr=tt.prod;
    if(dwarf && (t.t==='hills'||t.t==='mountain')) pr+=1;
    tiles.push({fo,pr,score:fo*1.4+pr});
  }
  tiles.sort((a,b)=>b.score-a.score);
  // center tile minimums
  const ct = tileAt(c.x,c.y), ctt=TERRAIN[ct.t];
  let food = Math.max(2, ctt.food), prod = Math.max(1, ctt.prod + (dwarf&&(ct.t==='hills')?1:0));
  for(let i=0;i<Math.min(c.pop, tiles.length);i++){ food += tiles[i].fo; prod += tiles[i].pr; }
  if(c.buildings.has('granary')) food += 2;
  if(c.buildings.has('market')) prod += 2;
  let lore = 1 + Math.floor(c.pop/2);
  if(c.buildings.has('library')) lore += 2;
  return {food, prod, lore};
}
export function growthNeed(c){ return 15 + c.pop*10; }
export function buildCost(c){
  const b = c.build;
  if(!b) return Infinity;
  if(b.kind==='unit'){
    let cost = UNITS[b.key].cost;
    if(G.factions[c.fid].key==='orcs' && b.key==='warrior') cost = Math.round(cost*0.7);
    return cost;
  }
  return BUILDINGS[b.key].cost;
}
export function availableBuilds(c){
  const f = G.factions[c.fid];
  const out=[];
  for(const [k,d] of Object.entries(UNITS)){
    if(d.tech && !f.techs.has(d.tech)) continue;
    if(k==='settler' && c.pop<2) continue;
    out.push({kind:'unit', key:k});
  }
  for(const [k,d] of Object.entries(BUILDINGS)){
    if(d.tech && !f.techs.has(d.tech)) continue;
    if(c.buildings.has(k)) continue;
    out.push({kind:'bldg', key:k});
  }
  return out;
}

export function processCity(c){
  const f = G.factions[c.fid];
  const y = cityWorkedYields(c);
  // growth
  let surplus = y.food - c.pop*2;
  if(f.key==='men' && surplus>0) surplus = Math.ceil(surplus*1.25);
  c.food += surplus;
  if(c.food >= growthNeed(c)){ c.food -= growthNeed(c); c.pop++; if(c.fid===G.playerFid) logEv(`${c.name} grows to population <b>${c.pop}</b>.`); }
  if(c.food < 0){ c.food = 0; if(c.pop>1){ c.pop--; if(c.fid===G.playerFid) logEv(`Famine in ${c.name} — population falls.`); } }
  // production
  c.prod += Math.max(0, y.prod);
  const cost = buildCost(c);
  if(c.build && c.prod >= cost){
    c.prod -= cost;
    if(c.build.kind==='unit'){
      const vet = c.buildings.has('barracks');
      if(c.build.key==='settler') c.pop = Math.max(1, c.pop-1);
      const u = spawnUnit(c.fid, c.build.key, c.x, c.y, vet);
      f.stats.trained++;
      if(c.fid===G.playerFid) logEv(`${c.name} trained a <b>${unitName(u)}</b>.`);
    } else {
      c.buildings.add(c.build.key);
      f.stats.buildings++;
      const bd = BUILDINGS[c.build.key];
      if(c.fid===G.playerFid || bd.wonder) logEv(`${c.name} completed <b>${bd.name}</b>.`);
      if(bd.wonder){ endGame(f, 'wonder'); return; }
      c.build = null;
      // auto-pick next for AI happens in AI phase; player gets prompt state
    }
    if(c.build && c.build.kind==='unit' && c.build.key==='settler' && c.pop<2) c.build={kind:'unit',key:'warrior'};
  }
  // lore & gold
  f.beakers += y.lore;
  f.gold += Math.ceil(c.pop/2) + (c.buildings.has('market') ? 3 : 0);
}

/* ---------------- research ---------------- */
export function techAvailable(f){
  return Object.keys(TECHS).filter(k=>!f.techs.has(k) && TECHS[k].req.every(r=>f.techs.has(r)));
}
export function processResearch(f){
  if(!f.research){
    return; // player picks manually; AI picks in its phase
  }
  const t = TECHS[f.research];
  if(f.beakers >= t.cost){
    f.beakers -= t.cost;
    f.techs.add(f.research);
    if(f.id===G.playerFid) logEv(`Lore discovered: <b>${t.name}</b> — unlocks ${t.gives}.`);
    f.research = null;
  }
}

/* ---------------- turn flow ---------------- */
export function healPhase(f){
  for(const u of G.units){
    if(u.fid!==f.id) continue;
    if(!u.movedThisTurn && u.hp<10){
      const c = cityAt(u.x,u.y);
      u.hp = Math.min(10, u.hp + ((c && c.fid===f.id) ? 3 : 1));
    }
  }
}
export function resetMoves(f){
  for(const u of G.units){
    if(u.fid!==f.id) continue;
    u.mp = UNITS[u.type].mp;
    u.movedThisTurn = false;
  }
}
export function finalScore(f, winKind=null, won=false){
  const st = f.stats;
  const pop = G.cities.filter(c=>c.fid===f.id).reduce((a,c)=>a+c.pop,0);
  const rows = [
    ['Cities founded',      st.founded,    100],
    ['Cities conquered',    st.conquered,  150],
    ['Improvements built',  st.buildings,   50],
    ['Lore discovered',     f.techs.size,   75],
    ['People living',       pop,            25],
    ['Treasury (gold)',     f.gold,          1],
    ['Foes slain',          st.slain,       10],
  ];
  if(won){
    const bonus = {conquest:1500, wonder:1000, score:500}[winKind] || 0;
    rows.push(['Victory bonus', 1, bonus]);
    if(winKind==='conquest' || winKind==='wonder')
      rows.push(['Swiftness bonus', Math.max(0, MAX_TURNS - G.turn), 5]);
  }
  const total = rows.reduce((a,[,n,w])=>a + n*w, 0);
  return {rows, total};
}
export function score(f){ return finalScore(f).total; }
export function checkVictory(){
  if(G.over) return;
  const alive = G.factions.filter(f=>f.alive);
  if(alive.length===1){ endGame(alive[0], 'conquest'); return; }
  const p = G.factions[G.playerFid];
  if(!p.alive){ endGame(null, 'playerDead'); }
}
export function endGame(winner, kind){
  if(G.over) return;
  G.over = true; G.winner = winner ? winner.id : null; G.winKind = kind;
  if(hooks.onEnd) hooks.onEnd(winner, kind);
}

export function endTurn(){
  if(G.over) return;
  const player = G.factions[G.playerFid];
  // player's cities/research resolve first
  healPhase(player);
  for(const c of G.cities) if(c.fid===player.id) processCity(c);
  if(G.over) return;
  processResearch(player);
  // AI factions
  for(const f of G.factions){
    if(!f.isAI || !f.alive) continue;
    resetMoves(f);
    if(hooks.aiTurn) hooks.aiTurn(f);
    if(G.over) return;
    healPhase(f);
    for(const c of G.cities) if(c.fid===f.id) processCity(c);
    if(G.over) return;
    processResearch(f);
    checkElimination(f);
  }
  checkVictory();
  if(G.over) return;
  G.turn++;
  if(G.turn > MAX_TURNS){
    // score victory
    let best=null,bs=-1;
    for(const f of G.factions) if(f.alive){ const s=score(f); if(s>bs){bs=s;best=f;} }
    endGame(best,'score'); return;
  }
  resetMoves(player);
  G.sel = null;
  if(hooks.onNewTurn) hooks.onNewTurn();
  if(hooks.autosave) hooks.autosave();
}

export function setG(g){ G = g; }
