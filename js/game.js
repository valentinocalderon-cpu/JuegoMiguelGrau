/* ===================================================================
   DEFENSA DEL HUÁSCAR — Oleadas del Pacífico
   Lógica del juego · JavaScript puro (vanilla) + HTML5 Canvas 2D
   Tower Defense educativo sobre la Guerra del Pacífico (1879).
   -------------------------------------------------------------------
   ÍNDICE DE SECCIONES:
     1.  Precarga de imágenes (usa ASSETS de assets.js)
     2.  Geometría del tablero
     3.  Definición de DEFENSAS (torres)
     4.  Definición de ENEMIGOS
     5.  NIVELES y OLEADAS por fases
     6.  Textos históricos (intermedios)
     7.  Estado global del juego (G)
     8.  Utilidades
     9.  Flujo de pantallas (menú, niveles, fin)
     10. Colocación de defensas
     11. Bucle principal (update + render) + captura de errores
     12. Lógica de actualización (update)
     13. Render del juego
     14. Escenas cinemáticas (intro, rescate, créditos)
     15. HUD / Dock
     16. Entrada: ratón / teclado
     17. AUDIO sintetizado (Web Audio API) — módulo SND
     18. AUDIO por archivos (narradora / ambiente) — módulo AUD
     19. Botones y control por voz (Web Speech API)

   NOTA: requiere un servidor local (no file://) para el micrófono
   y para cargar los archivos de la carpeta /audio.
   =================================================================== */


/* ---------- Precarga de imágenes ---------- */
const IMG = {};
let loaded = 0; const total = Object.keys(ASSETS).length;
for (const k in ASSETS){
  const im = new Image(); im.src = ASSETS[k];
  im.onload = ()=>{ if(++loaded===total) ready(); };
  IMG[k] = im;
}

/* ---------- Geometría del tablero ---------- */
const W = 1024, H = 600;
const LANES = 5;
const FORT_W = 150;
const COLS = 7;
const laneH = H / LANES;
const laneY = i => i*laneH + laneH/2;
const gridX0 = FORT_W + 8;
const cellW = (W - gridX0 - 8) / COLS;
const cellCX = c => gridX0 + c*cellW + cellW/2;

/* ---------- Definición de DEFENSAS (torres) ----------
   cost/range/dmg/cd/splash = NIVEL 1 base.
   tiers[lvl-1] = multiplicadores acumulados (índice 0 = base sin cambios).
   'up' = coste para ALCANZAR ese nivel. cd<1 = más rápido. */
const TOWERS = {
  canon:   { name:'Cañón costero',   cost:50,  range:300, dmg:10, cd:0.85, proj:'ball',  spr:'canon',   splash:0,  maxhp:34,
    tiers:[ {}, {dmg:1.6,range:1.12,cd:0.85,splash:1,up:60}, {dmg:2.3,range:1.25,cd:0.72,splash:1,up:110} ] },
  torre:   { name:'Torre artillada', cost:110, range:430, dmg:20, cd:0.70, proj:'shell', spr:'torre',   splash:0,  maxhp:55,
    tiers:[ {}, {dmg:1.6,range:1.12,cd:0.85,splash:1,up:130}, {dmg:2.3,range:1.25,cd:0.72,splash:1,up:230} ] },
  huascar: { name:'Huáscar auxiliar',cost:180, range:580, dmg:34, cd:0.55, proj:'shell', spr:'huascar', splash:55, maxhp:85,
    tiers:[ {}, {dmg:1.55,range:1.10,cd:0.85,splash:1.25,up:210}, {dmg:2.2,range:1.20,cd:0.72,splash:1.5,up:360} ] },
};
const MAXLVL = 3;

/* ---------- Acciones de combate (Furia de Grau / Reparar) ---------- */
const ULT_CD=60;        // recarga de la Furia de Grau (s) — equilibrada (antes muy rota)
const ULT_FLAT=60;      // daño plano mínimo a cada enemigo
const ULT_PCT=0.18;     // o 18% de su vida máxima (lo mayor)
const REPAIR_COST=40;   // coste en S/. del paquete de reparación
const REPAIR_HP=25;     // HP que cura cada reparación
const BOSS_ATK_CD=1.7;    // recarga del bombardeo del jefe a las defensas (más frecuente)
const BOSS_ATK_DMG=26;    // daño del jefe a una torre
const BOSS_ATK_RANGE=520; // radio en que el jefe puede batir torres

/* ---------- Dificultad (multiplicadores; Normal = balance original) ---------- */
const DIFFS = {
  facil:   { name:'Fácil',   fort:1.30, startRes:1.30, income:1.25, ehp:0.82, espd:0.92, reward:1.20, col:'#5fcf8a' },
  normal:  { name:'Normal',  fort:1.00, startRes:1.00, income:1.00, ehp:1.00, espd:1.00, reward:1.00, col:'#c79a4b' },
  dificil: { name:'Difícil', fort:0.80, startRes:0.85, income:0.85, ehp:1.30, espd:1.12, reward:0.90, col:'#e0563a' },
};
const DIFF_ORDER = ['facil','normal','dificil'];
const DF = () => DIFFS[G.diff] || DIFFS.normal;

/* ---------- Definición de ENEMIGOS ---------- */
const ENEMIES = {
  light:   { name:'Barco ligero',  hp:54,  spd:54,  reward:12, dmg:7,  spr:'enemy_light',   w:80,  h:46 },
  raider:  { name:'Lancha rápida', hp:36,  spd:88,  reward:9,  dmg:6,  spr:'enemy_light',   w:64,  h:38, tint:'#ff5a4a' },
  frigate: { name:'Fragata',       hp:132, spd:34,  reward:22, dmg:13, spr:'enemy_frigate', w:88,  h:48 },
  armored: { name:'Blindado',      hp:280, spd:22,  reward:42, dmg:22, spr:'enemy_armored', w:92,  h:50 },
  // Coracero: blindado pesado de acero (lento y resistente)
  coracero:{ name:'Coracero',      hp:360, spd:20,  reward:72, dmg:26, spr:'enemy_armored', w:94,  h:52, tint:'#5b86b0' },
  boss:    { name:'Almirante Cochrane', hp:3600, spd:13, reward:480, dmg:50, spr:'enemy_boss', w:188, h:104, boss:true },
};

/* ---------- NIVELES como OLEADAS por fases ----------
   Cada oleada = lista de grupos {type, count, gap, lane?, delay?}.
   Los grupos se encolan en secuencia con sus pausas; 'lane' fija el carril. */
const LEVELS = [
  { n:1, startRes:170, income:6, incomeEvery:1.2, waves:[
      { tag:'Reconocimiento', groups:[ {type:'light',count:4,gap:1.15} ] },
      { tag:'Avanzada',       groups:[ {type:'light',count:3,gap:0.8}, {type:'frigate',count:2,gap:1.3} ] },
      { tag:'Asalto costero', groups:[ {type:'frigate',count:3,gap:1.0}, {type:'light',count:4,gap:0.5} ] },
  ]},
  { n:2, startRes:230, income:7, incomeEvery:1.1, waves:[
      { tag:'Hostigamiento',  groups:[ {type:'light',count:3,gap:0.7}, {type:'raider',count:4,gap:0.45} ] },
      { tag:'Fragatas',       groups:[ {type:'frigate',count:4,gap:0.9}, {type:'light',count:3,gap:0.5} ] },
      { tag:'Blindados',      groups:[ {type:'armored',count:2,gap:1.6}, {type:'coracero',count:1,gap:0}, {type:'frigate',count:3,gap:0.8} ] },
      { tag:'Ofensiva',       groups:[ {type:'raider',count:7,gap:0.32}, {type:'coracero',count:1,gap:1.2}, {type:'frigate',count:3,gap:0.7}, {type:'armored',count:2,gap:0.4} ] },
  ]},
  { n:3, startRes:320, income:8, incomeEvery:1.0, waves:[
      { tag:'Vanguardia',     groups:[ {type:'frigate',count:3,gap:0.7}, {type:'raider',count:6,gap:0.35} ] },
      { tag:'Línea pesada',   groups:[ {type:'armored',count:3,gap:1.2}, {type:'coracero',count:2,gap:1.4}, {type:'frigate',count:4,gap:0.6} ] },
      { tag:'Cerco',          groups:[ {type:'raider',count:9,gap:0.28}, {type:'coracero',count:2,gap:1.3}, {type:'armored',count:3,gap:1.0}, {type:'frigate',count:2,gap:0.6} ] },
      { tag:'¡EL COCHRANE!',  boss:true, lead:[ {type:'armored',count:2,gap:1.4,lane:1}, {type:'frigate',count:2,gap:1.0,lane:3} ] },
  ]},
];

/* ---------- Textos históricos de los intermedios ---------- */
const HISTORY = {
  intro: { eye:'Contexto histórico', title:'La Guerra del Pacífico',
    body:'Entre 1879 y 1884, el Perú y Bolivia enfrentaron a Chile en una guerra por el control del salitre y de los territorios del sur. La campaña marítima fue decisiva: quien dominara el mar controlaba el movimiento de tropas y suministros a lo largo de toda la costa.',
    quote:'', btn:'Iniciar Nivel 1' },
  grau: { eye:'Personaje · Nivel 2', title:'Miguel Grau Seminario',
    body:'Comandante del monitor Huáscar y máxima figura de la Marina de Guerra del Perú. Tras el Combate de Iquique rescató a los náufragos enemigos y devolvió las pertenencias del capitán Arturo Prat a su viuda, gesto que le valió el título de "Caballero de los Mares".',
    quote:'Reconocido como el "Peruano del Milenio".', btn:'Iniciar Nivel 2' },
  huascar: { eye:'La nave · Nivel 3', title:'El Monitor Huáscar',
    body:'Buque blindado de torre giratoria construido en Gran Bretaña en 1865. Bajo el mando de Grau hostigó durante casi seis meses a la escuadra chilena. Para detenerlo, Chile desplegó sus blindados más poderosos, entre ellos el Almirante Cochrane. En este nivel enfrentarás esa ofensiva final.',
    quote:'Su nombre honra al inca Huáscar.', btn:'Iniciar Nivel 3' },
  angamos: { eye:'Epílogo histórico', title:'El Combate de Angamos',
    body:'El 8 de octubre de 1879, cerca de Punta Angamos, una escuadra chilena superior rodeó al Huáscar. Grau cayó al inicio del combate, alcanzado en la torre de mando, y el monitor fue capturado. Su entrega y caballerosidad lo convirtieron en símbolo eterno del valor peruano.',
    quote:'El Huáscar se conserva hoy como buque museo. Su memoria permanece.', btn:'↻ Jugar de nuevo' },
};

/* ---------- Estado del juego ---------- */
const G = {
  screen:'menu', levelIdx:0, phase:'prep',
  fortMax:100, fortHP:100, resources:160, score:0,
  towers:[], enemies:[], projectiles:[], fx:[], floats:[],
  waveIdx:0, waveCount:0, wavePhase:'idle', waveQueue:[], wqi:0, waveT:0, restT:0,
  bossPending:false, boss:null, killed:0, spawned:0,
  incomeT:0, levelTime:0,
  selected:'canon', selTower:null,
  edgeHit:0, edgeHitMax:0.55, hbT:0, banner:null,
  mouse:{x:-1,y:-1, cell:null},
  voiceOn:false, recog:null, voiceSupported:('webkitSpeechRecognition' in window)||('SpeechRecognition' in window),
  playerName:'', running:false,
  diff:'normal',
  speed:1, combo:0, comboT:0, comboBest:0, waveCelebrate:0,
  ultCd:0, ultReady:true, goldFlash:0,
  waveClean:true, fortHitThisLevel:false,
};

/* ---------- Utilidades ---------- */
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const $ = id => document.getElementById(id);
const noAccent = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'');
function laneAtY(y){ return clamp(Math.floor((y)/laneH),0,LANES-1); }
function cellAtX(x){ if(x<gridX0) return -1; const c=Math.floor((x-gridX0)/cellW); return c>=0&&c<COLS?c:-1; }

/* ---------- Construir la cola de aparición de UNA oleada ---------- */
function randLane(){ return (Math.random()*LANES)|0; }
const WAVE_LEAD = 3.5;   // margen antes del primer enemigo (tiempo para armar la defensa)
const WAVE_PACE = 1.7;   // separación entre enemigos (mayor = ritmo más pausado)
function buildWaveQueue(wave){
  const q=[]; let t=WAVE_LEAD;
  const groups=(wave.lead||[]).concat(wave.groups||[]);
  for(const g of groups){
    if(g.delay) t+=g.delay*WAVE_PACE;
    for(let i=0;i<g.count;i++){
      const lane = (g.lane!==undefined) ? g.lane : randLane();
      q.push({ t, type:g.type, lane });
      t += g.gap*WAVE_PACE;
    }
  }
  q.sort((a,b)=>a.t-b.t);
  return q;
}

/* =================================================================
   MEJORAS · stats de torre, dificultad, progresión y ritmo
   ================================================================= */

/* ---- Torres: stats efectivos por nivel, mejora y venta ---- */
function towerStat(t){
  const b=TOWERS[t.type], tr=(b.tiers&&b.tiers[(t.lvl||1)-1])||{};
  return {
    dmg:    Math.round(b.dmg*(tr.dmg||1)),
    range:  Math.round(b.range*(tr.range||1)),
    cd:     b.cd*(tr.cd||1),
    splash: Math.round((b.splash||0)*(tr.splash||1)),
  };
}
function findTower(c,l){ return G.towers.find(t=>t.col===c && t.lane===l) || null; }
function upgradeCost(t){ if(!t||t.lvl>=MAXLVL) return null; return TOWERS[t.type].tiers[t.lvl].up; }
function sellValue(t){ return Math.floor((t.invested||TOWERS[t.type].cost)*0.6); }
function upgradeTower(t){
  if(!t) return;
  if(t.lvl>=MAXLVL){ toast('Nivel máximo'); return; }
  const cost=upgradeCost(t);
  if(G.resources<cost){ toast('Recursos insuficientes'); flashDock(); return; }
  G.resources-=cost; t.invested=(t.invested||TOWERS[t.type].cost)+cost; t.lvl++;
  t.maxhp=TOWERS[t.type].maxhp; t.hp=t.maxhp;   // mejorar también repara la defensa
  if(t.lvl>=MAXLVL) ACH.unlock('naval_master');
  if(window.AUD) AUD.sfx(t.type);
  if(window.SND) SND.place();
  for(let i=0;i<10;i++) G.fx.push({ kind:'spark', x:t.x, y:t.y,
    vx:(Math.random()-.5)*120, vy:(Math.random()-.5)*120, t:.4, max:.4, col:'#c79a4b' });
  G.floats.push({ x:t.x, y:t.y-22, txt:'¡Nivel '+t.lvl+'!', col:'#5fcf8a', t:1.1, vy:-30 });
  syncHUD();
}
function sellTower(t){
  if(!t) return;
  const val=sellValue(t); G.resources+=val;
  G.towers=G.towers.filter(o=>o!==t);
  if(G.selTower===t) G.selTower=null;
  G.floats.push({ x:t.x, y:t.y-18, txt:'+S/.'+val, col:'#c79a4b', t:1.0, vy:-32 });
  for(let i=0;i<8;i++) G.fx.push({ kind:'spark', x:t.x, y:t.y,
    vx:(Math.random()-.5)*90, vy:(Math.random()-.5)*90, t:.4, max:.4, col:'#aebcc4' });
  if(window.SND) SND.explode('light');
  boom(t.x,t.y,0.5); syncHUD();
}

/* ---- Dificultad: persistencia y UI ---- */
function loadDiff(){ try{ const k=localStorage.getItem('huascar_diff'); if(k && DIFFS[k]) G.diff=k; }catch(e){} }
function setDiff(key){
  if(!DIFFS[key]) return;
  G.diff=key;
  try{ localStorage.setItem('huascar_diff',key); }catch(e){}
  document.querySelectorAll('.diffOpt').forEach(o=>o.classList.toggle('sel', o.dataset.diff===key));
  const lv=$('diffLblV'); if(lv) lv.textContent=DF().name;
  syncHUD();
}
function cycleDiff(){
  const i=DIFF_ORDER.indexOf(G.diff), next=DIFF_ORDER[(i+1)%DIFF_ORDER.length];
  setDiff(next); toast('Dificultad: <b>'+DF().name+'</b>');
}
function initDiffUI(){
  document.querySelectorAll('.diffOpt').forEach(o=>o.addEventListener('click',()=>setDiff(o.dataset.diff)));
  setDiff(G.diff);
}

