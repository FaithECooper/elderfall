/* Rendering: canvas map, fog compositing, cities, units, minimap, camera. */
import {MAPW, MAPH, TS, TERRAIN, UNITS} from './config.js';
import {G, idx, inB, tileAt, cityAt, sightRange} from './core.js';
import {hash2} from './rng.js';

export let cv=null, ctx=null, mmCv=null, mmCtx=null;
export const cam = {x:0, y:0, zoom:1};
export const view = {reachSet:null};   // tiles the selected unit can reach this turn
let needsDraw = true;
export function requestDraw(){ needsDraw = true; }

export function initRender(canvas, minimapCanvas){
  cv = canvas; ctx = cv.getContext('2d');
  mmCv = minimapCanvas; mmCtx = mmCv.getContext('2d');
  sizeCanvas();
}
export function sizeCanvas(){
  if(!cv) return;
  cv.width = cv.clientWidth*devicePixelRatio;
  cv.height = cv.clientHeight*devicePixelRatio;
  needsDraw = true;
}
export function loop(){
  if(needsDraw){ needsDraw=false; draw(); }
  requestAnimationFrame(loop);
}
export function centerOn(x,y,soft){
  if(!cv) return;
  const s=TS*cam.zoom;
  const tx = x*s - cv.clientWidth/2 + s/2;
  const ty = y*s - cv.clientHeight/2 + s/2;
  if(soft){
    const px=x*s-cam.x, py=y*s-cam.y;
    if(px>60 && px<cv.clientWidth-60 && py>60 && py<cv.clientHeight-60) return;
  }
  cam.x = Math.max(-s*2, Math.min(tx, MAPW*s - cv.clientWidth + s*2));
  cam.y = Math.max(-s*2, Math.min(ty, MAPH*s - cv.clientHeight + s*2));
}

export function playerVisibleMask(){
  const p = G.factions[G.playerFid];
  const vis = new Uint8Array(MAPW*MAPH);
  const mark=(x,y,r)=>{ for(let dy=-r;dy<=r;dy++) for(let dx=-r;dx<=r;dx++){const X=x+dx,Y=y+dy; if(inB(X,Y)) vis[idx(X,Y)]=1;} };
  for(const u of G.units) if(u.fid===p.id) mark(u.x,u.y,sightRange(u));
  for(const c of G.cities) if(c.fid===p.id) mark(c.x,c.y,3);
  return vis;
}

