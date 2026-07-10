/* AI: pathfinding, research priorities, build orders, settling, war.
   DOM-free. Registers itself with the core via hooks.aiTurn. */
import {MAPW, MAPH, TERRAIN, UNITS} from './config.js';
import {G, hooks, idx, inB, tileAt, chd, DIRS8, moveCost, stepUnit, foundCity,
        unitsAt, enemyUnitsAt, cityAt, landValue, techAvailable, availableBuilds} from './core.js';

// Returns next step [dx,dy] toward target, or null.
export function nextStepToward(u, tx, ty){
  if(u.x===tx && u.y===ty) return null;
  const dist = new Int16Array(MAPW*MAPH).fill(-1);
  const q=[[tx,ty]]; dist[idx(tx,ty)]=0;
  // BFS backwards from target so we can read the gradient at the unit
  let qi=0;
  while(qi<q.length){
    const [x,y]=q[qi++];
    const d=dist[idx(x,y)];
    if(d>60) break;
    for(const [dx,dy] of DIRS8){
      const X=x+dx, Y=y+dy;
      if(!inB(X,Y) || dist[idx(X,Y)]!==-1) continue;
      if(moveCost(X,Y)===0 && !(X===u.x&&Y===u.y)) continue;
      dist[idx(X,Y)]=d+1;
      q.push([X,Y]);
    }
  }
  let best=null, bd=dist[idx(u.x,u.y)];
  if(bd===-1) return null; // unreachable
  const dirs = DIRS8.slice().sort(()=>Math.random()-0.5);
  for(const [dx,dy] of dirs){
    const X=u.x+dx, Y=u.y+dy;
    if(!inB(X,Y) || moveCost(X,Y)===0) continue;
    const d=dist[idx(X,Y)];
    if(d!==-1 && d<bd){ bd=d; best=[dx,dy]; }
  }
  return best;
}

/* ---------------- AI ---------------- */
export function aiPickResearch(f){
  if(f.research) return;
  const av = techAvailable(f);
  if(av.length===0) return;
  // mild priorities per faction
  const prio = {orcs:['archery','riding','steel'], dwarves:['masonry','engineering','steel'],
                elves:['archery','writing','legends'], men:['agriculture','writing','trade']}[f.key]||[];
  for(const p of prio) if(av.includes(p)){ f.research=p; return; }
  f.research = av[Math.floor(Math.random()*av.length)];
}

export function aiChooseBuild(f, c){
  const my = G.cities.filter(x=>x.fid===f.id);
  const myUnits = G.units.filter(u=>u.fid===f.id);
  const mil = myUnits.filter(u=>u.atk>0);
  const settlers = myUnits.filter(u=>u.type==='settler');
  const av = availableBuilds(c);
  const has = (kind,key)=>av.some(b=>b.kind===kind&&b.key===key);
  // wonder rush if available
  if(has('bldg','beacon') && c.pop>=4) return {kind:'bldg', key:'beacon'};
  if(mil.length < my.length*2 || Math.random()<0.35){
    const order=['champion','sword','rider','catapult','archer','warrior'];
    for(const k of order) if(has('unit',k)) return {kind:'unit',key:k};
  }
  if(my.length<5 && settlers.length===0 && c.pop>=2 && has('unit','settler') && Math.random()<0.7)
    return {kind:'unit', key:'settler'};
  const bOrder=['granary','walls','library','barracks','market'];
  for(const k of bOrder) if(has('bldg',k)) return {kind:'bldg',key:k};
  const order=['sword','rider','archer','warrior'];
  for(const k of order) if(has('unit',k)) return {kind:'unit',key:k};
  return {kind:'unit', key:'warrior'};
}

export function aiBestCitySpot(f, u){
  let best=null, bv=-1;
  const r=7;
  for(let dy=-r;dy<=r;dy++) for(let dx=-r;dx<=r;dx++){
    const X=u.x+dx, Y=u.y+dy;
    if(!inB(X,Y)) continue;
    const t=tileAt(X,Y), tt=TERRAIN[t.t];
    if(tt.water || t.t==='mountain' || t.city!=null) continue;
    if(G.cities.some(c=>chd(c.x,c.y,X,Y)<3)) continue;
    const v = landValue(G.map,X,Y) - chd(u.x,u.y,X,Y)*0.8;
    if(v>bv){ bv=v; best={x:X,y:Y}; }
  }
  return best;
}