/* ---- Progresión / récord en localStorage ---- */
const PROG = (()=>{
  const KEY='huascar_prog_v1', VER=1; let ok=true;
  const def=()=>({v:VER, record:0, name:'', stats:{sunk:0, bosses:0, games:0, bestLevel:0}});
  let data=def();
  const n=v=>{ v=Number(v); return (isFinite(v)&&v>0)?Math.floor(v):0; };
  function load(){
    try{ const raw=localStorage.getItem(KEY);
      if(raw){ const o=JSON.parse(raw);
        if(o && o.v===VER){ data={ v:VER, record:n(o.record), name:(''+(o.name||'')).slice(0,34),
          stats:{ sunk:n(o.stats&&o.stats.sunk), bosses:n(o.stats&&o.stats.bosses),
                  games:n(o.stats&&o.stats.games), bestLevel:clamp(n(o.stats&&o.stats.bestLevel),0,3) } }; } }
    }catch(e){ ok=false; data=def(); }
    return data;
  }
  function save(){ if(!ok) return; try{ localStorage.setItem(KEY, JSON.stringify(data)); }catch(e){ ok=false; } }
  function wipe(){ data=def(); try{ localStorage.removeItem(KEY); }catch(e){} }
  const esc=s=>(''+s).replace(/</g,'&lt;');
  function renderMenu(){
    const r=data.record, s=data.stats, el=$('menuRecord'); if(!el) return;
    if(s.games<=0 && r<=0){ el.innerHTML='<span class="rkLbl">Aún sin récord</span> · ¡sé el primero en defender el Callao!'; }
    else { const quien = data.name ? ' · <b>'+esc(data.name)+'</b>' : '';
      el.innerHTML='<span class="rkLbl">★ Mejor puntaje</span> <b class="rkVal">'+r+'</b>'+quien+
        '<div class="rkStats">Hundidos '+s.sunk+' · Jefes '+s.bosses+' · Partidas '+s.games+' · Mejor nivel '+(s.bestLevel||'—')+'</div>'; }
  }
  function recordEnd(){
    const isNew = G.score > data.record;
    if(isNew){ data.record=G.score; if(G.playerName) data.name=G.playerName; }
    data.stats.bestLevel=clamp(Math.max(data.stats.bestLevel, G.levelIdx+1),0,3); save();
    const tag=$('endRecordTag'); if(tag) tag.style.display=isNew?'inline-flex':'none';
    const rv=$('endRecordVal'); if(rv) rv.textContent=data.record;
    return isNew;
  }
  function toastRecord(){
    const s=data.stats;
    if(data.stats.games<=0 && data.record<=0){ toast('Aún no hay récord — ¡juega tu primera campaña!'); return; }
    toast('★ <b>Récord:</b> '+data.record+(data.name?' ('+esc(data.name)+')':'')+' · Hundidos '+s.sunk+' · Jefes '+s.bosses);
  }
  return { get data(){return data;}, get ok(){return ok;}, load, save, wipe, renderMenu, recordEnd, toastRecord };
})();
window.PROG=PROG;

/* ---- Ritmo: velocidad x2, vista previa de oleada, combo ---- */
function toggleSpeed(){
  if(G.screen!=='play'){ return; }
  if(G.phase!=='combat'){ toast('La velocidad x2 solo aplica en combate'); return; }
  G.speed = G.speed===1?2:1; syncSpeedBtn();
  toast(G.speed===2?'» <b>Velocidad x2</b>':'» Velocidad normal');
}
/* Fija una velocidad concreta (1 o 2) — usado por voz "velocidad 1 / 2" */
function setSpeedValue(v){
  if(G.screen!=='play'){ return; }
  if(G.phase!=='combat'){ toast('La velocidad x2 solo aplica en combate'); return; }
  G.speed = (v===2)?2:1; syncSpeedBtn();
  toast(G.speed===2?'» <b>Velocidad x2</b>':'» Velocidad normal');
}
function syncSpeedBtn(){ const b=$('ffBtn'); if(!b) return;
  b.classList.toggle('on', G.speed===2); b.textContent = G.speed===2?'» x2':'» Veloc.'; }
function nextWaveComposition(){
  const L=LEVELS[G.levelIdx]; let idx;
  if(G.wavePhase==='rest') idx=G.waveIdx+1;
  else if(G.phase==='prep') idx=0;
  else return null;
  const wave=L && L.waves[idx]; if(!wave) return null;
  const counts={}; const groups=(wave.lead||[]).concat(wave.groups||[]);
  for(const g of groups){ counts[g.type]=(counts[g.type]||0)+g.count; }
  return { idx, tag:wave.tag, boss:!!wave.boss, counts };
}
function syncWavePips(){
  const c=$('wavePips'); if(!c) return; let h='';
  for(let i=0;i<G.waveCount;i++){
    const done = i<G.waveIdx || (i===G.waveIdx && G.wavePhase==='rest');
    const cur  = (G.phase==='combat' && G.wavePhase!=='rest' && i===G.waveIdx);
    h+='<i class="'+(cur?'cur':done?'on':'')+'"></i>';
  }
  c.innerHTML=h;
}
function pushKillFloat(en,reward,mult){
  const col = mult>=3?'#ff6a3a':mult>=2?'#ff9a4a':mult>=1.5?'#e0a23a':'#c79a4b';
  const txt = mult>1 ? '+S/.'+reward+'  ×'+mult : '+S/.'+reward;
  G.floats.push({ x:en.x, y:en.y-18, txt, col, t:0.9, vy:-34 });
}
function comboBanner(mult){
  G.floats.push({ x:W/2, y:H/2-70, txt:'COMBO ×'+mult, col:(mult>=3?'#ff6a3a':'#ff9a4a'), t:1.2, vy:-22 });
  if(window.SND) SND.waveClear();
}

