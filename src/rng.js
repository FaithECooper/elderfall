/* Seeded RNG + value noise — deterministic worlds & tile art */
let _seed = 1;
export function srand(s){ _seed = s >>> 0 || 1; }
export function rnd(){ // mulberry32
  _seed |= 0; _seed = _seed + 0x6D2B79F5 | 0;
  let t = Math.imul(_seed ^ _seed >>> 15, 1 | _seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
}
export function rint(n){ return Math.floor(rnd()*n); }
export function hash2(x,y,s){ // deterministic per-tile hash → [0,1)
  let h = (x*374761393 + y*668265263 + s*1274126177) | 0;
  h = Math.imul(h ^ h>>>13, 1274126177); h ^= h>>>16;
  return (h>>>0)/4294967296;
}
export function smooth(t){ return t*t*(3-2*t); }
export function vnoise(x,y,scale,s){ // value noise, bilinear
  const gx = x/scale, gy = y/scale;
  const x0 = Math.floor(gx), y0 = Math.floor(gy);
  const fx = smooth(gx-x0), fy = smooth(gy-y0);
  const v00=hash2(x0,y0,s), v10=hash2(x0+1,y0,s), v01=hash2(x0,y0+1,s), v11=hash2(x0+1,y0+1,s);
  return (v00*(1-fx)+v10*fx)*(1-fy) + (v01*(1-fx)+v11*fx)*fy;
}
export function fractal(x,y,s){ return vnoise(x,y,14,s)*0.55 + vnoise(x,y,7,s+1)*0.3 + vnoise(x,y,3.5,s+2)*0.15; }