/* --- tile painting --- */
export function shade(hex, f){ // f<1 darker, >1 lighter
  const n=parseInt(hex.slice(1),16);
  let r=(n>>16)&255,g=(n>>8)&255,b=n&255;
  r=Math.min(255,Math.round(r*f)); g=Math.min(255,Math.round(g*f)); b=Math.min(255,Math.round(b*f));
  return `rgb(${r},${g},${b})`;
}
export function drawTile(x,y,px,py,s,visState){
  const t = tileAt(x,y), tt = TERRAIN[t.t];
  const h = hash2(x,y,G.seed);
  let base = tt.color;
  if(h<0.33) base = shade(tt.color, 0.94); else if(h>0.66) base = shade(tt.color, 1.06);
  ctx.fillStyle = base;
  ctx.fillRect(px,py,s+1,s+1);
  // decorations (deterministic)
  const h2 = hash2(x*3+1,y*7+2,G.seed);
  ctx.save();
  if(t.t==='forest'){
    ctx.fillStyle = shade('#1e4020', 1+(h-0.5)*0.3);
    for(let i=0;i<3;i++){
      const tx=px+s*(0.2+((h*7+i*0.31)%0.6)), ty=py+s*(0.25+((h2*5+i*0.37)%0.55));
      ctx.beginPath(); ctx.moveTo(tx,ty+s*0.18); ctx.lineTo(tx+s*0.09,ty-s*0.1); ctx.lineTo(tx+s*0.18,ty+s*0.18); ctx.fill();
    }
  } else if(t.t==='mountain'){
    ctx.fillStyle='#57534f';
    ctx.beginPath(); ctx.moveTo(px+s*0.15,py+s*0.85); ctx.lineTo(px+s*0.45,py+s*0.2); ctx.lineTo(px+s*0.7,py+s*0.85); ctx.fill();
    ctx.fillStyle='#8b8783';
    ctx.beginPath(); ctx.moveTo(px+s*0.5,py+s*0.8); ctx.lineTo(px+s*0.72,py+s*0.35); ctx.lineTo(px+s*0.9,py+s*0.8); ctx.fill();
    ctx.fillStyle='#e8ecef';
    ctx.beginPath(); ctx.moveTo(px+s*0.38,py+s*0.35); ctx.lineTo(px+s*0.45,py+s*0.2); ctx.lineTo(px+s*0.52,py+s*0.35); ctx.fill();
  } else if(t.t==='hills'){
    ctx.strokeStyle = shade(tt.color,0.7); ctx.lineWidth=Math.max(1,s*0.05);
    for(let i=0;i<2;i++){
      ctx.beginPath();
      ctx.arc(px+s*(0.3+i*0.4), py+s*(0.45+i*0.25), s*0.16, Math.PI, 0);
      ctx.stroke();
    }
  } else if(t.t==='desert'){
    ctx.fillStyle = shade(tt.color,0.8);
    for(let i=0;i<4;i++) ctx.fillRect(px+s*((h*11+i*0.23)%0.85)+1, py+s*((h2*13+i*0.29)%0.85)+1, s*0.05, s*0.05);
  } else if(t.t==='swamp'){
    ctx.strokeStyle='#243425'; ctx.lineWidth=Math.max(1,s*0.04);
    for(let i=0;i<3;i++){
      const yy=py+s*(0.3+i*0.22);
      ctx.beginPath(); ctx.moveTo(px+s*0.2,yy); ctx.lineTo(px+s*0.5,yy); ctx.stroke();
    }
  } else if(t.t==='grass'){
    ctx.fillStyle = shade(tt.color,0.85);
    for(let i=0;i<3;i++) ctx.fillRect(px+s*((h*9+i*0.33)%0.9), py+s*((h2*17+i*0.41)%0.9), s*0.04, s*0.1);
  } else if(tt.water){
    ctx.strokeStyle='rgba(255,255,255,0.10)'; ctx.lineWidth=Math.max(1,s*0.04);
    const yy=py+s*(0.35+h*0.4);
    ctx.beginPath(); ctx.moveTo(px+s*0.15,yy); ctx.quadraticCurveTo(px+s*0.5,yy-s*0.12,px+s*0.85,yy); ctx.stroke();
  } else if(t.t==='snow'){
    ctx.fillStyle='rgba(120,140,160,0.35)';
    for(let i=0;i<3;i++) ctx.fillRect(px+s*((h*8+i*0.3)%0.9), py+s*((h2*6+i*0.44)%0.9), s*0.05, s*0.03);
  }
  ctx.restore();
  if(visState===1){ // explored, not visible
    ctx.fillStyle='rgba(8,12,18,0.55)';
    ctx.fillRect(px,py,s+1,s+1);
  }
}

export function drawCity(c,px,py,s,dimmed){
  const f = G.factions[c.fid];
  ctx.save();
  // walls square
  ctx.fillStyle = dimmed ? '#555' : '#c9bfa6';
  ctx.strokeStyle = '#3a3327'; ctx.lineWidth=Math.max(1,s*0.05);
  const m=s*0.16;
  ctx.fillRect(px+m,py+m+ s*0.08, s-2*m, s-2*m - s*0.08);
  ctx.strokeRect(px+m,py+m+s*0.08, s-2*m, s-2*m-s*0.08);
  // roof / keep
  ctx.fillStyle = dimmed ? '#666' : f.color;
  ctx.beginPath();
  ctx.moveTo(px+s*0.5, py+m-2);
  ctx.lineTo(px+s*0.78, py+s*0.42);
  ctx.lineTo(px+s*0.22, py+s*0.42);
  ctx.closePath(); ctx.fill();
  if(c.buildings.has('walls')){
    ctx.strokeStyle = dimmed?'#777':'#efe6cf'; ctx.lineWidth=Math.max(1.5,s*0.07);
    ctx.strokeRect(px+m*0.55, py+m*0.55+s*0.06, s-1.1*m, s-1.1*m-s*0.06);
  }
  if(c.buildings.has('beacon')){
    ctx.fillStyle='#ffe9a8';
    ctx.beginPath(); ctx.arc(px+s*0.5,py+s*0.16,s*0.09,0,7); ctx.fill();
  }
  ctx.restore();
  // label
  const fontPx = Math.max(9, s*0.28);
  ctx.font = `${c.isCapital?'bold ':''}${fontPx}px Georgia, serif`;
  ctx.textAlign='center';
  const label = `${c.isCapital?'♔ ':''}${c.name} · ${c.pop}`;
  const w = ctx.measureText(label).width;
  ctx.fillStyle='rgba(10,14,18,0.75)';
  ctx.fillRect(px+s/2-w/2-4, py+s+1, w+8, fontPx+5);
  ctx.fillStyle = dimmed ? '#999' : f.color;
  ctx.fillText(label, px+s/2, py+s+fontPx+1);
}