/* ---- LOGROS / MEDALLAS (módulo ACH, persistido en localStorage) ---- */
const ACH = (()=>{
  const KEY='huascar_ach_v1', VER=1; let ok=true;
  const DEFS=[
    {id:'first_blood', name:'Primera sangre',       icon:'🩸', desc:'Hunde tu primer barco.'},
    {id:'no_leak',     name:'Sin fugas',            icon:'🛡️', desc:'Limpia una oleada sin que el fuerte reciba daño.'},
    {id:'combo4',      name:'Andanada x4',          icon:'🔥', desc:'Alcanza un combo ×4.'},
    {id:'cochrane',    name:'Cochrane hundido',     icon:'⚓', desc:'Hunde al Almirante Cochrane.'},
    {id:'naval_master',name:'Maestro constructor',  icon:'🏗️', desc:'Lleva una defensa al nivel 3.'},
    {id:'caballero',   name:'Caballero de los Mares',icon:'🕊️', desc:'Ordena rescatar a los náufragos enemigos.'},
    {id:'survivor',    name:'Muralla intacta',      icon:'🧱', desc:'Completa un nivel sin daño al fuerte.'},
    {id:'centurion',   name:'Centurión',            icon:'💯', desc:'Hunde 50 naves en total.'},
    {id:'hard_win',    name:'Hierro y honor',       icon:'🎖️', desc:'Gana la campaña en Difícil.'},
    {id:'defender',    name:'Defensor del Callao',  icon:'🏆', desc:'Completa la campaña.'},
  ];
  const BY={}; DEFS.forEach(d=>BY[d.id]=d);
  let set={};
  function load(){ try{ const raw=localStorage.getItem(KEY); if(raw){ const o=JSON.parse(raw);
      if(o && o.v===VER && o.got){ set={}; for(const id in o.got){ if(BY[id]&&o.got[id]) set[id]=true; } } } }
    catch(e){ ok=false; set={}; } return set; }
  function save(){ if(!ok) return; try{ localStorage.setItem(KEY, JSON.stringify({v:VER,got:set})); }catch(e){ ok=false; } }
  function wipe(){ set={}; try{ localStorage.removeItem(KEY); }catch(e){} }
  function has(id){ return !!set[id]; }
  function count(){ return Object.keys(set).length; }
  let _q=[], _busy=false, _tmr=null;
  function _show(d){ const el=document.getElementById('achToast'); if(!el){ _busy=false; _drain(); return; }
    document.getElementById('achT_ic').textContent=d.icon;
    document.getElementById('achT_nm').textContent=d.name;
    document.getElementById('achT_ds').textContent=d.desc;
    el.classList.add('show');
    if(window.SND){ try{ SND.place(); SND.waveClear(); }catch(e){} }
    clearTimeout(_tmr); _tmr=setTimeout(()=>{ el.classList.remove('show');
      setTimeout(()=>{ _busy=false; _drain(); }, 420); }, 3200); }
  function _drain(){ if(_busy||!_q.length) return; _busy=true; _show(_q.shift()); }
  function unlock(id){ const d=BY[id]; if(!d) return false; if(set[id]) return false;
    set[id]=true; save(); _q.push(d); _drain();
    renderGallery('achGrid'); renderGallery('achGridEnd'); return true; }
  function renderGallery(elId){ const el=document.getElementById(elId); if(!el) return;
    let h=''; for(const d of DEFS){ const g=has(d.id);
      h+='<div class="medal'+(g?' got':'')+'" title="'+d.desc.replace(/"/g,'')+'">'+
         '<div class="mic">'+d.icon+'</div><div class="mnm">'+(g?d.name:'???')+'</div>'+
         '<span class="lock">🔒</span></div>'; }
    el.innerHTML=h;
    const cid = elId==='achGrid'?'achCount':'achCountEnd';
    const c=document.getElementById(cid); if(c) c.textContent=count()+' / '+DEFS.length; }
  function toastSummary(){ if(window.toast) toast('🏅 <b>Medallas:</b> '+count()+' / '+DEFS.length); }
  return { load, save, wipe, has, count, total:()=>DEFS.length, unlock, renderGallery, toastSummary, get defs(){return DEFS;} };
})();
window.ACH=ACH;

/* ---- ACCIONES DE COMBATE: Furia de Grau + Reparar fuerte ---- */
function furiaDeGrau(){
  if(G.screen!=='play' || G.phase!=='combat'){ toast('La Furia de Grau solo se usa en combate'); return; }
  if(!G.ultReady){ toast('⚡ Furia en recarga · '+Math.ceil(G.ultCd)+'s'); flashDock(); return; }
  if(G.enemies.length===0){ toast('No hay enemigos a la vista'); return; }   // no malgasta la recarga
  G.ultReady=false; G.ultCd=ULT_CD;
  let i=0;
  for(const en of [...G.enemies]){
    if(en.dead) continue;
    const dmg=Math.max(ULT_FLAT, Math.round(en.max*ULT_PCT));
    G.fx.push({ kind:'boom', x:en.x, y:en.y, t:0.5, max:0.5, scale:1.0+Math.random()*0.6 });
    for(let s=0;s<6;s++) G.fx.push({ kind:'spark', x:en.x, y:en.y, vx:(Math.random()-.5)*160, vy:(Math.random()-.5)*160, t:.5, max:.5, col:'#ffd24d' });
    damage(en, dmg); i++;
  }
  G.goldFlash=0.7;
  G.floats.push({ x:W/2, y:H/2-70, txt:'¡FURIA!', col:'#ffd24d', t:1.4, vy:-20 });
  G.banner={ text:'FURIA DE GRAU', sub:'El Caballero de los Mares descarga su furia', t:2.0 };
  if(window.SND){ SND.bossDown(); SND.win(); }
  toast('⚡ <b>¡Furia de Grau!</b> '+i+' barco(s) alcanzado(s)');
  syncHUD();
}
function repararFuerte(){
  if(G.screen!=='play' || G.phase!=='combat'){ toast('Reparar solo en combate'); return; }
  if(G.fortHP>=G.fortMax){ toast('Fuerte al máximo'); return; }
  if(G.resources<REPAIR_COST){ toast('Recursos insuficientes'); flashDock(); return; }
  G.resources-=REPAIR_COST;
  const heal=Math.min(REPAIR_HP, G.fortMax-G.fortHP);
  G.fortHP=clamp(G.fortHP+heal,0,G.fortMax);
  G.floats.push({ x:FORT_W-30, y:H/2, txt:'+'+heal+' HP', col:'#5fcf8a', t:1.2, vy:-32 });
  for(let s=0;s<10;s++) G.fx.push({ kind:'spark', x:FORT_W-40+Math.random()*40, y:H/2+(Math.random()-.5)*120, vx:(Math.random()-.5)*60, vy:-40-Math.random()*40, t:.6, max:.6, col:'#5fcf8a' });
  if(window.SND){ SND.place(); SND.waveClear(); }
  toast('❤ <b>Fuerte reparado</b> +'+heal+' HP · -S/.'+REPAIR_COST);
  syncHUD();
}
function syncCombatBtns(){
  const enCombat = (G.screen==='play' && G.phase==='combat');
  const ub=$('ultBtn');
  if(ub){ ub.disabled=!enCombat;
    if(!enCombat){ ub.classList.remove('on'); ub.textContent='⚡ Furia'; }
    else if(G.ultReady){ ub.classList.add('on'); ub.textContent='⚡ Furia [Q]'; }
    else { ub.classList.remove('on'); ub.textContent='⚡ '+Math.ceil(G.ultCd)+'s'; } }
  const rb=$('repairBtn');
  if(rb){ const full=G.fortHP>=G.fortMax;
    rb.disabled=!enCombat || full;
    rb.classList.toggle('poor', enCombat && !full && G.resources<REPAIR_COST);
    rb.textContent = full ? '❤ Lleno' : '❤ +'+REPAIR_HP+' [H]'; }
}

/* ---- EFECTO DE DAÑO/ALERTA DEL FUERTE (direccional + latido) ---- */
function drawFortAlert(){
  // (1) RESPLANDOR DE IMPACTO — solo borde izquierdo, decae seco (ease-out)
  if(G.edgeHit>0){
    const k=clamp(G.edgeHit/(G.edgeHitMax||0.55),0,1), e=k*k;
    const g=ctx.createLinearGradient(0,0,220,0);
    g.addColorStop(0,'rgba(228,60,40,'+(0.42*e).toFixed(3)+')');
    g.addColorStop(0.55,'rgba(228,60,40,'+(0.16*e).toFixed(3)+')');
    g.addColorStop(1,'rgba(228,60,40,0)');
    ctx.fillStyle=g; ctx.fillRect(0,0,220,H);
    const g2=ctx.createLinearGradient(0,0,90,0);
    g2.addColorStop(0,'rgba(255,120,70,'+(0.30*e).toFixed(3)+')');
    g2.addColorStop(1,'rgba(255,120,70,0)');
    ctx.fillStyle=g2; ctx.fillRect(0,0,90,H);
  }
  // (2) LATIDO DE VIDA BAJA — pulsos dobles lub-dub en los bordes (centro limpio)
  if(G.screen==='play' && G.running && G.fortHP>0 && G.fortHP/G.fortMax<0.34){
    const crit = G.fortHP/G.fortMax < 0.18;
    const per  = crit?0.78:1.15;
    const peak = crit?0.24:0.16;
    const ph   = (G.hbT % per) / per;
    const pulse=(c,w)=>{ const d=Math.abs(ph-c); return d<w? Math.cos(d/w*Math.PI/2) : 0; };
    let env = clamp(pulse(0.00,0.10) + 0.6*pulse(0.18,0.08), 0, 1);
    if(env>0.001){
      const a=peak*env;
      const rg=ctx.createRadialGradient(W/2,H/2,H*0.34,W/2,H/2,H*0.95);
      rg.addColorStop(0,'rgba(224,40,30,0)');
      rg.addColorStop(0.7,'rgba(224,40,30,'+(a*0.45).toFixed(3)+')');
      rg.addColorStop(1,'rgba(224,40,30,'+a.toFixed(3)+')');
      ctx.fillStyle=rg; ctx.fillRect(0,0,W,H);
      const lg=ctx.createLinearGradient(0,0,160,0);
      lg.addColorStop(0,'rgba(224,40,30,'+(a*0.5).toFixed(3)+')');
      lg.addColorStop(1,'rgba(224,40,30,0)');
      ctx.fillStyle=lg; ctx.fillRect(0,0,160,H);
    }
  }
}

/* ---- Sprites tinteados (enemigos con 'tint', cacheados offscreen) ---- */
const _tintCache={};
function tintedSprite(img, key, tint){
  if(_tintCache[key]) return _tintCache[key];
  const c=document.createElement('canvas'); c.width=img.width; c.height=img.height;
  const x=c.getContext('2d');
  x.drawImage(img,0,0);
  x.globalCompositeOperation='source-atop';
  x.fillStyle=tint; x.globalAlpha=0.45; x.fillRect(0,0,c.width,c.height);
  x.globalCompositeOperation='source-over'; x.globalAlpha=1;
  _tintCache[key]=c; return c;
}
function drawSpr(en){
  const e=ENEMIES[en.type], img=IMG[e.spr];
  const src = e.tint ? tintedSprite(img, en.type, e.tint) : img;
  const w=e.w, h=img.height*(w/img.width);
  ctx.drawImage(src, en.x-w/2, en.y-h/2, w, h);
  return img;
}

/* =================================================================
   FLUJO DE PANTALLAS
   ================================================================= */
function ready(){
  // iconos del dock
  $('ic_canon').src   = ASSETS.canon;
  $('ic_torre').src   = ASSETS.torre;
  $('ic_huascar').src = ASSETS.huascar;
  $('c_canon').textContent   = 'S/.'+TOWERS.canon.cost;
  $('c_torre').textContent   = 'S/.'+TOWERS.torre.cost;
  $('c_huascar').textContent = 'S/.'+TOWERS.huascar.cost;
  if(!G.voiceSupported){ $('voiceBtn').disabled=true; $('voiceLbl').textContent='Voz no disponible'; $('voiceBtn2').style.display='none'; }
  $('soundBtn').classList.add('on');
  AUD.init();
  loadDiff(); initDiffUI();                 // dificultad guardada
  PROG.load(); PROG.renderMenu();           // récord y estadísticas
  ACH.load(); ACH.renderGallery('achGrid'); // logros / medallas
  if(PROG.data.name) $('nameIn').value=PROG.data.name;
  loadVolume();                             // volumen guardado
  startIntro();
  if(window.AUD) AUD.playIntroAmbient();    // intento de ambiente al abrir (puede bloquearlo el navegador)
  armarDesbloqueoAudio();                   // …si lo bloquea, arranca al primer gesto
  requestAnimationFrame(loop);
}

/* El navegador bloquea el audio hasta el primer gesto del usuario.
   Al primer clic/tecla desbloqueamos el sonido y, si seguimos en la
   intro/menú, suena el ambiente marino de apertura. */
let _audioArmado=false;
function armarDesbloqueoAudio(){
  const go=()=>{
    if(_audioArmado) return; _audioArmado=true;
    if(window.SND) SND.enableFromGesture();
    if(window.AUD && (G.screen==='intro' || G.screen==='menu')) AUD.playIntroAmbient();
    // si la voz estaba activada en una sesión previa, reactivarla automáticamente
    try{ if(!G.voiceOn && G.voiceSupported && localStorage.getItem('huascar_voice')==='1') setVoice(true); }catch(e){}
  };
  ['pointerdown','keydown','touchstart'].forEach(ev=>document.addEventListener(ev, go, {once:true}));
}

function showOverlay(id){
  ['ovMenu','ovInter','ovEnd'].forEach(o=>$(o).classList.toggle('show', o===id));
}
function hideOverlays(){ ['ovMenu','ovInter','ovEnd'].forEach(o=>$(o).classList.remove('show')); }

function startCampaign(){
  G.playerName = ($('nameIn').value||'').trim();
  G.score=0; G.levelIdx=0;
  if(G.playerName) PROG.data.name=G.playerName;   // recordar nombre
  PROG.data.stats.games++; PROG.save();           // contar partida
  showIntermission('intro');
}

function showIntermission(key){
  const h=HISTORY[key]; G.screen='inter';
  $('inEye').textContent=h.eye; $('inTitle').textContent=h.title; $('inBody').textContent=h.body;
  if(h.quote){ $('inQuote').style.display='block'; $('inQuote').textContent=h.quote; }
  else $('inQuote').style.display='none';
  $('interBtn').textContent=h.btn;
  $('interBtn').dataset.key=key;
  showOverlay('ovInter');
}

function interContinue(){
  const key=$('interBtn').dataset.key;
  if(key==='intro'){ G.levelIdx=0; startLevel(); }
  else if(key==='grau'){ G.levelIdx=1; startLevel(); }
  else if(key==='huascar'){ G.levelIdx=2; startLevel(); }
}

function startLevel(){
  const L=LEVELS[G.levelIdx], D=DF();
  G.screen='play'; G.phase='prep'; G.running=false;
  G.fortMax=Math.round(100*D.fort); G.fortHP=G.fortMax; G.resources=Math.round(L.startRes*D.startRes);
  G.towers=[]; G.enemies=[]; G.projectiles=[]; G.fx=[]; G.floats=[];
  G.selTower=null;
  G.waveCount=L.waves.length; G.waveIdx=0; G.wavePhase='prep';
  G.waveQueue=[]; G.wqi=0; G.waveT=0; G.restT=0;
  G.boss=null; G.bossPending=false; G.killed=0; G.spawned=0;
  G.levelTime=0; G.incomeT=0;
  G.speed=1; G.combo=0; G.comboT=0; G.comboBest=0; G.waveCelebrate=0;
  G.edgeHit=0; G.hbT=0;                                 // efecto de daño limpio
  G.ultCd=0; G.ultReady=true; G.goldFlash=0;            // acciones de combate
  G.waveClean=true; G.fortHitThisLevel=false;           // banderas de logros
  paused=false; $('pauseBtn').textContent='⏸ Pausa';   // limpiar pausa heredada
  G.banner={ text:'NIVEL '+L.n, sub:'Pulsa Iniciar y coloca tus defensas mientras avanzan los barcos', t:3.2 };
  $('startBtn').classList.remove('hide');
  hideOverlays(); syncHUD(); syncSpeedBtn(); syncWavePips();
}

function beginCombat(){
  if(G.phase!=='prep'||G.screen!=='play') return;
  G.phase='combat'; G.running=true;
  G.combo=0; G.comboT=0;
  G.ultCd=0; G.ultReady=true; syncCombatBtns();
  $('startBtn').classList.add('hide');
  if(window.SND) SND.resume();
  if(window.AUD){ AUD.playAmbient(G.levelIdx); AUD.playMusic(false); }
  startWave(0);
}

/* Lanza la oleada idx del nivel actual */
function startWave(idx){
  const L=LEVELS[G.levelIdx]; const wave=L.waves[idx];
  G.waveClean=true;                          // logro 'sin fugas': se anula si el fuerte recibe daño
  G.waveIdx=idx; G.wavePhase='spawning';
  G.waveQueue=buildWaveQueue(wave); G.wqi=0; G.waveT=0;
  G.bossPending=!!wave.boss;
  const isBoss=!!wave.boss;
  G.banner={ text:isBoss?'⚠ OLEADA FINAL':'OLEADA '+(idx+1)+' / '+G.waveCount,
             sub:wave.tag, t:isBoss?2.6:2.0 };
  if(window.SND){ isBoss?SND.bossAlarm():SND.waveStart(); }
  if(window.AUD && isBoss) AUD.playMusic(true);
  toast((isBoss?'⚓ <b>¡El Almirante Cochrane se aproxima!</b>':'⚓ <b>Oleada '+(idx+1)+':</b> '+wave.tag));
  syncHUD(); syncWavePips();
}

/* Llamado cuando se limpian todos los enemigos de la oleada */
function waveDone(){
  if(G.waveClean) ACH.unlock('no_leak');     // antes de reiniciar banderas en startWave
  if(G.waveIdx+1 < G.waveCount){
    const bonus=Math.round((20+G.waveIdx*10)*DF().reward);
    G.resources+=bonus;
    G.floats.push({ x:W/2, y:H/2-40, txt:'Oleada superada  +S/.'+bonus, col:'#5fcf8a', t:1.6, vy:-18 });
    G.wavePhase='rest'; G.restT=10.0;
    G.combo=0; G.comboT=0; G.waveCelebrate=1;
    G.banner={ text:'¡OLEADA SUPERADA!', sub:'Refuerza tus defensas — siguiente en 10s', t:2.6 };
    if(window.SND) SND.waveClear();
    syncHUD(); syncWavePips();
  } else {
    levelCleared();
  }
}

function levelCleared(){
  G.running=false; G.wavePhase='done';
  if(!G.fortHitThisLevel) ACH.unlock('survivor');   // nivel completado sin daño al fuerte
  if(window.SND) SND.levelClear();
  if(window.AUD) AUD.combatEnd();
  if(G.levelIdx===0) showIntermission('grau');
  else if(G.levelIdx===1) showIntermission('huascar');
  else startRescue();
}

function endGame(win){
  if(G.screen==='end') return;          // evita reentrada (p.ej. con velocidad x2)
  G.screen='end'; G.running=false;
  $('startBtn').classList.add('hide');
  const h=HISTORY.angamos;
  if(win){
    $('endEye').textContent='Victoria · Homenaje';
    $('endTitle').textContent='¡Costa defendida!';
    $('endBody').textContent='Has resistido las tres oleadas. En este homenaje, la línea costera del Callao queda a salvo. La historia real, sin embargo, guarda un final más profundo:';
    $('endQuote').style.display='block';
    $('endQuote').innerHTML='<b>'+h.title+'.</b> '+h.body+' '+h.quote;
    $('endTitle').style.color='var(--good)';
  } else {
    $('endEye').textContent='Derrota';
    $('endTitle').textContent='El fuerte ha caído';
    $('endTitle').style.color='var(--danger)';
    $('endBody').textContent='La escuadra enemiga rompió las defensas del Callao. Reagrupa tus baterías y vuelve a intentarlo: como Grau en Angamos, el valor está en combatir hasta el fin.';
    $('endQuote').style.display='none';
  }
  $('endScore').textContent=G.score;
  $('endLevel').textContent=(G.levelIdx+1);
  PROG.recordEnd();                          // récord + estadísticas
  if(window.SND){ win?SND.win():SND.lose(); }
  if(window.AUD) AUD.combatEnd();
  showOverlay('ovEnd');
}

/* =================================================================
   COLOCACIÓN DE DEFENSAS
   ================================================================= */
function cellOccupied(c,l){ return G.towers.some(t=>t.col===c && t.lane===l); }

function tryPlace(c,l){
  if(G.screen!=='play' || c<0 || l<0) return false;
  if(G.phase!=='combat'){ toast('⚓ Pulsa <b>Iniciar oleada</b>: las defensas se colocan en combate'); flashDock(); return false; }
  if(cellOccupied(c,l)){ toast('Casilla ocupada'); return false; }
  const def=TOWERS[G.selected];
  if(G.resources < def.cost){ toast('Recursos insuficientes'); flashDock(); return false; }
  G.resources -= def.cost;
  G.towers.push({ type:G.selected, col:c, lane:l, x:cellCX(c), y:laneY(l), cool:0, born:0, lvl:1, invested:def.cost, hp:TOWERS[G.selected].maxhp, maxhp:TOWERS[G.selected].maxhp });
  if(window.SND) SND.place();
  // efecto de aparición
  for(let i=0;i<10;i++) G.fx.push({ kind:'spark', x:cellCX(c), y:laneY(l),
    vx:(Math.random()-.5)*120, vy:(Math.random()-.5)*120, t:.4, max:.4, col:'#c79a4b' });
  syncHUD();
  return true;
}

/* coloca por voz: primera casilla libre del carril */
function placeVoice(type, lane){
  G.selected=type; syncDockSel();
  for(let c=0;c<COLS;c++){ if(!cellOccupied(c,lane)) return tryPlace(c,lane); }
  toast('Carril '+(lane+1)+' lleno');
  return false;
}

/* =================================================================
   BUCLE PRINCIPAL  (update + render)
   ================================================================= */
let last=performance.now();
function loop(now){
  let dt=(now-last)/1000; last=now; dt=Math.min(dt,0.05);
  try{
    if(G.screen==='intro'){ updateIntro(dt); renderIntro(); }
    else if(G.screen==='rescue'){ updateRescue(dt); renderRescue(); }
    else if(G.screen==='credits'){ updateCredits(dt); renderCredits(); }
    else { if(G.screen==='play' && G.running){
        const sp=(G.phase==='combat')?G.speed:1;     // velocidad x2: iterar update (física estable)
        for(let i=0;i<sp;i++){ update(dt); if(!G.running || G.screen!=='play') break; }  // no seguir tras fin/transición
      } else updateAmbient(dt); render(); }
  }catch(err){
    if(!window._loggedErr){ window._loggedErr=true; console.error('ERROR en el juego:', err); }
    drawError(err);
  }
  requestAnimationFrame(loop);
}
function drawError(err){
  try{
    ctx.save(); ctx.fillStyle='rgba(0,0,0,0.9)'; ctx.fillRect(0,0,W,140);
    ctx.fillStyle='#ff6b6b'; ctx.font='bold 15px monospace'; ctx.textAlign='left';
    ctx.fillText('⚠ ERROR: '+String(err&&err.message?err.message:err).slice(0,112), 16, 32);
    const stack=(err&&err.stack)?String(err.stack).split('\n').slice(1,5):[];
    ctx.fillStyle='#ffd24d'; ctx.font='11px monospace';
    stack.forEach((l,i)=>ctx.fillText(l.trim().slice(0,132), 16, 58+i*16));
    ctx.restore();
  }catch(e){}
}
window.addEventListener('error', function(e){
  try{
    console.error('ERROR GLOBAL:', e.message, e.error);
    const c=document.getElementById('board'); if(!c)return; const cx=c.getContext('2d');
    cx.save(); cx.fillStyle='rgba(0,0,0,0.92)'; cx.fillRect(0,150,1024,86);
    cx.fillStyle='#ff8a5a'; cx.font='bold 14px monospace'; cx.textAlign='left';
    cx.fillText('⚠ ERROR GLOBAL: '+String(e.message).slice(0,108), 16, 180);
    cx.fillStyle='#ffd24d'; cx.font='11px monospace';
    cx.fillText('en '+(e.filename||'').split('/').pop()+'  línea '+(e.lineno||'?')+':'+(e.colno||'?'), 16, 204);
    cx.restore();
  }catch(_){}
});

function updateAmbient(dt){      // animaciones de fondo aunque esté en pausa/preparación/menú
  for(const k of G.fx){ k.t-=dt; k.x+=(k.vx||0)*dt; k.y+=(k.vy||0)*dt; }
  G.fx=G.fx.filter(k=>k.t>0);
  // en preparación: animar la aparición de las torres y los textos flotantes
  if(G.screen==='play'){
    for(const t of G.towers){ t.born+=dt; if(t.recoil>0) t.recoil-=dt; }
    for(const f of G.floats){ f.t-=dt; f.y+=f.vy*dt; }
    G.floats=G.floats.filter(f=>f.t>0);
  }
  if(G.banner){ G.banner.t-=dt; if(G.banner.t<=0) G.banner=null; }
}

function update(dt){
  G.levelTime+=dt;
  if(G.banner){ G.banner.t-=dt; if(G.banner.t<=0) G.banner=null; }
  if(G.comboT>0){ G.comboT-=dt; if(G.comboT<=0) G.combo=0; }   // ventana de combo
  if(G.waveCelebrate>0) G.waveCelebrate=Math.max(0,G.waveCelebrate-dt*2);
  if(G.ultCd>0){ G.ultCd=Math.max(0,G.ultCd-dt); if(G.ultCd===0 && !G.ultReady){ G.ultReady=true; toast('⚡ <b>Furia de Grau lista</b>'); } syncCombatBtns(); }
  if(G.goldFlash>0) G.goldFlash=Math.max(0,G.goldFlash-dt*1.5);

  // economía pasiva (escalada por dificultad)
  const L=LEVELS[G.levelIdx];
  G.incomeT+=dt;
  if(G.incomeT>=L.incomeEvery){ G.incomeT-=L.incomeEvery; G.resources+=Math.round(L.income*DF().income); syncHUD(); }

  // --- SISTEMA DE OLEADAS POR FASES ---
  if(G.wavePhase==='rest'){
    G.restT-=dt;
    if(G.restT<=0) startWave(G.waveIdx+1);
  } else if(G.wavePhase==='spawning'){
    G.waveT+=dt;
    while(G.wqi<G.waveQueue.length && G.waveT>=G.waveQueue[G.wqi].t){
      const s=G.waveQueue[G.wqi++]; spawnEnemy(s.type, s.lane);
    }
    if(G.wqi>=G.waveQueue.length){
      if(G.bossPending){ spawnBoss(); G.bossPending=false; }
      G.wavePhase='clearing';
    }
  } else if(G.wavePhase==='clearing'){
    if(G.enemies.length===0 && !G.boss) waveDone();
  }

  // mover enemigos + colisión con el fuerte
  for(const en of G.enemies){
    en.x -= en.spd*dt;
    en.smoke-=dt;
    if(en.smoke<=0){ en.smoke=0.5;
      G.fx.push({ kind:'smoke', x:en.x+ (en.type==='light'?6:0), y:en.y-22,
        vx:18, vy:-10, t:1.1, max:1.1 }); }
    if(en.x <= FORT_W){
      const e=ENEMIES[en.type];
      G.fortHP=clamp(G.fortHP-e.dmg,0,G.fortMax);
      G.waveClean=false; G.fortHitThisLevel=true;                    // anula logros 'sin fugas' / 'muralla intacta'
      G.edgeHitMax = en.boss?0.8:0.55; G.edgeHit = G.edgeHitMax;     // resplandor direccional (sin temblor)
      G.floats.push({ x:FORT_W+20, y:en.y, txt:'-'+e.dmg, col:'#e0563a', t:1.0, vy:-30 });
      boom(en.x, en.y, en.boss?1.3:0.7);
      en.dead=true; if(en.boss) G.boss=null;
      if(window.AUD) AUD.sfx('enemy'); else if(window.SND) SND.fortHit();
      if(G.fortHP<=0){ endGame(false); return; }
    }
  }
  G.enemies=G.enemies.filter(e=>!e.dead);

  // EL JEFE bombardea las defensas cercanas (puede destruirlas) y convoca refuerzos
  if(G.boss){
    G.boss.atkCool=(G.boss.atkCool||0)-dt;
    if(G.boss.atkCool<=0){
      let best=null, bd=BOSS_ATK_RANGE;
      for(const tw of G.towers){ const d=Math.hypot(tw.x-G.boss.x, tw.y-G.boss.y); if(d<bd){ bd=d; best=tw; } }
      if(best){ G.boss.atkCool=BOSS_ATK_CD; bossAttackTower(best); } else G.boss.atkCool=0.6;
    }
    G.boss.summonCool=(G.boss.summonCool||0)-dt;
    if(G.boss.summonCool<=0){ G.boss.summonCool=11; bossSummon(2); }   // refuerzos periódicos
  }

  // disparo de torres (objetivo: enemigo más adelantado en su carril, dentro de rango)
  for(const t of G.towers){
    t.born+=dt; t.cool-=dt;
    const def=TOWERS[t.type], st=towerStat(t);
    let target=null, best=Infinity;
    for(const en of G.enemies){
      if(en.lane!==t.lane) continue;
      const dx=en.x - t.x;
      if(dx>=-10 && dx<=st.range && en.x<best){ best=en.x; target=en; }
    }
    if(target && t.cool<=0){
      t.cool=st.cd;
      G.projectiles.push({ x:t.x+34, y:t.y-6, tx:target, dmg:st.dmg, spr:def.proj,
        splash:st.splash, lane:t.lane, spd:620, vy:0 });
      if(window.AUD) AUD.sfx(t.type); else if(window.SND) SND.shoot(t.type);
      // fogonazo
      G.fx.push({ kind:'flash', x:t.x+30, y:t.y-8, t:.09, max:.09 });
      t.recoil=0.08;
    }
    if(t.recoil>0) t.recoil-=dt;
  }

  // proyectiles
  for(const p of G.projectiles){
    // dirección hacia el objetivo (si sigue vivo)
    if(p.tx && !p.tx.dead){
      const dx=p.tx.x-p.x, dy=p.tx.y-p.y, d=Math.hypot(dx,dy)||1;
      p.x+=dx/d*p.spd*dt; p.y+=dy/d*p.spd*dt;
    } else { p.x+=p.spd*dt; }
    // impacto: con cualquier enemigo del carril a corta distancia
    for(const en of G.enemies){
      if(en.lane!==p.lane) continue;
      if(Math.abs(en.x-p.x)<26 && Math.abs(en.y-p.y)<30){
        damage(en,p.dmg);
        if(p.splash>0){           // daño en área (Huáscar)
          for(const o of G.enemies){ if(o!==en && Math.abs(o.x-en.x)<p.splash && o.lane===en.lane) damage(o,p.dmg*0.5); }
          boom(p.x,p.y,0.8);
        } else boom(p.x,p.y,0.45);
        p.hit=true; break;
      }
    }
    if(p.x>W+40||p.x<0) p.hit=true;
  }
  G.projectiles=G.projectiles.filter(p=>!p.hit);

  // efectos / textos flotantes
  for(const k of G.fx){ k.t-=dt; k.x+=(k.vx||0)*dt; k.y+=(k.vy||0)*dt; }
  G.fx=G.fx.filter(k=>k.t>0);
  for(const f of G.floats){ f.t-=dt; f.y+=f.vy*dt; }
  G.floats=G.floats.filter(f=>f.t>0);

  if(G.edgeHit>0) G.edgeHit=Math.max(0,G.edgeHit-dt*2.6);    // ~0.4s de resplandor
  if(G.fortHP/G.fortMax<0.34) G.hbT+=dt; else G.hbT=0;        // reloj del latido de vida baja
}

function spawnEnemy(type, lane){
  const e=ENEMIES[type], D=DF(), hp=Math.round(e.hp*D.ehp);
  G.enemies.push({ type, x:W+40, y:laneY(lane), lane,
    hp, max:hp, spd:e.spd*D.espd*(0.9+Math.random()*0.2), smoke:0, flash:0 });
  G.spawned++;
}
function spawnBoss(){
  const e=ENEMIES.boss, lane=2, D=DF(), hp=Math.round(e.hp*D.ehp);
  const b={ type:'boss', x:W+130, y:laneY(lane), lane, hp, max:hp,
            spd:e.spd*D.espd, smoke:0, flash:0, boss:true, phase:0, atkCool:2.2, summonCool:9 };
  G.enemies.push(b); G.boss=b; G.spawned++;
  G.banner={ text:'ALMIRANTE COCHRANE', sub:'¡Bombardea tus defensas y convoca refuerzos!', t:3.0 };
}
/* Convoca n aliados a carriles aleatorios (mezcla de lanchas y, a veces, una fragata) */
function bossSummon(n, heavy){
  const lanes=[0,1,2,3,4].sort(()=>Math.random()-0.5).slice(0,n);
  for(let i=0;i<lanes.length;i++) spawnEnemy(i===0 && heavy ? heavy : 'raider', lanes[i]);
  G.floats.push({ x:W/2, y:64, txt:'¡El Cochrane convoca refuerzos!', col:'#ff7a4a', t:1.7, vy:-14 });
  if(window.SND) SND.bossAlarm();
}

function damage(en,amt){
  en.hp-=amt; en.flash=0.12;
  if(window.SND) SND.hit();
  if(en.boss){
    const r=en.hp/en.max;
    if(r<=0.75 && en.phase<1){ en.phase=1; bossSummon(3); }
    else if(r<=0.50 && en.phase<2){ en.phase=2; bossSummon(4,'frigate'); }
    else if(r<=0.25 && en.phase<3){ en.phase=3; bossSummon(4,'armored'); }
  }
  if(en.hp<=0 && !en.dead){
    en.dead=true; const e=ENEMIES[en.type];
    const rw=Math.max(1,Math.round(e.reward*DF().reward));   // recompensa escalada por dificultad
    G.resources+=rw;
    // combo: solo multiplica el PUNTAJE (los recursos quedan intactos)
    const prevMult=Math.min(4,1+Math.floor(G.combo/3)*0.5);
    G.combo++; G.comboT=2.2; G.comboBest=Math.max(G.comboBest,G.combo);
    const mult=Math.min(4,1+Math.floor(G.combo/3)*0.5);
    G.score+=Math.round(rw*mult); G.killed++;
    PROG.data.stats.sunk++;
    ACH.unlock('first_blood'); if(PROG.data.stats.sunk>=50) ACH.unlock('centurion');
    if(mult>=4) ACH.unlock('combo4');   // ×4 real (combo ≥18), coherente con la medalla
    pushKillFloat(en, rw, mult);
    if(mult>prevMult && (mult===1.5||mult===2||mult===3||mult===4)) comboBanner(mult);
    if(en.boss){
      PROG.data.stats.bosses++; ACH.unlock('cochrane');
      G.boss=null;
      for(let i=0;i<10;i++){
        const ox=en.x+(Math.random()*2-1)*70, oy=en.y+(Math.random()*2-1)*36;
        G.fx.push({ kind:'boom', x:ox, y:oy, t:0.4+Math.random()*0.5, max:0.9, scale:1.0+Math.random()*0.8 });
      }
      G.floats.push({ x:en.x, y:en.y-30, txt:'¡COCHRANE HUNDIDO!', col:'#ffd24d', t:2.2, vy:-16 });
      if(window.SND) SND.bossDown();
    } else {
      boom(en.x,en.y, en.type==='armored'?1.2:0.85);
      if(window.SND) SND.explode(en.type);
    }
    syncHUD();
  }
}
function boom(x,y,scale){ G.fx.push({ kind:'boom', x,y, t:0.4, max:0.4, scale }); }

/* El jefe dispara a una defensa: haz rojo + daño (puede destruirla) */
function bossAttackTower(tw){
  if(!G.boss) return;
  G.fx.push({ kind:'beam', x:G.boss.x, y:G.boss.y-12, x2:tw.x, y2:tw.y-6, t:0.2, max:0.2 });
  G.fx.push({ kind:'flash', x:tw.x, y:tw.y-6, t:.12, max:.12 });
  for(let i=0;i<6;i++) G.fx.push({ kind:'spark', x:tw.x, y:tw.y, vx:(Math.random()-.5)*120, vy:(Math.random()-.5)*120, t:.4, max:.4, col:'#ff7a4a' });
  boom(tw.x, tw.y, 0.5);
  if(window.SND) SND.fortHit();
  damageTower(tw, BOSS_ATK_DMG);
}
function damageTower(t, amt){
  t.hp=(t.hp==null?TOWERS[t.type].maxhp:t.hp)-amt;
  if(t.hp<=0){
    G.towers=G.towers.filter(o=>o!==t);
    if(G.selTower===t) G.selTower=null;
    G.floats.push({ x:t.x, y:t.y-18, txt:'¡Defensa destruida!', col:'#e0563a', t:1.4, vy:-24 });
    for(let i=0;i<12;i++) G.fx.push({ kind:'spark', x:t.x, y:t.y, vx:(Math.random()-.5)*150, vy:(Math.random()-.5)*150, t:.5, max:.5, col:'#e0563a' });
    boom(t.x, t.y, 1.0);
  }
}

/* =================================================================
   RENDER
   ================================================================= */
const cv=$('board'), ctx=cv.getContext('2d');
ctx.imageSmoothingEnabled=false;

function render(){
  ctx.save();
  drawSea();
  drawLanes();
  drawFort();
  drawPreview();
  // si la torre seleccionada ya no existe (vendida), limpiar
  if(G.selTower && !G.towers.includes(G.selTower)) G.selTower=null;
  if(G.selTower) drawTowerRange(G.selTower);
  // ordenar por Y para profundidad
  const tw=[...G.towers].sort((a,b)=>a.y-b.y);
  for(const t of tw) drawTower(t);
  for(const en of [...G.enemies].sort((a,b)=>a.y-b.y)) drawEnemy(en);
  for(const p of G.projectiles) drawProjectile(p);
  drawFX();
  drawFloats();
  ctx.restore();
  // efecto de daño/alerta del fuerte: resplandor direccional + latido de vida baja
  drawFortAlert();
  // destello dorado de la Furia de Grau
  if(G.goldFlash>0){ ctx.fillStyle='rgba(255,210,90,'+(G.goldFlash*0.55)+')'; ctx.fillRect(0,0,W,H); }
  // celebración verde al superar una oleada
  if(G.waveCelebrate>0){ ctx.fillStyle='rgba(95,207,138,'+(G.waveCelebrate*0.22)+')'; ctx.fillRect(0,0,W,H); }
  drawNextWave();        // vista previa de la próxima oleada (prep / respiro)
  drawBossBar();
  if(G.selTower) drawTowerPanel(G.selTower); else towerPanelHit=null;   // panel de inspección encima de todo
  drawBanner();
}

/* Barra de vida del JEFE (fija arriba) */
function drawBossBar(){
  if(!G.boss) return;
  const b=G.boss, r=clamp(b.hp/b.max,0,1);
  const bw=560, x=(W-bw)/2, y=18;
  ctx.save();
  ctx.fillStyle='rgba(8,16,22,0.82)'; ctx.fillRect(x-4,y-4,bw+8,30);
  ctx.fillStyle='#3a1414'; ctx.fillRect(x,y,bw,18);
  const grad=ctx.createLinearGradient(x,0,x+bw,0);
  grad.addColorStop(0,'#e0563a'); grad.addColorStop(1,'#ff9a4a');
  ctx.fillStyle=grad; ctx.fillRect(x,y,bw*r,18);
  ctx.strokeStyle='#c79a4b'; ctx.lineWidth=2; ctx.strokeRect(x,y,bw,18);
  ctx.fillStyle='#ece3cf'; ctx.font='bold 12px '+css('--mono'); ctx.textAlign='center';
  ctx.fillText('⚓ ALMIRANTE COCHRANE  ·  BLINDADO ENEMIGO', W/2, y+13);
  ctx.textAlign='left'; ctx.restore();
}

/* ---------- Escenarios marinos (uno por nivel) ---------- */
const SCENES=[
  { sea:['#15445e','#0f314a','#0a2436'], wave:'rgba(150,200,224,0.12)', glint:'rgba(170,214,236,0.18)',
    sun:{x:830,y:120,r:58,c:'rgba(255,226,172,0.55)',core:'rgba(255,238,200,0.9)'}, agit:1.0 },
  { sea:['#3a2a46','#2a2040','#171430'], wave:'rgba(255,170,120,0.13)', glint:'rgba(255,194,140,0.20)',
    sun:{x:200,y:150,r:78,c:'rgba(255,150,90,0.5)',core:'rgba(255,196,130,0.9)'}, agit:1.4 },
  { sea:['#0c2234','#08182a','#060f1c'], wave:'rgba(120,170,210,0.10)', glint:'rgba(120,160,200,0.13)',
    moon:{x:790,y:108,r:42,c:'rgba(200,216,240,0.6)',core:'rgba(232,240,252,0.95)'}, storm:true, agit:1.8 },
];
let seaT=0, flashStorm=0;
function paintSea(sc, agitate){
  const g=ctx.createLinearGradient(0,0,0,H);
  g.addColorStop(0,sc.sea[0]); g.addColorStop(0.5,sc.sea[1]); g.addColorStop(1,sc.sea[2]);
  ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
  const body=sc.sun||sc.moon;
  if(body){ const rg=ctx.createRadialGradient(body.x,body.y,2,body.x,body.y,body.r*2.4);
    rg.addColorStop(0,body.c); rg.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=rg; ctx.beginPath(); ctx.arc(body.x,body.y,body.r*2.4,0,Math.PI*2); ctx.fill();
    ctx.fillStyle=body.core; ctx.beginPath(); ctx.arc(body.x,body.y,body.r*0.5,0,Math.PI*2); ctx.fill(); }
  const amp=4*(agitate||sc.agit||1);
  ctx.strokeStyle=sc.wave; ctx.lineWidth=2;
  for(let row=0; row<14; row++){
    const y0=row*44+20; ctx.beginPath();
    for(let x=0;x<=W;x+=24){ const y=y0+Math.sin((x*0.018)+(seaT*1.4)+row)*amp; x===0?ctx.moveTo(x,y):ctx.lineTo(x,y); }
    ctx.stroke();
  }
  ctx.fillStyle=sc.glint;
  for(let i=0;i<26;i++){ const x=((i*137+seaT*40)%W), y=((i*83)%H); ctx.fillRect(x,y,3,1); }
  if(sc.storm){
    if(flashStorm>0) flashStorm-=0.04;
    else if(Math.random()<0.004){ flashStorm=1; if(G.screen==='play'){ if(window.AUD) AUD.sfx('thunder'); else if(window.SND) SND.thunder(); } }  // trueno sincronizado al relámpago
    if(flashStorm>0){ ctx.fillStyle='rgba(210,224,255,'+(flashStorm*0.22)+')'; ctx.fillRect(0,0,W,H); }
  }
}
function drawSea(){ seaT+=0.016; paintSea(SCENES[clamp(G.levelIdx,0,2)]); }

/* ---------- Helpers cinemáticos ---------- */
function vignette(s){ const g=ctx.createRadialGradient(W/2,H/2,H*0.28,W/2,H/2,H*0.88);
  g.addColorStop(0,'rgba(0,0,0,0)'); g.addColorStop(1,'rgba(0,0,0,'+(s||0.6)+')'); ctx.fillStyle=g; ctx.fillRect(0,0,W,H); }
function panel(x,y,w,h){ ctx.fillStyle='rgba(8,16,22,0.74)'; ctx.fillRect(x,y,w,h);
  ctx.strokeStyle='rgba(199,154,75,0.55)'; ctx.lineWidth=1.5; ctx.strokeRect(x,y,w,h); }
function showCine(id){ ['introUI','rescueUI','rescueNext','creditsUI'].forEach(o=>$(o).classList.toggle('show', o===id)); }
function hideCine(){ ['introUI','rescueUI','rescueNext','creditsUI'].forEach(o=>$(o).classList.remove('show')); }
function goToMenu(){ G.screen='menu'; hideCine(); showOverlay('ovMenu');
  PROG.renderMenu(); ACH.renderGallery('achGrid');
  if(window.AUD) AUD.playMenu(); if(window.SND) SND.duck(1); }   // música de menú

/* ===================================================================
   ESCENA 1 · INTRO CINEMÁTICA (rostro de Miguel Grau)
   =================================================================== */
let introT=0;
function startIntro(){ G.screen='intro'; introT=0; seaT=0; hideOverlays(); showCine('introUI'); }
function updateIntro(dt){ introT+=dt; seaT+=0.016; }
function renderIntro(){
  paintSea(SCENES[2], 1.2); vignette(0.72);
  const t=introT, img=IMG.grau, aw=204, ah=img.height*(aw/img.width);
  const pa=clamp((t-0.3)/1.3,0,1), py=120-(1-pa)*24;
  ctx.save(); ctx.globalAlpha=pa;
  const hg=ctx.createRadialGradient(W/2,py+ah*0.42,16,W/2,py+ah*0.42,210);
  hg.addColorStop(0,'rgba(199,154,75,0.28)'); hg.addColorStop(1,'rgba(0,0,0,0)');
  ctx.fillStyle=hg; ctx.fillRect(W/2-230,py-50,460,ah+130);
  ctx.imageSmoothingEnabled=false; ctx.drawImage(img, W/2-aw/2, py, aw, ah);
  ctx.restore();
  ctx.textAlign='center';
  const na=clamp((t-1.5)/1.0,0,1);
  ctx.globalAlpha=na; ctx.fillStyle='#ece3cf'; ctx.font='bold 42px '+css('--serif');
  ctx.fillText('MIGUEL GRAU SEMINARIO', W/2, py+ah+56);
  ctx.fillStyle='#c79a4b'; ctx.font='italic 24px '+css('--serif');
  ctx.fillText('El Caballero de los Mares', W/2, py+ah+88);
  const qa=clamp((t-2.7)/1.1,0,1);
  ctx.globalAlpha=qa; ctx.fillStyle='rgba(236,227,207,0.92)'; ctx.font='17px '+css('--sans');
  ctx.fillText('1834 – 1879  ·  Comandante del monitor Huáscar', W/2, py+ah+116);
  ctx.globalAlpha=1; ctx.textAlign='left';
}

/* ===================================================================
   ESCENA 2 · LA DECISIÓN DEL RESCATE (tras vencer al jefe)
   =================================================================== */
let rescT=0, rescPhase='choice', rescDecision=null, castaways=[];
function startRescue(){
  G.screen='rescue'; rescT=0; rescPhase='choice'; rescDecision=null; seaT=0; hideOverlays();
  // victoria de campaña: guardar récord/estadísticas (esta ruta no pasa por endGame)
  PROG.data.stats.bestLevel=clamp(Math.max(PROG.data.stats.bestLevel,3),0,3);
  if(G.score>PROG.data.record){ PROG.data.record=G.score; if(G.playerName) PROG.data.name=G.playerName; }
  PROG.save();
  // logros de fin de campaña
  ACH.unlock('defender');
  if(!G.fortHitThisLevel) ACH.unlock('survivor');
  if(G.diff==='dificil') ACH.unlock('hard_win');
  ACH.renderGallery('achGridEnd');
  if(window.AUD) AUD.combatEnd();
  castaways=[];
  for(let i=0;i<6;i++) castaways.push({ x:340+Math.random()*540, y:300+Math.random()*210, bob:Math.random()*6, rescued:false, ry:0 });
  showCine('rescueUI');
}
function decideRescue(yes){ rescDecision=yes; rescPhase='acting'; rescT=0; hideCine();
  if(yes) ACH.unlock('caballero');
  if(window.SND){ yes?SND.waveClear():SND.hit(); } }
function updateRescue(dt){ rescT+=dt; seaT+=0.016;
  if(rescPhase==='acting'){
    for(let i=0;i<castaways.length;i++){ if(rescT>0.5+i*0.32) castaways[i].rescued=true; }
    if(rescT>0.5+castaways.length*0.32+1.4){ rescPhase='message'; rescT=0; showCine('rescueNext'); }
  } }
function renderRescue(){
  paintSea(SCENES[2], 1.0); vignette(0.5);
  ctx.imageSmoothingEnabled=false;
  const hu=IMG.huascar, hw=156, hh=hu.height*(hw/hu.width);
  let hx=W-hw-30; if(rescPhase==='acting'&&!rescDecision) hx -= rescT*40;   // si ignora, se aleja
  ctx.drawImage(hu, hx, H/2-hh/2+30, hw, hh);
  for(const c of castaways){
    const img=IMG.castaway, cw=58, ch=img.height*(cw/img.width);
    let yy=c.y+Math.sin(seaT*2+c.bob)*3;
    if(c.rescued && rescDecision){ c.ry+=2.4; yy-=c.ry; ctx.globalAlpha=clamp(1-c.ry/180,0,1); if(yy<-ch){ctx.globalAlpha=1;continue;} }
    ctx.drawImage(img, c.x-cw/2, yy-ch/2, cw, ch); ctx.globalAlpha=1;
  }
  ctx.textAlign='center';
  if(rescPhase==='choice'){
    panel(W/2-400,18,800,96);
    ctx.fillStyle='#c79a4b'; ctx.font='bold 25px '+css('--serif');
    ctx.fillText('Hay náufragos enemigos en el mar', W/2, 50);
    ctx.fillStyle='#ece3cf'; ctx.font='16px '+css('--sans');
    ctx.fillText('La escuadra fue repelida, pero marinos enemigos luchan por sobrevivir entre los restos.', W/2, 78);
    ctx.fillStyle='#c79a4b'; ctx.fillText('Como comandante del Huáscar, ¿qué ordenas?', W/2, 102);
  } else if(rescPhase==='acting'){
    ctx.fillStyle='#ece3cf'; ctx.font='bold 24px '+css('--serif');
    ctx.fillText(rescDecision?'«¡Echen los botes! ¡Salven a esos hombres!»':'El Huáscar sigue su rumbo…', W/2, 54);
  } else {
    panel(W/2-420,16,840,156);
    ctx.fillStyle='#c79a4b'; ctx.font='bold 25px '+css('--serif');
    ctx.fillText('El Caballero de los Mares', W/2, 46);
    ctx.fillStyle='#ece3cf'; ctx.font='15px '+css('--sans');
    const msg = rescDecision
      ? ['Has honrado el gesto real de Grau. Tras el Combate de Iquique (21 de mayo de 1879), el Huáscar',
         'rescató a los sobrevivientes de la corbeta Esmeralda. Grau devolvió a la viuda del capitán Arturo',
         'Prat sus pertenencias, junto a una carta de condolencia. Esa humanidad en plena guerra lo hizo leyenda.']
      : ['En la historia real, Grau SÍ ordenó el rescate. Tras hundir a la Esmeralda en Iquique, salvó a sus',
         'sobrevivientes y devolvió a la viuda del capitán Prat sus pertenencias con una carta de condolencia.',
         'Esa humanidad, aun hacia el adversario, es la razón por la que se le recuerda como Caballero de los Mares.'];
    msg.forEach((l,i)=>ctx.fillText(l, W/2, 80+i*26));
  }
  ctx.textAlign='left';
}

/* ===================================================================
   ESCENA 3 · CRÉDITOS (la guerra real y la vida de Grau)
   =================================================================== */
let credY=0, credEnd=0;
let CREDITS=[];
function buildCredits(){
  const autor = 'Felipe Valentino Calderón Hurtado';   // autor del trabajo (fijo al final de los créditos)
  CREDITS=[
    {t:'h1', s:'DEFENSA DEL HUÁSCAR'},
    {t:'h2', s:'Oleadas del Pacífico'},
    {t:'sp'},{t:'sp'},
    {t:'h3', s:'LA GUERRA DEL PACÍFICO  ·  1879–1884'},
    {t:'p', s:'Chile se enfrentó a la alianza de Perú y Bolivia por el control de los ricos'},
    {t:'p', s:'territorios salitreros del desierto de Atacama. El dominio del mar fue decisivo:'},
    {t:'p', s:'de él dependía el transporte de tropas y suministros a lo largo de la costa.'},
    {t:'p', s:'La campaña naval de 1879 marcó el rumbo de toda la contienda.'},
    {t:'sp'},
    {t:'h3', s:'MIGUEL GRAU SEMINARIO'},
    {t:'p', s:'Nació en Piura en 1834. Marino de carrera, asumió el mando del monitor Huáscar.'},
    {t:'p', s:'Durante casi seis meses hostigó a la escuadra chilena, capturó naves y retrasó'},
    {t:'p', s:'el desembarco invasor, manteniendo en vilo a toda una flota muy superior.'},
    {t:'p', s:'En el Combate de Iquique (21 may 1879) rescató a los náufragos de la Esmeralda'},
    {t:'p', s:'y devolvió a la viuda del capitán Arturo Prat sus pertenencias y una carta.'},
    {t:'q', s:'Ese gesto le valió el título de "Caballero de los Mares".'},
    {t:'sp'},
    {t:'h3', s:'EL COMBATE DE ANGAMOS  ·  8 OCT 1879'},
    {t:'p', s:'Cerca de Punta Angamos, una escuadra chilena superior —con los blindados'},
    {t:'p', s:'Cochrane y Blanco Encalada— rodeó al Huáscar. Grau cayó al inicio del combate,'},
    {t:'p', s:'alcanzado en la torre de mando, y el monitor fue finalmente capturado.'},
    {t:'sp'},
    {t:'h3', s:'EL LEGADO'},
    {t:'p', s:'El Huáscar se conserva hoy como buque museo en Talcahuano, Chile.'},
    {t:'p', s:'Miguel Grau fue reconocido como el "Peruano del Milenio". Su entrega y'},
    {t:'p', s:'caballerosidad lo convirtieron en símbolo eterno del valor del Perú.'},
    {t:'sp'},
    {t:'h3', s:'BIBLIOGRAFÍA'},
    {t:'p', s:'Basadre, J. — Historia de la República del Perú.'},
    {t:'p', s:'Marina de Guerra del Perú — Reseña histórica del Combate de Angamos.'},
    {t:'sp'},{t:'sp'},
    {t:'h3', s:'UN HOMENAJE CREADO POR'},
    {t:'au', s:autor},
    {t:'sp'},{t:'sp'},
    {t:'fin', s:'⚓  FIN  ⚓'},
    {t:'q', s:'"...combatir hasta el fin."'},
  ];
}
function blockH(b){ return {h1:60,h2:44,h3:52,p:25,sp:18,q:36,au:42,fin:80}[b.t]||25; }
function startCredits(){ buildCredits(); G.screen='credits'; seaT=0; credY=H+30;
  credEnd=CREDITS.reduce((a,b)=>a+blockH(b),0); hideCine(); showCine('creditsUI');
  if(window.SND){ SND.win(); }
  if(window.AUD){ AUD.creditsBed(); AUD.playNarration(); }   // voz del narrador + fondo suave
}
function updateCredits(dt){ seaT+=0.016;
  const floor=-(credEnd-H*0.4); let spd=30;
  const a=window.AUD?AUD.narrationEl():null;
  if(a && !a._missing && a.duration && a.duration>1 && !a.paused){
    const remTime=Math.max(0.4, a.duration - a.currentTime);
    spd=Math.max(8,(credY-floor)/remTime);
  }
  if(credY>floor) credY-=spd*dt; }   // se detiene al final
function renderCredits(){
  paintSea(SCENES[0],0.6); vignette(0.55);
  ctx.textAlign='center'; let y=credY;
  for(const b of CREDITS){ y+=blockH(b); if(y>-20 && y<H+40) drawCreditBlock(b,y); }
  ctx.textAlign='left';
}
function drawCreditBlock(b,y){
  if(b.t==='h1'){ ctx.fillStyle='#c79a4b'; ctx.font='bold 46px '+css('--serif'); ctx.fillText(b.s,W/2,y); }
  else if(b.t==='h2'){ ctx.fillStyle='#ece3cf'; ctx.font='italic 26px '+css('--serif'); ctx.fillText(b.s,W/2,y); }
  else if(b.t==='h3'){ ctx.fillStyle='#c79a4b'; ctx.font='bold 23px '+css('--serif'); ctx.fillText(b.s,W/2,y); }
  else if(b.t==='q'){ ctx.fillStyle='rgba(236,227,207,0.9)'; ctx.font='italic 19px '+css('--serif'); ctx.fillText(b.s,W/2,y); }
  else if(b.t==='au'){ ctx.fillStyle='#ffd24d'; ctx.font='bold 26px '+css('--sans'); ctx.fillText(b.s,W/2,y); }
  else if(b.t==='fin'){ ctx.fillStyle='#c79a4b'; ctx.font='bold 40px '+css('--serif'); ctx.fillText(b.s,W/2,y); }
  else if(b.t==='sp'){}
  else { ctx.fillStyle='rgba(236,227,207,0.86)'; ctx.font='16px '+css('--sans'); ctx.fillText(b.s,W/2,y); }
}

function drawLanes(){
  // separadores de carril (horizontales)
  for(let i=1;i<LANES;i++){
    const y=i*laneH;
    ctx.strokeStyle='rgba(8,18,28,0.35)'; ctx.lineWidth=2;
    ctx.setLineDash([10,10]); ctx.beginPath();
    ctx.moveTo(gridX0,y); ctx.lineTo(W,y); ctx.stroke(); ctx.setLineDash([]);
  }
  if(G.screen!=='play') return;
  // --- cuadrícula tipo ajedrez (muy disimulada) ---
  for(let c=0;c<COLS;c++){
    const x=gridX0+c*cellW;
    for(let l=0;l<LANES;l++){                      // tablero de tono alterno, casi imperceptible
      if((c+l)%2===0){ ctx.fillStyle='rgba(236,227,207,0.035)'; ctx.fillRect(x, l*laneH, cellW, laneH); }
    }
    if(c>0){ ctx.strokeStyle='rgba(8,18,28,0.16)'; ctx.lineWidth=1; ctx.setLineDash([6,8]);
      ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,H); ctx.stroke(); ctx.setLineDash([]); }
  }
  // etiquetas discretas: columnas A–G arriba, filas 1–5 a la izquierda
  ctx.fillStyle='rgba(236,227,207,0.17)'; ctx.font='bold 13px '+css('--mono');
  ctx.textAlign='center';
  for(let c=0;c<COLS;c++) ctx.fillText(COLW[c], cellCX(c), 16);
  ctx.textAlign='left';
  for(let l=0;l<LANES;l++) ctx.fillText(String(l+1), gridX0+5, l*laneH+18);
}

