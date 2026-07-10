/* UI: top bar, unit panel, city & tech modals, event log, mouse/keyboard input.
   Registers itself with the core via hooks. */
import {MAX_TURNS, TERRAIN, UNITS, BUILDINGS, TECHS, FLAVOR, TS, MAPW, MAPH} from './config.js';
import {G, hooks, idx, inB, tileAt, chd, unitsAt, enemyUnitsAt, cityAt, unitName, moveCost,
        stepUnit, foundCity, cityWorkedYields, growthNeed, buildCost, availableBuilds,
        techAvailable, endTurn, score, finalScore, logEv, sightRange} from './core.js';
import {cam, cv, view, requestDraw, centerOn, sizeCanvas} from './render.js';
import {computeReach, nextStepToward} from './ai.js';

export const $ = (id)=>document.getElementById(id);

export function renderLog(){
  const el = $('log'); if(!el || !el.replaceChildren) return;
  el.innerHTML = G.log.slice(-40).map(e=>`<div class="ev"><span style="color:#6b7686">T${e.turn}</span> ${e.html}</div>`).join('');
  el.scrollTop = el.scrollHeight;
}
function updateTopbar(){
  const f = G.factions[G.playerFid];
  $('turnLbl').textContent = `Turn ${G.turn} / ${MAX_TURNS}`;
  $('pName').textContent = f.name;
  $('pBanner').style.background = f.color;
  $('scoreLbl').textContent = `Score ${score(f).toLocaleString()} · 💰 ${f.gold} · Cities ${G.cities.filter(c=>c.fid===f.id).length} · Lore/turn ${loreRate(f)}`;
  const btn = $('researchBtn'), fill=$('researchFill');
  if(f.research){
    const t=TECHS[f.research];
    btn.textContent = `${t.name} (${Math.min(f.beakers,t.cost)}/${t.cost})`;
    fill.style.width = Math.min(100, f.beakers/t.cost*100)+'%';
  } else {
    btn.textContent = techAvailable(f).length? '⚠ Choose research' : 'All lore known';
    fill.style.width = '0%';
  }
}
function loreRate(f){
  let r=0; for(const c of G.cities) if(c.fid===f.id) r+=cityWorkedYields(c).lore;
  return r;
}
function selectedUnit(){ return G.sel!=null ? G.units.find(u=>u.id===G.sel) : null; }

function updateUnitPanel(){
  const u = selectedUnit();
  const el = $('unitPanel');
  if(!u || u.fid!==G.playerFid){ el.style.display='none'; return; }
  el.style.display='flex';
  const t = tileAt(u.x,u.y);
  $('upName').textContent = `${unitName(u)}${u.vet?' ★':''}`;
  $('upStats').textContent =
    `ATK ${u.atk} · DEF ${u.def} · HP ${u.hp}/10 · Moves ${u.mp}/${UNITS[u.type].mp} · ${TERRAIN[t.t].name}`;
  const hint = $('upHint');
  if(hint){
    if(u.type==='settler'){
      const blockedByCity = G.cities.some(cc=>chd(cc.x,cc.y,u.x,u.y) < 3);
      const badGround = TERRAIN[t.t].water || t.t==='mountain' || t.city!=null;
      hint.textContent = (!blockedByCity && !badGround)
        ? '✦ Good ground — press B (or the button) to found a city here.'
        : '✦ Move to open ground at least 3 tiles from any city, then press B.';
    } else if(u.type==='scout'){
      hint.textContent = '✦ Explore! Gold-tinted tiles are in reach — click one to move.';
    } else if(u.mp>0){
      hint.textContent = '✦ Click a gold-tinted tile to move, an adjacent enemy to attack, or F to fortify.';
    } else hint.textContent = '';
  }
  const acts = $('upActions');
  acts.innerHTML='';
  const mk=(label,fn,dis)=>{ const b=document.createElement('button'); b.textContent=label; b.disabled=!!dis; b.onclick=fn; acts.appendChild(b); return b; };
  if(u.type==='settler') mk('Found City (B)', ()=>{ doFound(); });
  mk('Fortify (F)', ()=>{ u.fortified=true; u.mp=0; nextUnit(); refresh(); });
  mk('Skip (Space)', ()=>{ u.mp=0; nextUnit(); refresh(); });
  mk('Next (N)', ()=>{ nextUnit(); refresh(); });
}
function doFound(){
  const u=selectedUnit();
  if(!u || u.type!=='settler') return;
  if(!foundCity(u)){ logEv('Cannot found a city here (too close to another city, or bad ground).'); }
  else { G.sel=null; view.reachSet=null; }
  refresh();
}
export function nextUnit(){
  const mine = G.units.filter(u=>u.fid===G.playerFid && u.mp>0 && !u.fortified);
  if(mine.length===0){ G.sel=null; view.reachSet=null; return; }
  const curIdx = mine.findIndex(u=>u.id===G.sel);
  const u = mine[(curIdx+1) % mine.length];
  G.sel = u.id;
  view.reachSet = computeReach(u);
  centerOn(u.x,u.y,true);
}
export function refresh(){ requestDraw(); updateTopbar(); updateUnitPanel(); updateActionButton(); }