export function drawUnit(u,px,py,s,count){
  const f = G.factions[u.fid];
  const r = s*0.30;
  const cx=px+s*0.5, cy=py+s*0.46;
  ctx.save();
  // shield
  ctx.beginPath();
  ctx.moveTo(cx-r,cy-r*0.8);
  ctx.lineTo(cx+r,cy-r*0.8);
  ctx.lineTo(cx+r,cy+r*0.35);
  ctx.quadraticCurveTo(cx+r,cy+r*1.1,cx,cy+r*1.35);
  ctx.quadraticCurveTo(cx-r,cy+r*1.1,cx-r,cy+r*0.35);
  ctx.closePath();
  ctx.fillStyle=f.color; ctx.fill();
  ctx.lineWidth=Math.max(1.2,s*0.05);
  ctx.strokeStyle = (G.sel===u.id) ? '#ffe9a8' : f.dark;
  ctx.stroke();
  // glyph
  ctx.fillStyle='#10151b';
  ctx.font=`bold ${Math.max(9,s*0.34)}px Georgia, serif`;
  ctx.textAlign='center'; ctx.textBaseline='middle';
  ctx.fillText(UNITS[u.type].glyph, cx, cy+1);
  ctx.textBaseline='alphabetic';
  // hp pips
  if(u.hp<10){
    const bw=s*0.5;
    ctx.fillStyle='#000a'; ctx.fillRect(cx-bw/2,py+s*0.04,bw,s*0.08);
    ctx.fillStyle= u.hp>6?'#5fae74': u.hp>3?'#d9a45a':'#d05a4e';
    ctx.fillRect(cx-bw/2,py+s*0.04,bw*u.hp/10,s*0.08);
  }
  if(u.fortified){
    ctx.strokeStyle='#e7c987'; ctx.lineWidth=Math.max(1,s*0.04);
    ctx.strokeRect(px+s*0.12,py+s*0.08,s*0.76,s*0.8);
  }
  if(count>1){
    ctx.fillStyle='#10151b'; ctx.beginPath(); ctx.arc(px+s*0.82,py+s*0.2,s*0.14,0,7); ctx.fill();
    ctx.fillStyle='#ffe9a8'; ctx.font=`bold ${Math.max(8,s*0.24)}px sans-serif`;
    ctx.fillText(count, px+s*0.82, py+s*0.28);
  }
  ctx.restore();
}