function drawFort(){
  const f=IMG.fort; const fh=H; const fw=f.width*(fh/f.height);
  ctx.drawImage(f, 0, 0, fw, fh);
  // barra de vida sobre el fuerte
  const r=G.fortHP/G.fortMax;
  ctx.fillStyle='rgba(8,16,22,0.8)'; ctx.fillRect(10,8,118,12);
  ctx.fillStyle = r>0.5?'#5fcf8a':r>0.25?'#e0a23a':'#e0563a';
  ctx.fillRect(12,10,114*r,8);
  ctx.fillStyle='#ece3cf'; ctx.font='bold 11px '+css('--mono');
}
function css(v){ return getComputedStyle(document.documentElement).getPropertyValue(v)||'monospace'; }

function spr(img, cx, cy, scaleW){
  const w=scaleW, h=img.height*(w/img.width);
  ctx.drawImage(img, cx-w/2, cy-h/2, w, h);
}

function drawTower(t){
  const def=TOWERS[t.type]; const img=IMG[def.spr];
  const sx=t.x - (t.recoil>0? t.recoil*60:0);   // retroceso
  const sz = t.type==='huascar'?96:80;
  // anillo dorado pulsante si está seleccionada
  if(t===G.selTower){
    const pp=0.5+0.5*Math.sin(seaT*6);
    ctx.strokeStyle='rgba(199,154,75,'+(0.5+pp*0.4)+')'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.ellipse(t.x, t.y+22, sz*0.46, 11, 0,0,Math.PI*2); ctx.stroke();
  }
  // base/sombra
  ctx.fillStyle='rgba(0,0,0,0.18)'; ctx.beginPath();
  ctx.ellipse(t.x, t.y+22, sz*0.4, 8, 0,0,Math.PI*2); ctx.fill();
  // aparición (crece). Fuera de combate (preparación/pausa) se ve a tamaño completo
  const grow=(G.running && G.phase==='combat') ? Math.min(1, t.born/0.25) : 1;
  spr(img, sx, t.y-4, sz*grow);
  // barra de vida (solo si la defensa está dañada, p.ej. por el jefe)
  if(t.maxhp && t.hp!=null && t.hp<t.maxhp){
    const r=clamp(t.hp/t.maxhp,0,1), bw=sz*0.5;
    ctx.fillStyle='rgba(8,16,22,0.85)'; ctx.fillRect(t.x-bw/2, t.y-24, bw, 4);
    ctx.fillStyle = r>0.5?'#5fcf8a':r>0.25?'#e0a23a':'#e0563a';
    ctx.fillRect(t.x-bw/2, t.y-24, bw*r, 4);
  }
  // pips de nivel (estrellas doradas bajo la torre)
  const lvl=t.lvl||1;
  if(lvl>1){
    const pw=8, gap=3, totalW=lvl*pw+(lvl-1)*gap, x0=t.x-totalW/2;
    for(let i=0;i<lvl;i++){
      ctx.fillStyle='#c79a4b';
      ctx.fillRect(x0+i*(pw+gap), t.y+26, pw, 3);
    }
  }
}