/* --- next-move advisor: what still needs a decision this turn? --- */
function pendingAction(){
  const p = G.factions[G.playerFid];
  const idleCity = G.cities.find(c=>c.fid===p.id && !c.build);
  if(idleCity) return {kind:'city', city:idleCity, label:`🏛 ${idleCity.name}: choose production`};
  if(!p.research && techAvailable(p).length) return {kind:'tech', label:'📜 Choose research'};
  const idle = G.units.filter(u=>u.fid===p.id && u.mp>0 && !u.fortified);
  if(idle.length) return {kind:'unit', unit:idle[0], count:idle.length,
    label:`⚔ Unit needs orders${idle.length>1?` (${idle.length})`:''}`};
  return null;
}
function updateActionButton(){
  const btn = $('endTurnBtn'); if(!btn || !btn.classList) return;
  if(G.over) return;
  const act = pendingAction();
  if(act){
    btn.textContent = act.label;
    btn.classList.remove('pulse');
  } else {
    btn.textContent = 'End Turn ⏎';
    btn.classList.add('pulse');
  }
}
export function smartAction(){
  if(G.over) return;
  const act = pendingAction();
  if(!act){ tryEndTurn(); return; }
  if(act.kind==='city'){ openCity(act.city); }
  else if(act.kind==='tech'){ openTech(); }
  else if(act.kind==='unit'){
    G.sel = act.unit.id;
    view.reachSet = computeReach(act.unit);
    centerOn(act.unit.x, act.unit.y, true);
    refresh();
  }
}

