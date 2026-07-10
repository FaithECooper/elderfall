/* Save/load: flatten the live game state to JSON and rebuild it.
   Static faction data (colors, names, perks) is re-merged from config
   so save files stay small and survive balance tweaks. */
import {FACTIONS, MAPW, MAPH} from './config.js';
import {G, setG} from './core.js';

export const SAVE_VERSION = 2;

export function serialize(){
  return {
    v: SAVE_VERSION,
    seed: G.seed, turn: G.turn, over: G.over, winner: G.winner, winKind: G.winKind||null,
    playerFid: G.playerFid, nextId: G.nextId, playerName: G.playerName || 'Wanderer',
    map: G.map.map(t=>({t:t.t, city:t.city})),
    factions: G.factions.map(f=>({
      id:f.id, key:f.key, isAI:f.isAI, alive:f.alive,
      techs:[...f.techs], research:f.research, beakers:f.beakers,
      gold:f.gold, stats:{...f.stats},
      explored:Array.from(f.explored), nameIdx:f.nameIdx, capital:f.capital,
    })),
    units: G.units.map(u=>({...u})),
    cities: G.cities.map(c=>({...c, buildings:[...c.buildings]})),
    log: G.log.slice(-40),
  };
}

export function deserialize(d){
  if(!d || d.v!==SAVE_VERSION) throw new Error('Unknown save version');
  const map = d.map.map((t,i)=>({t:t.t, city:t.city, x:i%MAPW, y:Math.floor(i/MAPW)}));
  const factions = d.factions.map(sf=>{
    const fd = FACTIONS.find(x=>x.key===sf.key);
    return {
      id:sf.id, key:fd.key, name:fd.name, adj:fd.adj, color:fd.color, dark:fd.dark,
      leader:fd.leader, isAI:sf.isAI, alive:sf.alive,
      techs:new Set(sf.techs), research:sf.research, beakers:sf.beakers,
      gold:sf.gold||0, stats:sf.stats||{founded:0,conquered:0,lost:0,buildings:0,trained:0,slain:0,unitsLost:0},
      explored:Uint8Array.from(sf.explored), nameIdx:sf.nameIdx, capital:sf.capital,
    };
  });
  const g = {
    seed:d.seed, map, turn:d.turn, over:d.over, winner:d.winner, winKind:d.winKind,
    factions, playerFid:d.playerFid, nextId:d.nextId, playerName:d.playerName || 'Wanderer',
    units: d.units.map(u=>({...u})),
    cities: d.cities.map(c=>({...c, buildings:new Set(c.buildings)})),
    log: d.log || [], sel:null,
  };
  setG(g);
  return g;
}