/* Rango de la torre seleccionada (estilo dorado, como drawPreview) */
function drawTowerRange(t){
  const st=towerStat(t);
  ctx.strokeStyle='rgba(199,154,75,0.45)'; ctx.lineWidth=2;
  ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.lineTo(Math.min(W,t.x+st.range), t.y); ctx.stroke();
  ctx.fillStyle='rgba(199,154,75,0.10)';
  ctx.fillRect(t.x, t.lane*laneH+2, Math.min(W,t.x+st.range)-t.x, laneH-4);
  ctx.fillStyle='rgba(199,154,75,0.5)';
  ctx.fillRect(Math.min(W,t.x+st.range)-2, t.y-laneH/2+6, 2, laneH-12);
}

/* Panel de inspección de la torre seleccionada (stats + Mejorar / Vender) */
function drawTowerPanel(t){
  const def=TOWERS[t.type], st=towerStat(t), lvl=t.lvl||1;
  const cost=upgradeCost(t), canUp=cost!=null && G.resources>=cost;
  const nxt = cost!=null ? towerStat({type:t.type, lvl:lvl+1}) : null;   // stats del siguiente nivel
  const pw=236, ph=146;
  let px=clamp(t.x-pw/2, 8, W-pw-8);
  let py=t.y-laneH/2-ph-8; if(py<6) py=t.y+laneH/2+8;       // arriba; si no cabe, abajo
  py=clamp(py, 6, H-ph-6);
  // marco
  panel(px,py,pw,ph);
  ctx.fillStyle='rgba(199,154,75,0.10)'; ctx.fillRect(px+1,py+1,pw-2,30);   // cabecera
  ctx.textAlign='left';
  // título + estrellas
  ctx.fillStyle='#c79a4b'; ctx.font='bold 15px '+css('--serif');
  ctx.fillText(def.name, px+12, py+21);
  let stars=''; for(let i=0;i<MAXLVL;i++) stars+= i<lvl?'★':'☆';
  ctx.textAlign='right'; ctx.fillStyle='#ffd24d'; ctx.font='13px '+css('--mono');
  ctx.fillText(stars, px+pw-12, py+21); ctx.textAlign='left';
  // tabla de stats: actual → siguiente
  const row=(label, val, nv, y, fmt)=>{
    ctx.fillStyle='#8fa6b3'; ctx.font='11px '+css('--mono'); ctx.fillText(label, px+12, y);
    ctx.fillStyle='#ece3cf'; ctx.font='bold 12px '+css('--mono'); ctx.textAlign='right';
    ctx.fillText(fmt?fmt(val):val, px+128, y); ctx.textAlign='left';
    if(nv!=null && nv!==val){ ctx.fillStyle='#5fcf8a'; ctx.font='bold 12px '+css('--mono');
      ctx.fillText('→ '+(fmt?fmt(nv):nv), px+150, y); }
  };
  row('Daño',     st.dmg,                 nxt&&nxt.dmg,                 py+50);
  row('Alcance',  st.range,               nxt&&nxt.range,              py+68);
  row('Cadencia', (1/st.cd).toFixed(2)+'/s', nxt&&((1/nxt.cd).toFixed(2)+'/s'), py+86);
  if(st.splash>0) row('Área', st.splash, nxt&&nxt.splash, py+104);
  // botones
  const bw=(pw-30)/2, bh=26, by=py+ph-bh-10, bx1=px+12, bx2=px+18+bw;
  ctx.font='bold 11px '+css('--mono'); ctx.textAlign='center';
  // Mejorar
  ctx.fillStyle = (cost==null)?'#13344a' : canUp?'#1c5a36':'#2a3b46';
  ctx.fillRect(bx1,by,bw,bh);
  ctx.strokeStyle = canUp?'rgba(95,207,138,0.8)':'rgba(199,154,75,0.45)'; ctx.lineWidth=1.5; ctx.strokeRect(bx1,by,bw,bh);
  ctx.fillStyle = (cost==null)?'#9fb3bf' : canUp?'#ece3cf':'#7f95a3';
  ctx.fillText(cost==null?'NIVEL MÁX':('▲ Mejorar  S/.'+cost), bx1+bw/2, by+13);
  if(cost!=null){ ctx.fillStyle='#7f95a3'; ctx.font='9px '+css('--mono'); ctx.fillText('tecla U', bx1+bw/2, by+23); ctx.font='bold 11px '+css('--mono'); }
  // Vender
  ctx.fillStyle='#3a1f1c'; ctx.fillRect(bx2,by,bw,bh);
  ctx.strokeStyle='rgba(224,86,58,0.7)'; ctx.lineWidth=1.5; ctx.strokeRect(bx2,by,bw,bh);
  ctx.fillStyle='#f0c3b6'; ctx.fillText('✖ Vender  +S/.'+sellValue(t), bx2+bw/2, by+13);
  ctx.fillStyle='#a8746a'; ctx.font='9px '+css('--mono'); ctx.fillText('tecla V', bx2+bw/2, by+23);
  ctx.textAlign='left';
  // guardar rects para el hit-test del clic
  towerPanelHit={ up:{x:bx1,y:by,w:bw,h:bh}, sell:{x:bx2,y:by,w:bw,h:bh} };
}