/* --- city modal --- */
let openCityId = null;
export function openCity(c){
  openCityId = c.id;
  renderCityModal();
  $('cityModal').style.display='flex';
}
function renderCityModal(){
  const c = G.cities.find(x=>x.id===openCityId);
  if(!c) return;
  const f = G.factions[c.fid];
  const y = cityWorkedYields(c);
  $('cityTitle').textContent = `${c.isCapital?'♔ ':''}${c.name} — pop ${c.pop}`;
  $('cityYields').innerHTML =
    `<span>🌾 Food <b>${y.food}</b> (need ${c.pop*2})</span><span>⚒ Production <b>${y.prod}</b></span><span>📜 Lore <b>${y.lore}</b></span>`;
  $('growFill').style.width = Math.min(100, c.food/growthNeed(c)*100)+'%';
  const cost = buildCost(c);
  const perTurn = Math.max(1, y.prod);
  $('prodLbl').textContent = c.build
    ? `${c.build.kind==='unit'? flavorName(c) : BUILDINGS[c.build.key].name} (${c.prod}/${cost} — ${Math.max(1,Math.ceil((cost-c.prod)/perTurn))} turns)`
    : '⚠ nothing — choose below';
  $('prodFill').style.width = c.build? Math.min(100, c.prod/cost*100)+'%' : '0%';

  const avail = availableBuilds(c);
  const canBuild = (kind,key)=>avail.some(b=>b.kind===kind&&b.key===key);
  const list = $('buildList'); list.innerHTML='';
  const header = (txt)=>{ const h=document.createElement('div'); h.className='buildHeader'; h.textContent=txt; list.appendChild(h); };
  const addBtn = (kind, key)=>{
    const isUnit = kind==='unit';
    const d = isUnit ? UNITS[key] : BUILDINGS[key];
    const unlocked = canBuild(kind,key);
    const already = !isUnit && c.buildings.has(key);
    if(already) return;                               // built — shown in the Built line below
    if(!unlocked && !d.tech) return;                  // e.g. settler needs pop 2
    const btn=document.createElement('button');
    const nm = isUnit ? (FLAVOR[f.key][key]||d.name) : d.name;
    const extra = isUnit ? `⚔${d.atk} 🛡${d.def} ➤${d.mp}` : d.desc;
    if(unlocked){
      const cst = isUnit ? d.cost : d.cost;
      btn.innerHTML = `<span>${nm}<small style="display:block;color:var(--dim)">${extra}</small></span>`
        + `<span class="cost">${cst}⚒<small style="display:block">~${Math.max(1,Math.ceil(cst/perTurn))}t</small></span>`;
      if(c.build && c.build.kind===kind && c.build.key===key) btn.classList.add('sel');
      btn.onclick=()=>{ c.build={kind,key}; renderCityModal(); refresh(); };
    } else {
      // visible but locked — shows the player what future lore unlocks
      btn.classList.add('locked');
      btn.disabled = true;
      btn.innerHTML = `<span>🔒 ${nm}<small style="display:block">Requires ${TECHS[d.tech].name}</small></span>`
        + `<span class="cost">${d.cost}⚒</span>`;
    }
    list.appendChild(btn);
  };
  header('⚔ Troops');
  for(const key of Object.keys(UNITS)){
    if(key==='settler' && c.pop<2 && !canBuild('unit','settler')){
      const b=document.createElement('button'); b.classList.add('locked'); b.disabled=true;
      b.innerHTML = `<span>🔒 ${FLAVOR[f.key].settler||'Settler'}<small style="display:block">City must reach pop 2</small></span><span class="cost">${UNITS.settler.cost}⚒</span>`;
      list.appendChild(b); continue;
    }
    addBtn('unit', key);
  }
  header('🏛 City improvements');
  for(const key of Object.keys(BUILDINGS)) addBtn('bldg', key);

  // garrison — select troops stationed here without leaving the screen
  const gWrap = $('cityGarrison'); gWrap.innerHTML='';
  const garrison = unitsAt(c.x,c.y).filter(u=>u.fid===c.fid);
  if(garrison.length){
    const h=document.createElement('div'); h.className='buildHeader'; h.textContent='🛡 Garrison'; gWrap.appendChild(h);
    for(const u of garrison){
      const b=document.createElement('button');
      b.innerHTML = `${unitName(u)}${u.vet?' ★':''} <small style="color:var(--dim)">HP ${u.hp}/10 · Moves ${u.mp}</small>`;
      b.onclick=()=>{ G.sel=u.id; view.reachSet=computeReach(u); $('cityModal').style.display='none'; refresh(); };
      gWrap.appendChild(b);
    }
  }
  $('cityBuildings').textContent = c.buildings.size
    ? 'Built: ' + [...c.buildings].map(k=>BUILDINGS[k].name).join(', ')
    : 'No improvements built yet.';
}
function flavorName(c){
  const k=c.build.key;
  return (FLAVOR[G.factions[c.fid].key][k]||UNITS[k].name);
}