export function draw(){
  if(!ctx || !G) return;
  const W = cv.clientWidth, H = cv.clientHeight;
  ctx.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0);
  ctx.clearRect(0,0,W,H);
  ctx.fillStyle='#08131e'; ctx.fillRect(0,0,W,H);
  const s = TS*cam.zoom;
  const vis = playerVisibleMask();
  const p = G.factions[G.playerFid];
  const x0=Math.max(0,Math.floor(cam.x/s)), y0=Math.max(0,Math.floor(cam.y/s));
  const x1=Math.min(MAPW-1,Math.ceil((cam.x+W)/s)), y1=Math.min(MAPH-1,Math.ceil((cam.y+H)/s));
  for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++){
    const px=x*s-cam.x, py=y*s-cam.y;
    const i=idx(x,y);
    if(!p.explored[i]){ ctx.fillStyle='#05090e'; ctx.fillRect(px,py,s+1,s+1); continue; }
    drawTile(x,y,px,py,s, vis[i]?2:1);
  }
  // reachable highlight
  if(view.reachSet && G.sel!=null){
    ctx.fillStyle='rgba(231,201,135,0.16)';
    ctx.strokeStyle='rgba(231,201,135,0.35)'; ctx.lineWidth=1;
    for(const i of view.reachSet){
      const x=i%MAPW, y=Math.floor(i/MAPW);
      if(x<x0||x>x1||y<y0||y>y1) continue;
      ctx.fillRect(x*s-cam.x, y*s-cam.y, s, s);
    }
  }
  // cities
  for(const c of G.cities){
    const i=idx(c.x,c.y);
    if(!p.explored[i]) continue;
    if(c.x<x0-1||c.x>x1+1||c.y<y0||c.y>y1+1) continue;
    drawCity(c, c.x*s-cam.x, c.y*s-cam.y, s, !vis[i]);
  }
  // units (only on visible tiles)
  const stacks = new Map();
  for(const u of G.units){
    const i=idx(u.x,u.y);
    if(!vis[i]) continue;
    const k=i;
    if(!stacks.has(k)) stacks.set(k,[]);
    stacks.get(k).push(u);
  }
  for(const [i,us] of stacks){
    const x=i%MAPW, y=Math.floor(i/MAPW);
    if(x<x0||x>x1||y<y0||y>y1) continue;
    let top = us[0];
    for(const u of us) if(u.id===G.sel){ top=u; break; }
    if(top.id!==G.sel){ for(const u of us) if(u.fid===G.playerFid && u.mp>0){ top=u; break; } }
    if(cityAt(x,y)){
      // garrison: draw small in the corner so the city stays visible
      drawUnit(top, x*s-cam.x + s*0.34, y*s-cam.y - s*0.05, s*0.62, us.length);
    } else {
      drawUnit(top, x*s-cam.x, y*s-cam.y, s, us.length);
    }
  }
  // selection ring
  if(G.sel!=null){
    const u=G.units.find(x=>x.id===G.sel);
    if(u){
      ctx.strokeStyle='#ffe9a8'; ctx.lineWidth=2;
      ctx.strokeRect(u.x*s-cam.x+1, u.y*s-cam.y+1, s-2, s-2);
    }
  }
  drawMinimap(vis);
}


export function drawMinimap(vis){
  if(!mmCtx) return;
  const w=mmCv.width, h=mmCv.height;
  const sx=w/MAPW, sy=h/MAPH;
  const p=G.factions[G.playerFid];
  mmCtx.fillStyle='#05090e'; mmCtx.fillRect(0,0,w,h);
  for(let y=0;y<MAPH;y++) for(let x=0;x<MAPW;x++){
    const i=idx(x,y);
    if(!p.explored[i]) continue;
    mmCtx.fillStyle = TERRAIN[G.map[i].t].color;
    mmCtx.fillRect(x*sx,y*sy,sx+0.5,sy+0.5);
    if(!vis[i]){ mmCtx.fillStyle='rgba(8,12,18,0.5)'; mmCtx.fillRect(x*sx,y*sy,sx+0.5,sy+0.5); }
  }
  for(const c of G.cities){
    if(!p.explored[idx(c.x,c.y)]) continue;
    mmCtx.fillStyle=G.factions[c.fid].color;
    mmCtx.fillRect(c.x*sx-1,c.y*sy-1,sx+2,sy+2);
  }
  for(const u of G.units){
    if(u.fid!==p.id) continue;
    mmCtx.fillStyle='#fff';
    mmCtx.fillRect(u.x*sx,u.y*sy,Math.max(1.5,sx*0.7),Math.max(1.5,sy*0.7));
  }
  // viewport
  const s=TS*cam.zoom;
  mmCtx.strokeStyle='#e7c987'; mmCtx.lineWidth=1;
  mmCtx.strokeRect(cam.x/s*sx, cam.y/s*sy, cv.clientWidth/s*sx, cv.clientHeight/s*sy);
}