function drawEnemy(en){
  const e=ENEMIES[en.type]; const img=IMG[e.spr];
  ctx.fillStyle='rgba(0,0,0,0.20)'; ctx.beginPath();
  ctx.ellipse(en.x, en.y+(en.boss?42:20), e.w*0.42, en.boss?12:7, 0,0,Math.PI*2); ctx.fill();
  drawSpr(en);                       // sprite (tinteado si e.tint, p.ej. Coracero azul-acero)
  if(en.flash>0){ // destello blanco al recibir daño
    en.flash-=0.016;
    ctx.globalCompositeOperation='lighter';
    ctx.globalAlpha=Math.max(0,en.flash*2); spr(img, en.x, en.y, e.w);
    ctx.globalAlpha=1; ctx.globalCompositeOperation='source-over';
  }
  if(!en.boss){
    const r=clamp(en.hp/en.max,0,1), bw=e.w*0.7;
    ctx.fillStyle='rgba(8,16,22,0.85)'; ctx.fillRect(en.x-bw/2, en.y-e.h/2-10, bw, 6);
    ctx.fillStyle = r>0.5?'#5fcf8a':r>0.25?'#e0a23a':'#e0563a';
    ctx.fillRect(en.x-bw/2+1, en.y-e.h/2-9, (bw-2)*r, 4);
  }
}

function drawProjectile(p){
  const img=IMG[p.spr];
  if(p.spr==='shell'){
    let ang=0; if(p.tx&&!p.tx.dead){ ang=Math.atan2(p.tx.y-p.y,p.tx.x-p.x); }
    ctx.save(); ctx.translate(p.x,p.y); ctx.rotate(ang);
    ctx.drawImage(img,-img.width/2,-img.height/2,img.width,img.height); ctx.restore();
  } else {
    ctx.drawImage(img, p.x-7, p.y-7, 14,14);
  }
}

function drawFX(){
  for(const k of G.fx){
    const a=k.t/k.max;
    if(k.kind==='boom'){
      const fr = a>0.66?'exp0':a>0.4?'exp1':'exp2';
      const img=IMG[fr]; const s=64*(k.scale||1)*(1.3-a*0.3);
      ctx.globalAlpha=Math.min(1,a*1.6);
      ctx.drawImage(img,k.x-s/2,k.y-s/2,s,s); ctx.globalAlpha=1;
    } else if(k.kind==='flash'){
      ctx.fillStyle='rgba(255,224,150,'+a+')';
      ctx.beginPath(); ctx.arc(k.x,k.y,10*a+4,0,Math.PI*2); ctx.fill();
    } else if(k.kind==='spark'){
      ctx.fillStyle=k.col; ctx.globalAlpha=a; ctx.fillRect(k.x,k.y,3,3); ctx.globalAlpha=1;
    } else if(k.kind==='smoke'){
      ctx.fillStyle='rgba(174,188,196,'+(a*0.4)+')';
      ctx.beginPath(); ctx.arc(k.x,k.y,(1-a)*10+4,0,Math.PI*2); ctx.fill();
    } else if(k.kind==='beam'){     // disparo del jefe a una defensa
      ctx.strokeStyle='rgba(255,120,70,'+(a*0.85)+')'; ctx.lineWidth=3*a+1.5;
      ctx.beginPath(); ctx.moveTo(k.x,k.y); ctx.lineTo(k.x2,k.y2); ctx.stroke();
    }
  }
}

function drawFloats(){
  for(const f of G.floats){
    const a=clamp(f.t,0,1);
    ctx.globalAlpha=a; ctx.fillStyle=f.col;
    ctx.font='bold 16px '+css('--mono'); ctx.textAlign='center';
    ctx.fillText(f.txt, f.x, f.y); ctx.globalAlpha=1; ctx.textAlign='left';
  }
}

function drawPreview(){
  if(G.screen!=='play' || !G.mouse.cell) return;
  const {c,l}=G.mouse.cell; if(c<0||l<0) return;
  const def=TOWERS[G.selected]; const x=cellCX(c), y=laneY(l);
  const ok = !cellOccupied(c,l) && G.resources>=def.cost;
  // casilla
  ctx.fillStyle = ok?'rgba(111,182,207,0.12)':'rgba(224,86,58,0.14)';
  ctx.fillRect(gridX0+c*cellW+2, l*laneH+2, cellW-4, laneH-4);
  ctx.strokeStyle = ok?'rgba(199,154,75,0.8)':'rgba(224,86,58,0.8)';
  ctx.lineWidth=2; ctx.strokeRect(gridX0+c*cellW+2, l*laneH+2, cellW-4, laneH-4);
  // alcance
  ctx.strokeStyle='rgba(199,154,75,0.30)'; ctx.beginPath();
  ctx.moveTo(x, y); ctx.lineTo(Math.min(W,x+def.range), y); ctx.stroke();
  ctx.fillStyle='rgba(199,154,75,0.30)';
  ctx.fillRect(Math.min(W,x+def.range)-2, y-laneH/2+6, 2, laneH-12);
  // fantasma
  ctx.globalAlpha=0.55; spr(IMG[def.spr], x, y-4, def.spr==='huascar'?96:80); ctx.globalAlpha=1;
  // coordenada de la casilla (para referenciarla por voz)
  ctx.fillStyle = ok?'rgba(199,154,75,0.95)':'rgba(224,86,58,0.95)';
  ctx.font='bold 13px '+css('--mono'); ctx.textAlign='center';
  ctx.fillText(COLW[c]+(l+1), x, l*laneH+18); ctx.textAlign='left';
}

/* Vista previa de la próxima oleada (en preparación y en el respiro) */
function drawNextWave(){
  if(G.screen!=='play') return;
  const info=nextWaveComposition(); if(!info) return;
  const types=Object.keys(info.counts).slice(0,5);
  const rows=types.length+(info.boss?1:0);
  const pw=252, ph=40+rows*22, px=W-pw-14, py=78;
  panel(px,py,pw,ph);
  ctx.textAlign='left';
  ctx.fillStyle='#c79a4b'; ctx.font='bold 12px '+css('--mono');
  ctx.fillText('PRÓXIMA OLEADA · '+(info.idx+1)+'/'+G.waveCount, px+12, py+20);
  let yy=py+42;
  for(const ty of types){
    const e=ENEMIES[ty], img=IMG[e.spr];
    if(img){ const iw=30, ih=img.height*(iw/img.width); ctx.drawImage(img, px+12, yy-ih/2-2, iw, ih); }
    ctx.fillStyle='#ece3cf'; ctx.font='13px '+css('--sans');
    ctx.fillText(info.counts[ty]+'x  '+e.name, px+50, yy+2);
    yy+=22;
  }
  if(info.boss){ ctx.fillStyle='#ff7a4a'; ctx.font='bold 12px '+css('--sans');
    ctx.fillText('⚠ ¡Llega el Almirante Cochrane!', px+12, yy+2); }
  ctx.textAlign='left';
}

function drawBanner(){
  if(!G.banner) return;
  const a=clamp(G.banner.t,0,1);
  ctx.save(); ctx.globalAlpha=Math.min(1,a*1.4);
  ctx.textAlign='center';
  ctx.fillStyle='rgba(8,16,22,0.55)'; ctx.fillRect(0,H/2-46,W,92);
  ctx.fillStyle='#c79a4b'; ctx.font='bold 44px '+css('--serif');
  ctx.fillText(G.banner.text, W/2, H/2);
  if(G.banner.sub){ ctx.fillStyle='#ece3cf'; ctx.font='16px '+css('--sans');
    ctx.fillText(G.banner.sub, W/2, H/2+28); }
  ctx.restore(); ctx.textAlign='left';
}

/* =================================================================
   HUD / DOCK
   ================================================================= */
function syncHUD(){
  $('hpTxt').textContent=Math.ceil(G.fortHP);
  $('hpBar').style.width=(G.fortHP/G.fortMax*100)+'%';
  $('resTxt').textContent=Math.floor(G.resources);
  $('lvlTxt').textContent=(G.levelIdx+1)+' / 3';
  $('scoreTxt').textContent=G.score;
  // chip de dificultad
  const dt=$('diffTxt'); if(dt){ dt.textContent=DF().name; dt.style.color=DF().col; }
  if(G.screen==='play'){
    let wt='—';
    if(G.phase==='combat') wt=(G.waveIdx+1)+' / '+G.waveCount;
    else if(G.wavePhase==='rest') wt='Respiro';
    else wt='Preparación';
    $('waveTxt').textContent = wt;
    const wc=$('waveChip'); if(wc) wc.classList.toggle('active', G.phase==='combat');
  }
  syncSpeedBtn();
  syncCombatBtns();
  syncDockSel();
}
function syncDockSel(){
  document.querySelectorAll('.unit').forEach(u=>{
    const ty=u.dataset.type;
    u.classList.toggle('sel', ty===G.selected);
    u.classList.toggle('poor', G.resources<TOWERS[ty].cost);
  });
}
function flashDock(){ const d=$('dock'); d.animate(
  [{boxShadow:'0 0 0 2px #e0563a'},{boxShadow:'0 0 0 0 transparent'}],{duration:400}); }

/* =================================================================
   TOAST (avisos / comandos de voz)
   ================================================================= */
let toastTimer=null;
function toast(html){
  const t=$('voiceToast'); t.innerHTML=html; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.classList.remove('show'),2200);
}

/* =================================================================
   ENTRADA: mouse / teclado
   ================================================================= */
function canvasPos(ev){
  const r=cv.getBoundingClientRect();
  const cx=(ev.touches?ev.touches[0].clientX:ev.clientX)-r.left;
  const cy=(ev.touches?ev.touches[0].clientY:ev.clientY)-r.top;
  return { x:cx*(W/r.width), y:cy*(H/r.height) };
}
cv.addEventListener('mousemove', ev=>{
  const p=canvasPos(ev); G.mouse.x=p.x; G.mouse.y=p.y;
  const c=cellAtX(p.x), l=laneAtY(p.y); G.mouse.cell=(c>=0)?{c,l}:null;
});
cv.addEventListener('mouseleave', ()=>{ G.mouse.cell=null; });
// Rects de los botones del panel de torre (definidos por drawTowerPanel)
let towerPanelHit=null;
function panelHitTest(x,y){
  if(!towerPanelHit) return null;
  for(const k of ['up','sell']){ const r=towerPanelHit[k];
    if(r && x>=r.x && x<=r.x+r.w && y>=r.y && y<=r.y+r.h) return k; }
  return null;
}
function handleClick(ev){
  if(G.screen!=='play') return;
  ev.preventDefault();
  const p=canvasPos(ev);
  // 1) ¿clic sobre los botones Mejorar/Vender del panel?
  if(G.selTower){
    const hit=panelHitTest(p.x,p.y);
    if(hit==='up'){ upgradeTower(G.selTower); return; }
    if(hit==='sell'){ sellTower(G.selTower); return; }
  }
  const c=cellAtX(p.x), l=laneAtY(p.y);
  if(c<0){ G.selTower=null; return; }                      // fuera de la grilla: deseleccionar
  if(cellOccupied(c,l)){ G.selTower=findTower(c,l);         // torre existente: seleccionar/inspeccionar
    if(window.SND) SND.place(); return; }
  if(tryPlace(c,l)) G.selTower=null;                        // casilla libre: colocar defensa
}
cv.addEventListener('click', handleClick);
cv.addEventListener('touchstart', ev=>{
  const p=canvasPos(ev); const c=cellAtX(p.x), l=laneAtY(p.y);
  G.mouse.cell=(c>=0)?{c,l}:null; handleClick(ev);
}, {passive:false});

document.addEventListener('keydown', e=>{
  if(e.target.tagName==='INPUT') return;
  if(e.key==='1'){ G.selected='canon'; syncDockSel(); }
  else if(e.key==='2'){ G.selected='torre'; syncDockSel(); }
  else if(e.key==='3'){ G.selected='huascar'; syncDockSel(); }
  else if(e.key==='Enter'||e.key===' '){
    if(G.screen==='play'&&G.phase==='prep'){ e.preventDefault(); beginCombat(); }
  } else if(e.key==='p'||e.key==='P'){ togglePause(); }
  else if(e.key==='m'||e.key==='M'){ toggleSound(); }
  else if(e.key==='u'||e.key==='U'){ if(G.selTower) upgradeTower(G.selTower); }
  else if(e.key==='v'||e.key==='V'){ if(G.selTower) sellTower(G.selTower); }
  else if(e.key==='f'||e.key==='F'){ toggleSpeed(); }
  else if(e.key==='q'||e.key==='Q'){ furiaDeGrau(); }
  else if(e.key==='h'||e.key==='H'){ repararFuerte(); }
  else if(e.key==='Escape'){ G.selTower=null; }
  else if((e.key==='d'||e.key==='D') && G.screen!=='play'){ cycleDiff(); }
  else if(e.key==='r'||e.key==='R'){ if(G.screen==='play'||G.screen==='menu') PROG.toastRecord(); }
  else if(e.key==='l'||e.key==='L'){ ACH.toastSummary(); }
});

/* Control unificado de sonido (música real + ambiente + efectos + sintetizado) */
let _muted=false;
function toggleSound(){
  _muted=!_muted;
  if(window.SND) SND.setMuted(_muted);
  if(window.AUD) AUD.setOn(!_muted);
  const b=$('soundBtn');
  b.textContent = _muted ? '🔇 Silencio' : '🔊 Sonido';
  b.classList.toggle('on', !_muted);
}

/* =================================================================
   AUDIO  ·  Web Audio API, 100% sintetizado (sin archivos externos)
   ================================================================= */