/* --- tech modal --- */
export function openTech(){
  const f=G.factions[G.playerFid];
  const wrap=$('techList'); wrap.innerHTML='';
  for(const tier of [1,2,3]){
    const div=document.createElement('div'); div.className='techTier';
    div.innerHTML=`<h3>Tier ${tier}</h3>`;
    const grid=document.createElement('div'); grid.className='techGrid';
    for(const [k,t] of Object.entries(TECHS)){
      if(t.tier!==tier) continue;
      const b=document.createElement('button');
      const ok = t.req.every(r=>f.techs.has(r));
      b.innerHTML=`${t.name} <small>${t.cost} lore — ${t.gives}${t.req.length? ' · needs '+t.req.map(r=>TECHS[r].name).join(', '):''}</small>`;
      if(f.techs.has(k)) b.classList.add('done');
      else if(f.research===k) b.classList.add('cur');
      else if(!ok) b.classList.add('locked');
      b.disabled = f.techs.has(k) || !ok;
      b.onclick=()=>{ f.research=k; $('techModal').style.display='none'; refresh(); };
      grid.appendChild(b);
    }
    div.appendChild(grid); wrap.appendChild(div);
  }
  $('techModal').style.display='flex';
}

/* --- end screen --- */
export function showEndScreen(winner, kind, hall, myScore){
  const p = G.factions[G.playerFid];
  const won = winner && winner.id===p.id;
  $('endTitle').textContent = won ? '⚜ VICTORY ⚜' : (kind==='playerDead' ? 'Your realm has fallen' : 'Defeat');
  const kinds={conquest:'by conquest — every rival banner lies in the dust',
               wonder:'by completing the Beacon of the Ages',
               score:'on points as the Age closes',
               playerDead:''};
  $('endMsg').innerHTML = winner
    ? `<b style="color:${winner.color}">${winner.name}</b> win ${kinds[kind]||''} on turn ${G.turn}.`
    : `The ${p.name} were driven from the world on turn ${G.turn}.`;

  // --- final tally for the player ---
  const fs = finalScore(p, kind, won);
  const rows = fs.rows
    .filter(([,n])=>n>0)
    .map(([label,n,w])=>`<tr><td>${label}</td><td>${n} × ${w}</td><td>${(n*w).toLocaleString()}</td></tr>`)
    .join('');
  $('scoreBreakdown').innerHTML = `
    <h3>${G.playerName||'Wanderer'} of the ${p.name}</h3>
    <table class="tally">${rows}
      <tr class="total"><td>Final score</td><td></td><td>${fs.total.toLocaleString()}</td></tr>
    </table>`;

  // --- Hall of Ages ---
  const hallEl = $('hallEnd');
  if(hall && hall.scores && hall.scores.length){
    let marked = false;
    hallEl.innerHTML = '<h3>🏆 Hall of Ages</h3><table class="tally hall">' +
      hall.scores.map((e,i)=>{
        const isNew = !marked && myScore!=null && e.score===myScore && e.name===(G.playerName||'Wanderer');
        if(isNew) marked = true;
        return `<tr class="${isNew?'newScore':''}"><td>${i+1}.</td><td>${escapeHtml(e.name)}</td>`+
               `<td>${escapeHtml(e.faction)}</td><td>${e.score.toLocaleString()}</td><td>${e.result||''}</td></tr>`;
      }).join('') + '</table>' +
      (marked && hall.scores.findIndex(e=>e.score===myScore)===0 ? '<div class="newBest">★ NEW BEST SCORE ★</div>' : '');
  } else {
    hallEl.innerHTML = '<div style="color:var(--dim)">Run with <b>npm start</b> to keep a Hall of Ages between games.</div>';
  }
  $('endScreen').style.display='flex';
}
export function escapeHtml(s){ return String(s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

function onNewTurn(){
  const p=G.factions[G.playerFid];
  // prompt: cities with nothing to build
  const idle = G.cities.find(c=>c.fid===p.id && !c.build);
  refresh();
  if(idle){ openCity(idle); return; }
  if(!p.research && techAvailable(p).length) { openTech(); return; }
  nextUnit();
  refresh();
}

export function tryEndTurn(){
  if(G.over) return;
  const p=G.factions[G.playerFid];
  const idle = G.cities.find(c=>c.fid===p.id && !c.build);
  if(idle){ openCity(idle); logEv(`${idle.name} needs a build order.`); return; }
  if(!p.research && techAvailable(p).length){ openTech(); return; }
  endTurn();
  refresh();
}

/* ---------------- input ---------------- */
function screenToTile(e){
  const r=cv.getBoundingClientRect();
  const s=TS*cam.zoom;
  const x=Math.floor((e.clientX-r.left+cam.x)/s);
  const y=Math.floor((e.clientY-r.top+cam.y)/s);
  return inB(x,y)? {x,y} : null;
}

export function clickTile(x,y){
  const p=G.factions[G.playerFid];
  if(!p.explored[idx(x,y)]) { G.sel=null; view.reachSet=null; refresh(); return; }
  const u=selectedUnit();
  const myUnitsHere = unitsAt(x,y).filter(v=>v.fid===p.id);
  const c=cityAt(x,y);
  if(u && u.fid===p.id && !(u.x===x&&u.y===y)){
    // move / attack toward clicked tile
    const foes = enemyUnitsAt(p.id,x,y);
    const adj = chd(u.x,u.y,x,y)===1;
    if(adj && (foes.length>0 || (c&&c.fid!==p.id))){
      stepUnit(u, x-u.x, y-u.y);
    } else if(moveCost(x,y)>0){
      let guard=12;
      while(u.mp>0 && !(u.x===x&&u.y===y) && guard-->0){
        const st=nextStepToward(u,x,y);
        if(!st) break;
        // don't blunder into enemies on pathing — stop next to them
        const X=u.x+st[0],Y=u.y+st[1];
        if(enemyUnitsAt(p.id,X,Y).length>0 || (cityAt(X,Y)&&cityAt(X,Y).fid!==p.id)) break;
        if(!stepUnit(u,st[0],st[1])) break;
      }
    }
    if(G.units.includes(u) && u.mp>0) view.reachSet=computeReach(u); else { if(u.mp<=0) nextUnit(); }
    refresh();
    return;
  }
  // select something on the tile — YOUR CITY ALWAYS OPENS FIRST,
  // even when garrisoned (troops are selectable from inside the city screen)
  if(c && c.fid===p.id){
    openCity(c);
  } else if(myUnitsHere.length>0){
    // cycle through stack
    const cur = myUnitsHere.findIndex(v=>v.id===G.sel);
    const nu = myUnitsHere[(cur+1)%myUnitsHere.length];
    G.sel=nu.id; view.reachSet=computeReach(nu);
  } else { G.sel=null; view.reachSet=null; }
  refresh();
}

export function bindInput(){
  let dragging=false, moved=false, lx=0, ly=0;
  cv.addEventListener('mousedown', e=>{ dragging=true; moved=false; lx=e.clientX; ly=e.clientY; cv.classList.add('dragging'); });
  window.addEventListener('mousemove', e=>{
    if(dragging){
      const dx=e.clientX-lx, dy=e.clientY-ly;
      if(Math.abs(dx)+Math.abs(dy)>3) moved=true;
      cam.x-=dx; cam.y-=dy; lx=e.clientX; ly=e.clientY; requestDraw();
    } else {
      const t=screenToTile(e);
      showTip(e,t);
    }
  });
  window.addEventListener('mouseup', e=>{
    if(dragging && !moved){
      const t=screenToTile(e);
      if(t) clickTile(t.x,t.y);
    }
    dragging=false; cv.classList.remove('dragging');
  });
  cv.addEventListener('contextmenu', e=>{ e.preventDefault(); G.sel=null; view.reachSet=null; refresh(); });
  cv.addEventListener('wheel', e=>{
    e.preventDefault();
    const old=cam.zoom;
    cam.zoom = Math.max(0.45, Math.min(2.2, cam.zoom * (e.deltaY<0?1.15:0.87)));
    const r=cv.getBoundingClientRect();
    const mx=e.clientX-r.left, my=e.clientY-r.top;
    cam.x = (cam.x+mx)*cam.zoom/old - mx;
    cam.y = (cam.y+my)*cam.zoom/old - my;
    requestDraw();
  }, {passive:false});
  $('minimap').addEventListener('mousedown', e=>{
    const r=$('minimap').getBoundingClientRect();
    const x=Math.floor((e.clientX-r.left)/r.width*MAPW);
    const y=Math.floor((e.clientY-r.top)/r.height*MAPH);
    centerOn(x,y); requestDraw();
  });
  window.addEventListener('keydown', e=>{
    if(!G || G.over) return;
    if(e.target.tagName==='INPUT'||e.target.tagName==='SELECT') return;
    const k=e.key.toLowerCase();
    const anyModal = ['cityModal','techModal','helpModal'].some(id=>$(id).style.display==='flex');
    if(k==='escape'){ ['cityModal','techModal','helpModal'].forEach(id=>$(id).style.display='none'); refresh(); return; }
    if(anyModal) return;
    const u=selectedUnit();
    const dirs={arrowup:[0,-1],w:[0,-1],arrowdown:[0,1],s:[0,1],arrowleft:[-1,0],a:[-1,0],arrowright:[1,0],d:[1,0]};
    if(dirs[k]){
      e.preventDefault();
      if(u && u.fid===G.playerFid && u.mp>0){
        stepUnit(u,dirs[k][0],dirs[k][1]);
        if(G.units.includes(u)){ view.reachSet = u.mp>0? computeReach(u):null; if(u.mp<=0) nextUnit(); }
        refresh();
      } else {
        cam.x+=dirs[k][0]*80; cam.y+=dirs[k][1]*80; requestDraw();
      }
      return;
    }
    if(k==='enter'){ e.preventDefault(); tryEndTurn(); }
    else if(k===' '){ e.preventDefault(); if(u){u.mp=0; nextUnit(); refresh();} }
    else if(k==='f'){ if(u){u.fortified=true; u.mp=0; nextUnit(); refresh();} }
    else if(k==='b'){ doFound(); }
    else if(k==='n'){ nextUnit(); refresh(); }
    else if(k==='h'){ $('helpModal').style.display='flex'; }
    else if(k==='m'){ const w=$('minimapWrap'); w.style.display = w.style.display==='none'?'block':'none'; }
    else if(k==='l'){ const w=$('log'); w.style.display = w.style.display==='none'?'block':'none'; }
  });
  $('endTurnBtn').addEventListener('click', smartAction);
  $('researchBtn').addEventListener('click', openTech);
  $('helpBtn').addEventListener('click', ()=>$('helpModal').style.display='flex');
  $('cityClose').addEventListener('click', ()=>{ $('cityModal').style.display='none'; refresh(); });
  $('techClose').addEventListener('click', ()=>{ $('techModal').style.display='none'; refresh(); });
  $('helpClose').addEventListener('click', ()=>$('helpModal').style.display='none');
  window.addEventListener('resize', sizeCanvas);
}
function showTip(e,t){
  const tip=$('tileTip');
  if(!t || !G){ tip.style.display='none'; return; }
  const p=G.factions[G.playerFid];
  if(!p.explored[idx(t.x,t.y)]){ tip.style.display='none'; return; }
  const tt=TERRAIN[tileAt(t.x,t.y).t];
  const c=cityAt(t.x,t.y);
  let txt=`${tt.name} · 🌾${tt.food} ⚒${tt.prod}`;
  if(c) txt = `${c.name} (${G.factions[c.fid].adj}) — ${txt}`;
  tip.textContent=txt;
  tip.style.display='block';
  tip.style.left=(e.clientX+14)+'px';
  tip.style.top=(e.clientY+10)+'px';
}


hooks.renderLog = renderLog;

hooks.onNewTurn = onNewTurn;