export function aiTurn(f){
  aiPickResearch(f);
  // ensure all cities are building something
  for(const c of G.cities) if(c.fid===f.id && !c.build) c.build = aiChooseBuild(f,c);
  // occasionally reconsider
  for(const c of G.cities) if(c.fid===f.id && c.prod===0 && Math.random()<0.4) c.build = aiChooseBuild(f,c);

  const myCities = G.cities.filter(c=>c.fid===f.id);
  const foeCities = G.cities.filter(c=>c.fid!==f.id && G.factions[c.fid].alive);
  const foeUnits = G.units.filter(u=>u.fid!==f.id && G.factions[u.fid].alive);

  const units = G.units.filter(u=>u.fid===f.id);
  for(const u of units){
    if(G.units.indexOf(u)===-1) continue; // died mid-loop
    let guard=8;
    while(u.mp>0 && guard-->0){
      if(u.type==='settler'){
        const spot = aiBestCitySpot(f,u);
        if(spot && spot.x===u.x && spot.y===u.y){ foundCity(u); break; }
        if(!spot){ // wander
          const [dx,dy]=DIRS8[Math.floor(Math.random()*8)];
          if(!stepUnit(u,dx,dy)) u.mp=0;
          continue;
        }
        const st = nextStepToward(u, spot.x, spot.y);
        if(!st){ u.mp=0; break; }
        if(!stepUnit(u, st[0], st[1])){ u.mp=0; }
        continue;
      }
      if(u.type==='scout'){
        // wander toward unexplored-ish: random walk
        const [dx,dy]=DIRS8[Math.floor(Math.random()*8)];
        if(!stepUnit(u,dx,dy)) u.mp=0;
        continue;
      }
      // military: defenders stay, attackers hunt
      const home = myCities.find(c=>c.x===u.x && c.y===u.y);
      const defendersHere = home ? unitsAt(u.x,u.y).filter(x=>x.fid===f.id && x.atk>0).length : 0;
      if(home && defendersHere<=1){ u.fortified=true; u.mp=0; break; } // garrison holds
      // pick target: nearest enemy city, else nearest enemy unit
      let tgt=null, td=1e9;
      for(const c of foeCities){ const d=chd(u.x,u.y,c.x,c.y); if(d<td){td=d;tgt={x:c.x,y:c.y};} }
      if(!tgt) for(const e of foeUnits){ const d=chd(u.x,u.y,e.x,e.y); if(d<td){td=d;tgt={x:e.x,y:e.y};} }
      if(!tgt){ u.fortified=true; u.mp=0; break; }
      // adjacent enemy? strike
      let struck=false;
      for(const [dx,dy] of DIRS8){
        const X=u.x+dx,Y=u.y+dy;
        if(!inB(X,Y)) continue;
        const foes=enemyUnitsAt(f.id,X,Y);
        const fc=cityAt(X,Y);
        if(foes.length>0 || (fc && fc.fid!==f.id && foes.length===0)){
          if(foes.length>0 && u.hp>=5){ stepUnit(u,dx,dy); struck=true; break; }
          if(fc && fc.fid!==f.id && enemyUnitsAt(f.id,X,Y).length===0){ stepUnit(u,dx,dy); struck=true; break; }
        }
      }
      if(struck) break;
      if(u.hp<5){ // retreat home-ish
        if(myCities.length){
          let hc=myCities[0], hd=1e9;
          for(const c of myCities){ const d=chd(u.x,u.y,c.x,c.y); if(d<hd){hd=d;hc=c;} }
          const st=nextStepToward(u,hc.x,hc.y);
          if(!st || !stepUnit(u,st[0],st[1])){ u.mp=0; }
        } else u.mp=0;
        continue;
      }
      const st = nextStepToward(u, tgt.x, tgt.y);
      if(!st || !stepUnit(u, st[0], st[1])){ u.mp=0; }
    }
  }
}


// computeReach lives here with the other movement math (used by the UI for highlights)
export function computeReach(u){
  const cost = new Float32Array(MAPW*MAPH).fill(Infinity);
  cost[idx(u.x,u.y)] = 0;
  const q=[[u.x,u.y,0]];
  const out = new Set();
  while(q.length){
    q.sort((a,b)=>a[2]-b[2]);
    const [x,y,c0]=q.shift();
    if(c0>cost[idx(x,y)]) continue;
    for(const [dx,dy] of DIRS8){
      const X=x+dx,Y=y+dy;
      if(!inB(X,Y)) continue;
      const mc=moveCost(X,Y);
      if(mc===0) continue;
      if(c0>=u.mp) continue;
      const nc=c0+mc;
      const effective=Math.min(nc, u.mp);
      if(effective < cost[idx(X,Y)]){
        cost[idx(X,Y)]=effective;
        out.add(idx(X,Y));
        if(effective<u.mp) q.push([X,Y,effective]);
      }
    }
  }
  return out;
}

hooks.aiTurn = aiTurn;