const SND = (()=>{
  let ctx=null, master=null, musicGain=null, sfxGain=null;
  let enabled=true, musicOn=true, started=false, schedTimer=null, step=0, nextTime=0, masterVol=0.9;
  const BPM=98, beat=60/BPM;
  const CH=[[220.0,261.63,329.63],[174.61,220.0,261.63],[261.63,329.63,392.0],[196.0,246.94,392.0]];
  const BASS=[110.0,87.31,130.81,98.0];

  function init(){
    if(ctx) return;
    const AC=window.AudioContext||window.webkitAudioContext; if(!AC){ enabled=false; return; }
    ctx=new AC();
    master=ctx.createGain(); master.gain.value=masterVol; master.connect(ctx.destination);
    musicGain=ctx.createGain(); musicGain.gain.value=0.0001; musicGain.connect(master);
    sfxGain=ctx.createGain(); sfxGain.gain.value=0.9; sfxGain.connect(master);
  }
  function resume(){ if(ctx && ctx.state==='suspended') ctx.resume(); }
  // La música la maneja AUD (archivo real); aquí solo desbloqueamos el contexto.
  function enableFromGesture(){ init(); resume(); }

  // 'g' puede ser un GainNode o directamente su AudioParam (.gain).
  // Los métodos de rampa solo existen en el AudioParam, así que normalizamos.
  function env(g,t,a,d,peak,sus){ const p=(g&&g.gain)?g.gain:g; p.cancelScheduledValues(t);
    p.setValueAtTime(0.0001,t); p.exponentialRampToValueAtTime(Math.max(0.0001,peak),t+a);
    p.exponentialRampToValueAtTime(Math.max(0.0001,sus||0.0001),t+a+d); }
  function tone(type,freq,t,dur,peak,dest){ if(!ctx)return;
    const o=ctx.createOscillator(),g=ctx.createGain(); o.type=type; o.frequency.setValueAtTime(freq,t);
    o.connect(g); g.connect(dest||sfxGain); env(g,t,0.005,dur,peak||0.3); o.start(t); o.stop(t+dur+0.05); return o; }
  function noise(t,dur,peak,ftype,freq,dest){ if(!ctx)return;
    const n=ctx.createBufferSource(), buf=ctx.createBuffer(1,Math.max(1,ctx.sampleRate*dur),ctx.sampleRate);
    const d=buf.getChannelData(0); for(let i=0;i<d.length;i++) d[i]=Math.random()*2-1; n.buffer=buf;
    const f=ctx.createBiquadFilter(); f.type=ftype||'lowpass'; f.frequency.value=freq||1200;
    const g=ctx.createGain(); env(g,t,0.004,dur,peak||0.3);
    n.connect(f); f.connect(g); g.connect(dest||sfxGain); n.start(t); n.stop(t+dur+0.02); }
  function slide(type,f0,f1,t,dur,peak,dest){ if(!ctx)return;
    const o=ctx.createOscillator(),g=ctx.createGain(); o.type=type;
    o.frequency.setValueAtTime(f0,t); o.frequency.exponentialRampToValueAtTime(f1,t+dur);
    g.gain.setValueAtTime(peak,t); g.gain.exponentialRampToValueAtTime(0.0001,t+dur+0.02);
    o.connect(g); g.connect(dest||sfxGain); o.start(t); o.stop(t+dur+0.05); }

  function scheduleStep(){ if(!ctx)return; const t=nextTime, bar=Math.floor(step/2)%4, chord=CH[bar];
    tone('triangle',BASS[bar],t,beat*0.9,0.16,musicGain);
    if(step%2===0){ for(const f of chord){ const o=ctx.createOscillator(),g=ctx.createGain();
      o.type='sawtooth'; o.frequency.value=f; const lp=ctx.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=900;
      o.connect(lp); lp.connect(g); g.connect(musicGain); env(g,t,0.04,beat*1.8,0.045,0.02); o.start(t); o.stop(t+beat*2); } }
    tone('sine',chord[step%chord.length]*2,t,beat*0.5,0.045,musicGain);
    if(step%2===0) slide('sine',140,45,t,0.16,0.45,musicGain); else noise(t,0.05,0.08,'highpass',6000,musicGain);
    step++; nextTime+=beat; }
  function startMusic(){ if(!ctx||started)return; started=true; step=0; nextTime=ctx.currentTime+0.1;
    musicGain.gain.cancelScheduledValues(ctx.currentTime); musicGain.gain.setValueAtTime(0.0001,ctx.currentTime);
    musicGain.gain.exponentialRampToValueAtTime(0.42,ctx.currentTime+1.6);
    schedTimer=setInterval(()=>{ while(nextTime<ctx.currentTime+0.2) scheduleStep(); },40); }
  function stopMusic(){ if(schedTimer){ clearInterval(schedTimer); schedTimer=null; } started=false;
    if(musicGain&&ctx) musicGain.gain.exponentialRampToValueAtTime(0.0001,ctx.currentTime+0.3); }

  return {
    resume, enableFromGesture, startMusic, stopMusic,
    setMuted(v){ enabled=!v; if(v){ stopMusic(); } else { init(); resume(); } },
    isMuted(){ return !enabled; },
    shoot(type){ if(!enabled||!ctx)return; const t=ctx.currentTime;
      if(type==='canon'){ tone('square',150,t,0.12,0.20); noise(t,0.08,0.10,'lowpass',800); }
      else if(type==='torre'){ tone('triangle',300,t,0.10,0.18); tone('square',220,t,0.07,0.09); }
      else { tone('sawtooth',95,t,0.22,0.24); tone('sine',60,t,0.26,0.16); noise(t,0.12,0.10,'lowpass',500); } },
    hit(){ if(!enabled||!ctx)return; noise(ctx.currentTime,0.04,0.08,'highpass',3000); },
    explode(type){ if(!enabled||!ctx)return; const t=ctx.currentTime;
      noise(t,0.30,0.30,'lowpass',1400); slide('sawtooth',type==='armored'?180:240,40,t,0.3,0.28); },
    fortHit(){ if(!enabled||!ctx)return; const t=ctx.currentTime;
      slide('sine',90,38,t,0.32,0.5); noise(t,0.2,0.18,'lowpass',600); },
    place(){ if(!enabled||!ctx)return; const t=ctx.currentTime; tone('square',520,t,0.06,0.14); tone('square',780,t+0.05,0.06,0.10); },
    waveStart(){ if(!enabled||!ctx)return; const t=ctx.currentTime; tone('sawtooth',330,t,0.18,0.20); tone('sawtooth',440,t+0.12,0.20,0.20); },
    waveClear(){ if(!enabled||!ctx)return; const t=ctx.currentTime; [523,659,784].forEach((f,i)=>tone('triangle',f,t+i*0.09,0.16,0.16)); },
    levelClear(){ if(!enabled||!ctx)return; const t=ctx.currentTime; [523,659,784,1047].forEach((f,i)=>tone('triangle',f,t+i*0.11,0.22,0.18)); },
    bossAlarm(){ if(!enabled||!ctx)return; const t=ctx.currentTime;
      tone('sawtooth',110,t,0.5,0.28); tone('sawtooth',146.8,t+0.25,0.5,0.26); slide('sawtooth',80,70,t,0.8,0.18); },
    bossDown(){ if(!enabled||!ctx)return; const t=ctx.currentTime;
      noise(t,0.8,0.38,'lowpass',1200); slide('sawtooth',300,30,t,0.9,0.36);
      [523,659,784,1047].forEach((f,i)=>tone('triangle',f,t+0.5+i*0.1,0.25,0.16)); },
    win(){ if(!enabled||!ctx)return; const t=ctx.currentTime; [392,523,659,784,1047].forEach((f,i)=>tone('triangle',f,t+i*0.13,0.3,0.2)); },
    lose(){ if(!enabled||!ctx)return; const t=ctx.currentTime; [330,277,220,165].forEach((f,i)=>tone('sawtooth',f,t+i*0.18,0.4,0.18)); stopMusic(); },
    thunder(){ if(!enabled||!ctx)return; const t=ctx.currentTime;
      noise(t,0.06,0.20,'highpass',2200);                 // chasquido del rayo
      noise(t+0.05,1.3,0.34,'lowpass',420);               // retumbar grave que rueda
      slide('sine',70,26,t+0.05,1.1,0.5);                 // sub-grave que cae
      tone('triangle',90,t+0.03,0.45,0.16); },
    isOn(){ return enabled; },
    setVolume(v){ masterVol=clamp(v,0,1); if(master&&ctx) master.gain.setTargetAtTime(masterVol, ctx.currentTime, 0.05); },
    duck(v){ if(musicGain&&ctx) musicGain.gain.setTargetAtTime(0.42*v, ctx.currentTime, 0.3); },
  };
})();
window.SND=SND;

/* =================================================================
   AUDIO POR ARCHIVOS  ·  módulo AUD  (música, ambiente y efectos reales)
   Reproduce los .mp3 de la carpeta /audio y los conecta a CADA jugada.
   Si algún archivo falta, recurre a los efectos sintetizados (SND).
   Requiere un servidor local (no file://) para que el navegador
   autorice la reproducción de los .mp3.
   ----- Mapa de audios -----
     CanonCostero.mp3          → disparo del Cañón costero
     TorreArtillera.mp3        → disparo de la Torre artillada
     HuscarDisparos.mp3        → disparo del Huáscar auxiliar
     FuegoEnemigo.mp3          → impacto enemigo contra el fuerte
     MusicaDelJuegoGeneral.mp3 → música de combate (niveles 1-2-3)
     PeleaFinal.mp3            → música del jefe (Almirante Cochrane)
     AmbienteDia.mp3           → ambiente marino diurno (niveles 1 y 2)
     AmbienteNoche.mp3         → ambiente de tormenta nocturna (nivel 3)
     Narracion.mp3             → voz de la narradora en los créditos
   ================================================================= */
const AUD = (()=>{
  let on=true, master=0.9;
  const FILE = {
    menu:        'audio/MenuMusica.mp3',
    musicGeneral:'audio/MusicaDelJuegoGeneral.mp3',
    musicBoss:   'audio/PeleaFinal.mp3',
    ambientDay:  'audio/AmbienteDia.mp3',
    ambientNight:'audio/AmbienteNoche.mp3',
    narration:   'audio/Narrador.mp3',
    victory:     'audio/VictoriaCreditos.mp3',
  };
  const VOL = { menu:0.42, musicGeneral:0.50, musicBoss:0.62, ambientDay:0.40, ambientNight:0.44, narration:1.0, victory:0.30 };
  const SFX = {
    canon:  { src:'audio/CanonCostero.mp3',   vol:0.55, pool:5, min:0.05 },
    torre:  { src:'audio/TorreArtillera.mp3',  vol:0.60, pool:5, min:0.06 },
    huascar:{ src:'audio/HuscarDisparos.mp3',  vol:0.72, pool:4, min:0.08 },
    enemy:  { src:'audio/FuegoEnemigo.mp3',    vol:0.50, pool:5, min:0.05 },
    thunder:{ src:'audio/Truenos.mp3',         vol:0.75, pool:3, min:0.30 },
  };
  const trk={}, pool={}, pidx={}, plast={};
  let curMusic=null, curAmbient=null, bedMode=false;   // bedMode = fondo suave de créditos

  const eff = v => on ? clamp(v*master,0,1) : 0;

  function mkTrack(key, loop){
    const a=new Audio(); a.src=FILE[key]; a.loop=!!loop; a.preload='auto'; a.volume=0;
    a.addEventListener('error',()=>{ a._missing=true; });
    trk[key]=a; return a;
  }
  function mkPool(key){
    const cfg=SFX[key], arr=[];
    for(let i=0;i<cfg.pool;i++){ const a=new Audio(); a.src=cfg.src; a.preload='auto';
      a.addEventListener('error',()=>{ a._missing=true; }); arr.push(a); }
    pool[key]=arr; pidx[key]=0; plast[key]=0;
  }
  function init(){
    for(const k in FILE) mkTrack(k, k!=='narration');
    for(const k in SFX)  mkPool(k);
  }

  /* Fundido de volumen (entrada/salida suave) */
  function fade(a, to, ms){
    if(!a) return;
    if(a._raf) cancelAnimationFrame(a._raf);
    const from=a.volume, t0=performance.now(), dur=Math.max(1,ms||500);
    (function step(now){
      const k=Math.min(1,(now-t0)/dur);
      a.volume=clamp(from+(to-from)*k,0,1);
      if(k<1){ a._raf=requestAnimationFrame(step); }
      else { a._raf=null; if(to<=0.0001){ try{ a.pause(); }catch(e){} } }
    })(t0);
  }
  function startTrack(a, vol, ms){
    if(!a || a._missing) return false;
    try{ const p=a.play(); if(p&&p.catch) p.catch(()=>{}); }catch(e){ return false; }
    fade(a, vol, ms||700); return true;
  }

  /* Música de combate; boss=true → tema del Almirante Cochrane */
  function playMusic(boss){
    bedMode=false;
    const key = boss ? 'musicBoss' : 'musicGeneral';
    if(curMusic===key){ if(on && trk[key] && trk[key].paused) startTrack(trk[key], eff(VOL[key]), 500); return; }
    if(curMusic && trk[curMusic]) fade(trk[curMusic], 0, 600);
    curMusic=key;
    const ok = startTrack(trk[key], eff(VOL[key]), 900);
    if(ok){ if(window.SND) SND.stopMusic(); }
    else if(window.SND && on){ SND.startMusic(); }   // respaldo sintetizado
  }
  /* Ambiente según el escenario (nivel 3 = noche de tormenta) */
  function playAmbient(levelIdx){
    bedMode=false;
    const key = (levelIdx>=2) ? 'ambientNight' : 'ambientDay';
    if(curAmbient===key){ if(on && trk[key] && trk[key].paused) startTrack(trk[key], eff(VOL[key]), 500); return; }
    if(curAmbient && trk[curAmbient]) fade(trk[curAmbient], 0, 600);
    curAmbient=key; startTrack(trk[key], eff(VOL[key]), 1100);
  }
  function stopAmbient(){ if(curAmbient && trk[curAmbient]) fade(trk[curAmbient], 0, 500); }
  /* Fin del combate: apaga música y ambiente con fundido */
  function combatEnd(){
    bedMode=false;
    if(curMusic && trk[curMusic]) fade(trk[curMusic], 0, 700);
    if(curAmbient && trk[curAmbient]) fade(trk[curAmbient], 0, 700);
    curMusic=null; curAmbient=null;
    if(window.SND) SND.stopMusic();
  }
  /* Música de los créditos: tema de Victoria junto a la voz del narrador */
  function creditsBed(){
    bedMode=false;
    if(curMusic && trk[curMusic] && curMusic!=='victory') fade(trk[curMusic], 0, 600);
    if(curAmbient && trk[curAmbient]) fade(trk[curAmbient], 0, 600); curAmbient=null;
    const key = (trk.victory && !trk.victory._missing) ? 'victory' : 'musicGeneral';
    curMusic=key;
    startTrack(trk[key], eff(VOL[key]||0.5), 1400);   // música de victoria/créditos
    if(window.SND) SND.stopMusic();
  }
  /* Ambiente marino al abrir el juego (pantalla de intro) */
  function playIntroAmbient(){
    bedMode=false; curAmbient='ambientDay';
    startTrack(trk.ambientDay, eff(VOL.ambientDay), 1200);
  }
  /* Música del menú principal (loop). Si falta MenuMusica.mp3, usa la música general. */
  function playMenu(){
    bedMode=false;
    if(curAmbient && trk[curAmbient]) fade(trk[curAmbient], 0, 500); curAmbient=null;
    const key = (trk.menu && !trk.menu._missing) ? 'menu' : 'musicGeneral';
    if(curMusic===key){ if(on && trk[key] && trk[key].paused) startTrack(trk[key], eff(VOL.menu), 500); return; }
    if(curMusic && trk[curMusic] && curMusic!==key) fade(trk[curMusic], 0, 500);
    curMusic=key; startTrack(trk[key], eff(VOL.menu), 800);
    if(window.SND) SND.stopMusic();
  }
  /* Volumen general (0..1): ajusta el master y refresca las pistas en curso */
  function setMaster(v){
    master=clamp(v,0,1);
    if(curMusic && trk[curMusic] && !trk[curMusic].paused) trk[curMusic].volume = eff(VOL[curMusic]||0.5);
    if(curAmbient && trk[curAmbient] && !trk[curAmbient].paused) trk[curAmbient].volume = eff(VOL[curAmbient]||0.4);
  }
  function pauseAll(){ for(const k in trk){ try{ if(!trk[k].paused) trk[k].pause(); }catch(e){} } }
  function resumeAll(){
    if(!on) return;
    const isMenu = !bedMode && curAmbient===null && (curMusic==='menu' || curMusic==='musicGeneral');
    const mv = bedMode?0.16:(isMenu?VOL.menu:(VOL[curMusic]||0.5));
    const av = bedMode?0.26:VOL[curAmbient];
    if(curMusic && trk[curMusic] && !trk[curMusic]._missing) startTrack(trk[curMusic], eff(mv), 400);
    if(curAmbient && trk[curAmbient] && !trk[curAmbient]._missing) startTrack(trk[curAmbient], eff(av), 400);
  }

  /* Efecto de sonido por disparo/impacto (voces solapadas vía pool) */
  function sfx(name){
    if(!on) return;
    const cfg=SFX[name], arr=pool[name];
    if(!cfg || !arr){ fallback(name); return; }
    const now=performance.now();
    if(now - plast[name] < cfg.min*1000) return;     // evita saturar
    let a=null;
    for(const c of arr){ if(c.paused || c.ended){ a=c; break; } }
    if(!a){ a=arr[pidx[name]]; pidx[name]=(pidx[name]+1)%arr.length; }
    if(!a || a._missing){ fallback(name); return; }
    try{ a.currentTime=0; a.volume=clamp(cfg.vol*master,0,1); const p=a.play(); if(p&&p.catch) p.catch(()=>{}); plast[name]=now; }
    catch(e){ fallback(name); }
  }
  function fallback(name){
    if(!window.SND) return;
    if(name==='enemy') SND.fortHit(); else if(name==='thunder') SND.thunder(); else SND.shoot(name);
  }

  function play1(key){ const a=trk[key]; if(on && a && !a._missing){ try{ a.currentTime=0; a.volume=eff(VOL[key]||1); const p=a.play(); if(p&&p.catch)p.catch(()=>{}); }catch(e){} } return a; }
  function stopAll(){ for(const k in trk){ try{ trk[k].pause(); }catch(e){} } curMusic=null; curAmbient=null; if(window.SND) SND.stopMusic(); }

  return {
    init, playMusic, playAmbient, stopAmbient, combatEnd, creditsBed, playMenu, playIntroAmbient, setMaster, pauseAll, resumeAll, sfx,
    playNarration(){ return play1('narration'); }, stopNarration(){ const a=trk.narration; if(a){ try{ a.pause(); }catch(e){} } },
    narrationEl(){ return trk.narration; },
    setOn(v){ on=v; if(!on) pauseAll(); else resumeAll(); },
    stopAll,
  };
})();
window.AUD=AUD;

/* botones DOM */
document.querySelectorAll('.unit').forEach(u=>u.addEventListener('click',()=>{
  G.selected=u.dataset.type; syncDockSel();
}));
$('startBtn').addEventListener('click', beginCombat);
$('playBtn').addEventListener('click', ()=>{ SND.enableFromGesture(); startCampaign(); });
$('interBtn').addEventListener('click', interContinue);
$('endBtn').addEventListener('click', ()=>{ PROG.renderMenu(); showOverlay('ovMenu'); G.screen='menu'; if(window.AUD) AUD.playMenu(); });
$('pauseBtn').addEventListener('click', togglePause);
$('voiceBtn').addEventListener('click', toggleVoice);
$('voiceBtn2').addEventListener('click', ()=>{ if(!G.voiceOn) toggleVoice(); });
$('soundBtn').addEventListener('click', toggleSound);
{ const ffb=$('ffBtn'); if(ffb) ffb.addEventListener('click', toggleSpeed); }
{ const ub=$('ultBtn'); if(ub) ub.addEventListener('click', furiaDeGrau); }
{ const rb=$('repairBtn'); if(rb) rb.addEventListener('click', repararFuerte); }
{ const wb=$('wipeBtn'); if(wb) wb.addEventListener('click', ()=>{
    if(confirm('¿Borrar récord, estadísticas y medallas guardadas?')){ PROG.wipe(); ACH.wipe(); PROG.renderMenu(); ACH.renderGallery('achGrid'); toast('🗑️ <b>Progreso borrado</b>'); } }); }
