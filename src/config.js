/* ============================================================
   ELDERFALL — an original fantasy 4X strategy game
   Modular, zero-asset, procedural. Inspired by the classic
   civilization-builders; all names and factions are original.
   ============================================================ */


/* ---------------- constants & data ---------------- */
export const MAPW = 56, MAPH = 40, TS = 38;          // map size in tiles, tile pixel size (world units)
export const MAX_TURNS = 220;

export const TERRAIN = {
  ocean:    {name:'Deep Sea',  color:'#12314e', move:0, food:0, prod:0, def:1.0, water:true},
  coast:    {name:'Coast',     color:'#1c4a6e', move:0, food:0, prod:0, def:1.0, water:true},
  grass:    {name:'Grassland', color:'#4a7a3a', move:1, food:2, prod:0, def:1.0},
  plains:   {name:'Plains',    color:'#8a8a46', move:1, food:1, prod:1, def:1.0},
  forest:   {name:'Forest',    color:'#2f5c30', move:2, food:1, prod:2, def:1.5},
  hills:    {name:'Hills',     color:'#7a6a44', move:2, food:1, prod:2, def:1.5},
  mountain: {name:'Mountains', color:'#6e6a66', move:3, food:0, prod:1, def:2.0},
  desert:   {name:'Desert',    color:'#c2a45e', move:1, food:0, prod:1, def:1.0},
  swamp:    {name:'Marsh',     color:'#40573f', move:2, food:1, prod:0, def:1.2},
  snow:     {name:'Frostfell', color:'#c9d2d8', move:1, food:0, prod:0, def:1.0},
};

export const FACTIONS = [
  {key:'elves', name:'Elves of Silverwood', adj:'Elven', color:'#2e9e6b', dark:'#1d6b46',
   leader:'Queen Aravel', perk:'Woodland wardens: +50% defense in forests, scouts see farther.',
   cityNames:['Silverwood','Aelinthar','Moonhaven','Starfen','Glimmerdeep','Thalorien','Everbough','Dewspire','Nightbloom','Sylvarra']},
  {key:'men', name:'Kingdom of Westmarch', adj:'Westron', color:'#3b6fd4', dark:'#27498c',
   leader:'King Aldric II', perk:'Fertile heartlands: cities grow 25% faster.',
   cityNames:['Westmarch','Stonegate','Fairhaven','Duncrest','Rivergard','Oakshield','Highfield','Marlowe','Greyford','Kingsreach']},
  {key:'dwarves', name:'Dwarves of Deepdelve', adj:'Dwarven', color:'#d08a2e', dark:'#8c5c1d',
   leader:'Thane Borin Flintbrow', perk:'Masters of stone: +1 production from hills and mountains.',
   cityNames:['Deepdelve','Ironhold','Karag-Dun','Hammerfast','Goldvein','Stonewrought','Barak-Tor','Embergate','Runeheim','Mithril Gate']},
  {key:'orcs', name:'Horde of Gruk-Mor', adj:'Orcish', color:'#c23b32', dark:'#7e2620',
   leader:'Warchief Zoguk', perk:'Blood frenzy: melee units +1 attack, warriors cost less.',
   cityNames:['Gruk-Mor','Skullrock','Blackfang','Ashpit','Gnashna','Bonehollow','Ragtusk','Durzag','Foulmire','Irontooth Keep']},
];

// Unit archetypes. Faction flavor names in FLAVOR below.
export const UNITS = {
  settler: {name:'Settler',  cost:32, atk:0, def:1, mp:1, tech:null,  glyph:'S'},
  scout:   {name:'Scout',    cost:10, atk:1, def:1, mp:3, tech:null,  glyph:'◉'},
  warrior: {name:'Warrior',  cost:12, atk:2, def:2, mp:1, tech:null,  glyph:'W'},
  archer:  {name:'Archer',   cost:20, atk:3, def:2, mp:1, tech:'archery', glyph:'A'},
  rider:   {name:'Rider',    cost:30, atk:4, def:2, mp:3, tech:'riding',  glyph:'R'},
  sword:   {name:'Swordsman',cost:30, atk:5, def:3, mp:1, tech:'steel',   glyph:'⚔'},
  catapult:{name:'Catapult', cost:40, atk:6, def:1, mp:1, tech:'engineering', glyph:'C', siege:true},
  champion:{name:'Champion', cost:55, atk:7, def:5, mp:2, tech:'legends', glyph:'★'},
};
export const FLAVOR = {
  elves:   {warrior:'Bladesinger', archer:'Longbow Sentinel', rider:'Stag Rider', sword:'Moonblade', champion:'Warden of Ages', scout:'Pathfinder'},
  men:     {warrior:'Man-at-Arms', archer:'Yeoman Archer', rider:'Knight', sword:'Swordsman', champion:'Paladin', scout:'Outrider'},
  dwarves: {warrior:'Axe Guard', archer:'Crossbow Thane', rider:'Ram Rider', sword:'Ironbreaker', champion:'Runelord', scout:'Prospector'},
  orcs:    {warrior:'Grunt', archer:'Spine Thrower', rider:'Warg Rider', sword:'Blackblade', champion:'Warlord', scout:'Sneak'},
};

export const BUILDINGS = {
  granary:{name:'Granary', cost:30, tech:'agriculture', desc:'+2 food'},
  walls:  {name:'Stone Walls', cost:30, tech:'masonry', desc:'City defense ×2'},
  library:{name:'Library', cost:40, tech:'writing', desc:'+2 lore'},
  market: {name:'Market', cost:40, tech:'trade', desc:'+2 production, +3 gold/turn'},
  barracks:{name:'Barracks', cost:30, tech:'archery', desc:'New units are veterans (+1/+1)'},
  beacon: {name:'★ Beacon of the Ages', cost:130, tech:'sorcery', desc:'WONDER — complete it to win', wonder:true},
};

export const TECHS = {
  agriculture:{name:'Agriculture', cost:10, req:[], tier:1, gives:'Granary'},
  archery:    {name:'Archery',     cost:12, req:[], tier:1, gives:'Archer, Barracks'},
  masonry:    {name:'Masonry',     cost:14, req:[], tier:1, gives:'Stone Walls'},
  writing:    {name:'Writing',     cost:14, req:[], tier:1, gives:'Library'},
  riding:     {name:'Riding',      cost:22, req:['agriculture'], tier:2, gives:'Rider'},
  engineering:{name:'Engineering', cost:26, req:['masonry'], tier:2, gives:'Catapult'},
  trade:      {name:'Trade',       cost:24, req:['writing'], tier:2, gives:'Market'},
  steel:      {name:'Steelcraft',  cost:34, req:['masonry','archery'], tier:2, gives:'Swordsman'},
  legends:    {name:'Elder Legends', cost:44, req:['riding','writing'], tier:3, gives:'Champion'},
  sorcery:    {name:'High Sorcery',  cost:60, req:['legends','trade'], tier:3, gives:'Beacon of the Ages (wonder victory)'},
};