$('introBtn').addEventListener('click', ()=>{ SND.enableFromGesture(); goToMenu(); });
$('rescueYes').addEventListener('click', ()=>decideRescue(true));
$('rescueNo').addEventListener('click', ()=>decideRescue(false));
$('rescueContBtn').addEventListener('click', startCredits);
$('creditsBtn').addEventListener('click', goToMenu);

let paused=false;
function togglePause(){
  if(G.screen!=='play') return;
  paused=!paused; G.running=!paused && G.phase==='combat';
  $('pauseBtn').textContent=paused?'▶ Reanudar':'⏸ Pausa';
  const ov=$('ovPause');
  if(paused){ if(ov) ov.classList.add('show'); syncPausePanel(); if(window.AUD) AUD.pauseAll(); }
  else { if(ov) ov.classList.remove('show'); if(window.AUD && G.phase==='combat') AUD.resumeAll(); }
}
/* Refresca los botones del panel de pausa con el estado actual */
function syncPausePanel(){
  const ps=$('pSound'); if(ps){ ps.textContent = (window.SND && SND.isMuted && SND.isMuted())?'🔇 Sonido: OFF':'🔊 Sonido: ON'; }
  const px=$('pSpeed'); if(px){ px.textContent = (G.speed===2)?'» Velocidad: x2':'» Velocidad: x1'; px.classList.toggle('on', G.speed===2); }
}
/* Acciones del panel de pausa (reutilizadas por botones y por voz) */
function pauseResume(){ if(paused) togglePause(); }
function pauseRestart(){ paused=false; $('ovPause').classList.remove('show'); $('pauseBtn').textContent='⏸ Pausa'; if(window.AUD) AUD.combatEnd(); startLevel(); }
function pauseExit(){ paused=false; $('ovPause').classList.remove('show'); $('pauseBtn').textContent='⏸ Pausa'; goToMenu(); }
/* Volumen por voz (subir/bajar/poner N%). Devuelve true si lo manejó */
function handleVolumeVoice(s){
  if(!/vol/.test(s)) return false;
  const sl=$('volSlider'); let cur=sl?+sl.value:90, changed=false;
  if(/sub|sube|mas|alto|arriba|aument/.test(s)){ cur=clamp(cur+10,0,100); changed=true; }
  else if(/baj|baja|menos|bajo|abajo|reduc/.test(s)){ cur=clamp(cur-10,0,100); changed=true; }
  else { const m=s.match(/(\d{1,3})/); if(m){ cur=clamp(+m[1],0,100); changed=true; } }
  if(!changed) return false;
  if(sl) sl.value=cur; setGameVolume(cur); toast('🔊 Volumen: <b>'+cur+'%</b>'); return true;
}

/* Volumen general del juego (0..100), guardado en el navegador */
function setGameVolume(pct){
  const v=clamp(pct/100,0,1);
  if(window.AUD) AUD.setMaster(v);
  if(window.SND) SND.setVolume(v);
  const lbl=$('volVal'); if(lbl) lbl.textContent=Math.round(pct)+'%';
  try{ localStorage.setItem('huascar_vol', String(Math.round(pct))); }catch(e){}
}
function loadVolume(){
  let pct=90; try{ const s=localStorage.getItem('huascar_vol'); if(s!=null && isFinite(+s)) pct=clamp(+s,0,100); }catch(e){}
  const sl=$('volSlider'); if(sl) sl.value=pct;
  setGameVolume(pct);
}
/* Listeners del panel de pausa */
{ const sl=$('volSlider'); if(sl) sl.addEventListener('input', e=>setGameVolume(+e.target.value)); }
{ const b=$('pResume'); if(b) b.addEventListener('click', pauseResume); }
{ const b=$('pSound');  if(b) b.addEventListener('click', ()=>{ toggleSound(); syncPausePanel(); }); }
{ const b=$('pSpeed');  if(b) b.addEventListener('click', ()=>{ toggleSpeed(); syncPausePanel(); }); }
{ const b=$('pRestart'); if(b) b.addEventListener('click', pauseRestart); }
{ const b=$('pExit'); if(b) b.addEventListener('click', pauseExit); }

/* =================================================================
   CONTROL POR VOZ  (Web Speech API)
   Comandos: "cañón/torre/huáscar", "uno..cinco", "iniciar", "pausa"
   ================================================================= */
function setupRecog(){
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR) return null;
  const r=new SR();
  r.lang='es-PE'; r.continuous=true; r.interimResults=true; r.maxAlternatives=1;
  r.onresult=ev=>{
    for(let i=ev.resultIndex;i<ev.results.length;i++){
      if(ev.results[i].isFinal){ parseCommand(ev.results[i][0].transcript); }
    }
  };
  r.onerror=ev=>{ if(ev.error==='not-allowed'||ev.error==='service-not-allowed'){
    toast('🎙️ Permiso de micrófono denegado'); setVoice(false); } };
  r.onend=()=>{ if(G.voiceOn){ try{ r.start(); }catch(e){} } };  // re-iniciar
  return r;
}
function toggleVoice(){
  if(!G.voiceSupported){ toast('🎙️ Tu navegador no soporta voz (usa Chrome)'); return; }
  setVoice(!G.voiceOn);
}
function setVoice(on){
  G.voiceOn=on;
  try{ localStorage.setItem('huascar_voice', on?'1':'0'); }catch(e){}   // recordar preferencia
  $('voiceBtn').classList.toggle('on', on);
  $('voiceLbl').textContent='Voz: '+(on?'ON':'OFF');
  if(on){
    if(!G.recog) G.recog=setupRecog();
    try{ G.recog.start(); toast('🎙️ <b>Voz activada.</b> Di: "iniciar", "torre C3", "mejorar B2", "vender A4", "velocidad"'); }
    catch(e){}
  } else if(G.recog){ try{ G.recog.stop(); }catch(e){} }
}

const NUMW={ uno:0, una:0, un:0, dos:1, tres:2, cuatro:3, cinco:4,
             '1':0,'2':1,'3':2,'4':3,'5':4 };
const COLNUM={ uno:0,una:0,un:0,dos:1,tres:2,cuatro:3,cinco:4,seis:5,siete:6,
               '1':0,'2':1,'3':2,'4':3,'5':4,'6':5,'7':6 };
const COLW='ABCDEFG';                        // letras de columna (estilo ajedrez)
// formas habladas (deletreadas) de las letras de columna: Be/Ve, Ce/Se, De, Efe, Ge/Je
// (las letras sueltas a–g se detectan aparte con regex, igual que "c4"/"c 4")
const COLWORDS=[['be',1],['ve',1],['ce',2],['se',2],['de',3],['efe',5],['ge',6],['je',6]];
function coordLabel(col,lane){ return COLW[col]+(lane+1); }   // p.ej. C3

function parseCommand(raw){
  const s=noAccent(raw.toLowerCase());

  // ===== MENÚ DE INICIO: nombre, dificultad, récords, volumen e iniciar por voz =====
  if(G.screen==='menu'){
    const nm = raw.match(/(?:me\s+llamo|mi\s+nombre(?:\s+es)?|ll[aá]mame|nombre|soy)\s+(.+)/i);
    if(nm){ const val=nm[1].replace(/[.,]+$/,'').trim().slice(0,34);
      if(val){ $('nameIn').value=val; G.playerName=val; toast('🎙️ Nombre: <b>'+val+'</b>'); } return; }
    // borrar récords / progreso
    if(/borra|elimina|resetea|limpia/.test(s) && /record|progreso|medalla|puntaj|estadist/.test(s)){
      PROG.wipe(); ACH.wipe(); PROG.renderMenu(); ACH.renderGallery('achGrid'); toast('🗑️ <b>Récords borrados</b>'); return; }
    // cambiar dificultad (difícil antes que fácil; "dificil" no contiene "facil")
    if(/dificil|dificiles|duro|alta/.test(s)){ setDiff('dificil'); toast('🎚️ Dificultad: <b>Difícil</b>'); return; }
    if(/facil|sencill/.test(s)){ setDiff('facil'); toast('🎚️ Dificultad: <b>Fácil</b>'); return; }
    if(/normal|medio|intermedi/.test(s)){ setDiff('normal'); toast('🎚️ Dificultad: <b>Normal</b>'); return; }
    if(handleVolumeVoice(s)) return;
    if(/mutea|silenci|callar|sonido/.test(s)){ toggleSound(); toast(SND.isMuted&&SND.isMuted()?'🔇 <b>Silencio</b>':'🔊 <b>Sonido</b>'); return; }
    if(/comenz|empez|inici|jugar|jueg|campan|partida|arranca|play/.test(s)){ if(window.SND) SND.enableFromGesture(); startCampaign(); return; }
    return;
  }
  // ===== INTERMEDIO HISTÓRICO =====
  if(G.screen==='inter'){
    if(/continu|inici|empez|comenz|sigue|siguiente|jugar|avanza/.test(s)){ interContinue(); toast('🎙️ <b>Continuar</b>'); }
    return;
  }
  // ===== EN PAUSA: solo volumen / reanudar / reiniciar / salir (bloquea furia, colocar, etc.) =====
  if(G.screen==='play' && paused){
    if(/reinici|de nuevo|otra vez|empezar de nuevo/.test(s)){ pauseRestart(); toast('🎙️ <b>Reiniciar nivel</b>'); return; }
    if(/menu|salir|principal|abandona/.test(s)){ pauseExit(); toast('🎙️ <b>Salir al menú</b>'); return; }
    if(/reanud|continu|despausa|quita.*pausa|sigue|seguir/.test(s)){ pauseResume(); return; }
    if(handleVolumeVoice(s)) return;
    if(/silenci|mutea|callar|sonido|apaga.*sonido/.test(s)){ toggleSound(); syncPausePanel(); return; }
    return;   // ⛔ en pausa NO se permiten comandos de combate
  }
  // ===== INTRO (pantalla de apertura) → continuar al menú =====
  if(G.screen==='intro'){
    if(/continu|comenz|empez|inici|sigue|siguiente|adelante|menu|jugar|entrar/.test(s)){ if(window.SND) SND.enableFromGesture(); goToMenu(); }
    return;
  }
  // ===== ESCENA DE RESCATE: la DECISIÓN FINAL por voz =====
  if(G.screen==='rescue'){
    if(rescPhase==='choice'){
      if(/seguir|navega|rumbo|ignora|\bno\b|avanza|dejal|dejar/.test(s)){ decideRescue(false); toast('🎙️ <b>Seguir la navegación</b>'); }
      else if(/rescat|salva|socorr|ordena|\bsi\b|claro|hazlo|ayuda|bote/.test(s)){ decideRescue(true); toast('🎙️ <b>¡Ordenar el rescate!</b>'); }
    } else if(rescPhase==='message'){
      if(/continu|sigue|siguiente|credito|adelante|fin/.test(s)){ startCredits(); }
    }
    return;
  }
  // ===== CRÉDITOS → volver al menú =====
  if(G.screen==='credits'){
    if(/menu|volver|salir|principal|inicio|termina|fin/.test(s)){ goToMenu(); }
    return;
  }
  // ===== FIN (derrota): jugar de nuevo / volver al menú =====
  if(G.screen==='end'){
    if(/jugar|nuevo|otra vez|reintenta|reinici|volver|menu|continu|de nuevo/.test(s)){ goToMenu(); toast('🎙️ <b>Jugar de nuevo</b>'); }
    return;
  }
  if(G.screen!=='play') return;   // cualquier otra pantalla: sin comandos de juego

  // ===== COMBATE / PREPARACIÓN =====
  let s2=s, type=null, col=null, lane=null, action=null;
  if(/canon|cano|canion/.test(s)) type='canon';
  else if(/torre/.test(s)) type='torre';
  else if(/huascar|monitor|guascar|buque/.test(s)) type='huascar';
  // "columna N" / "fila N" (se quitan del texto para no confundir el número de carril)
  let m=s2.match(/\bcolumna\s+([a-z0-9]+)/); if(m){ if(COLNUM[m[1]]!=null) col=COLNUM[m[1]]; s2=s2.replace(m[0],' '); }
  m=s2.match(/\bfila\s+([a-z0-9]+)/);         if(m){ if(NUMW[m[1]]!=null) lane=NUMW[m[1]]; s2=s2.replace(m[0],' '); }
  // coordenada letra+número pegada o separada: "c4", "c 4", "b 5"
  if(col===null){ const cm=s2.match(/\b([a-g])\s*([1-7])\b/); if(cm){ col=cm[1].charCodeAt(0)-97; if(lane===null) lane=+cm[2]-1; s2=s2.replace(cm[0],' '); } }
  // letra deletreada (be/ce/de/efe/ge…)
  if(col===null){ for(const [w,idx] of COLWORDS){ const re=new RegExp('\\b'+w+'\\b'); if(re.test(s2)){ col=idx; s2=s2.replace(re,' '); break; } } }
  // letra suelta a–g
  if(col===null){ const lm=s2.match(/\b([a-g])\b/); if(lm){ col=lm[1].charCodeAt(0)-97; s2=s2.replace(lm[0],' '); } }
  // carril por número suelto
  if(lane===null){ for(const w in NUMW){ if(new RegExp('\\b'+w+'\\b').test(s2)){ lane=NUMW[w]; break; } } }
  if(col!=null) col=clamp(col,0,COLS-1);
  if(lane!=null) lane=clamp(lane,0,LANES-1);
  const hasCell = (col!=null && lane!=null);
  if(/inici|empez|comenz|ataqu|oleada|avanz/.test(s)) action='start';
  else if(/pausa|deten|alto/.test(s)) action='pause';
  else if(/mutea|silenci|callar|quita.*sonido|activa.*sonido|sonido/.test(s)) action='mute';
  else if(/velocidad|rapido|acelera|turbo|x dos|por dos|x uno|por uno|lento|despacio/.test(s)) action='speed';
  else if(/mejor|subir|upgrade/.test(s)) action='upgrade';
  else if(/vender|venta|retira/.test(s)) action='sell';
  else if(/furia|grau|definitiv|especial/.test(s)) action='furia';
  else if(/repara|repare|repari|cura|sana|salud|vida|arregla|restaura|recupera/.test(s)) action='repair';

  if(action==='start'){ if(G.phase==='prep') beginCombat(); return; }
  if(action==='pause'){ togglePause(); toast('🎙️ <b>Pausa</b>'); return; }
  if(action==='mute'){ toggleSound(); toast(SND.isMuted&&SND.isMuted()?'🔇 <b>Silencio</b>':'🔊 <b>Sonido</b>'); return; }
  if(action==='speed'){
    if(/velocidad\s*2|velocidad\s*dos|x\s*2|x\s*dos|por dos|rapido|acelera|turbo/.test(s)) setSpeedValue(2);
    else if(/velocidad\s*1|velocidad\s*uno|x\s*1|x\s*uno|por uno|lento|despacio|normal/.test(s)) setSpeedValue(1);
    else toggleSpeed();   // "velocidad" a secas → alterna (la dice de nuevo y baja)
    return;
  }
  if(action==='furia'){ furiaDeGrau(); return; }
  if(action==='repair'){ repararFuerte(); return; }
  if(action==='upgrade' || action==='sell'){
    const tw = hasCell ? findTower(col,lane) : G.selTower;
    if(!tw){ toast('🎙️ No hay defensa ahí · di p.ej. "'+(action==='upgrade'?'mejorar':'vender')+' C3"'); return; }
    G.selTower=tw; const lab=coordLabel(tw.col,tw.lane);
    if(action==='upgrade'){ upgradeTower(tw); toast('🎙️ <b>Mejorar</b> '+lab); }
    else { sellTower(tw); toast('🎙️ <b>Vender</b> '+lab); }
    return;
  }
  // colocar en casilla exacta (con tipo)
  if(type && hasCell){ G.selected=type; syncDockSel();
    if(tryPlace(col,lane)){ G.selTower=null; toast('🎙️ <b>'+TOWERS[type].name+'</b> → '+coordLabel(col,lane)); } return; }
  // colocar en un carril (primera casilla libre)
  if(type && lane!=null){ placeVoice(type, lane); toast('🎙️ <b>'+TOWERS[type].name+'</b> → carril '+(lane+1)); return; }
  // solo seleccionar el tipo en el dock
  if(type){ G.selected=type; syncDockSel(); toast('🎙️ Seleccionado: <b>'+TOWERS[type].name+'</b> (di una casilla, p.ej. C3)'); return; }
  // SOLO COORDENADA (p.ej. "D4"): si hay torre la SELECCIONA, si está vacía COLOCA la defensa elegida
  if(hasCell){ const tw=findTower(col,lane);
    if(tw){ G.selTower=tw; toast('🎙️ Seleccionada '+coordLabel(col,lane)+' · di "mejorar" o "vender"'); }
    else if(tryPlace(col,lane)){ G.selTower=null; toast('🎙️ <b>'+TOWERS[G.selected].name+'</b> → '+coordLabel(col,lane)); }
    return; }
  // solo carril
  if(lane!=null){ placeVoice(G.selected, lane); toast('🎙️ '+TOWERS[G.selected].name+' → carril '+(lane+1)); }
}