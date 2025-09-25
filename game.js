/* ---------- Rules & helpers ---------- */
const HINT_COLORS = {
  mult:   "#ff9f3f",   // оранжевые — SUPER, MEGA, HYPER
  status: "#ff5fa2",   // розовые — FIRE, FROSEN, CURSED, BLESSED
  action: "#27bd3dff",   // голубые — ATTACK, DEFENCE, BLADE, RAIN
  buff:   "#4fc3ff"    // фиолетовые — OF RAGE, OF JUSTICE
};

const SLOT_TYPES = {
  mult:   ["SUPER","MEGA","HYPER"],
  status: ["FIRE","FROSEN","CURSED","BLESSED"],
  action: ["ATTACK","DEFENCE","BLADE","RAIN"],
  buff:   ["OF RAGE","OF JUSTICE"]
};
const COUNTS = {
  "SUPER":2,"MEGA":2,"HYPER":1,
  "FIRE":2,"FROSEN":2,"CURSED":2,"BLESSED":1,
  "ATTACK":2,"DEFENCE":2,"BLADE":1,"RAIN":1,
  "OF RAGE":1,"OF JUSTICE":1
};
function wordType(w){ for(const [t,arr] of Object.entries(SLOT_TYPES)) if(arr.includes(w)) return t; return null; }
function createDeck(){ const d=[]; for(const [name,c] of Object.entries(COUNTS)) for(let i=0;i<c;i++) d.push(name); return d; }
function sampleHandEnsureAction(deck){
  let hand=[], tries=0;
  do{
    const pool=[...deck]; hand=[];
    for(let i=0;i<7;i++){ const idx=Math.floor(Math.random()*pool.length); hand.push(pool.splice(idx,1)[0]); }
    tries++; if(tries>50) break;
  } while(!hand.some(c=>SLOT_TYPES.action.includes(c)));
  return hand;
}
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const rnd=(min,max)=>Math.floor(Math.random()*(max-min+1))+min;
function rollActionDamage(card, frostBias=false){
  if(card==="ATTACK"||card==="BLADE") return frostBias?Math.max(rnd(1,10), rnd(1,10)):rnd(1,10);
  if(card==="RAIN") return frostBias?Math.max(rnd(5,7), rnd(5,7)):rnd(5,7);
  return 0;
}
function multFactor(card){ if(card==="SUPER")return 2; if(card==="MEGA")return 3; if(card==="HYPER")return 5; return 1; }

/* ---------- Game State ---------- */
const state={
  round:1,
  active:0,
  placedThisTurn:[false,false],
  lockUI:false, // <— когда true, обе панели показывают "Ожидание…"
  players:[
    {name:"Такеши", hp:100, deck:createDeck(), hand:[], slots:{}, done:false,
      eff:{Burned:0,Frost:0,Cursed:0,Rage:0,Justice:0}},
    {name:"Мицуки", hp:100, deck:createDeck(), hand:[], slots:{}, done:false,
      eff:{Burned:0,Frost:0,Cursed:0,Rage:0,Justice:0}},
  ],
};
const ui={
  hands:[document.getElementById("hand0"),document.getElementById("hand1")],
  slots:[document.getElementById("slots0"),document.getElementById("slots1")],
  btnDone:[document.getElementById("done0"),document.getElementById("done1")],
  btnPass:[document.getElementById("pass0"),document.getElementById("pass1")],
  btnRows:[document.getElementById("btns0"),document.getElementById("btns1")],
  activeZones:[document.getElementById("activeZone0"),document.getElementById("activeZone1")],
  waitBox:[document.getElementById("wait0"),document.getElementById("wait1")],
  hpFill:[document.getElementById("hpfill0"),document.getElementById("hpfill1")],
  hpText:[document.getElementById("hp0"),document.getElementById("hp1")],
  effText:[document.getElementById("eff0"),document.getElementById("eff1")],
  turnBadge:[document.getElementById("turnL"),document.getElementById("turnR")],
  toast:document.getElementById("toast"),
  roundNum:document.getElementById("roundNum"),
  log:document.getElementById("log"),
  turnOverlay:document.getElementById("turnOverlay"),
  bubbles:[document.getElementById("bubble0"),document.getElementById("bubble1")],
  blackout:document.getElementById("blackout"),
  cwrap:document.getElementById("cinematicWrap"),
  cvid:document.getElementById("cinematic"),
  cineTitle:document.getElementById("cineTitle"),
};
function toast(msg, ms=1400){
  ui.toast.textContent=msg; ui.toast.style.display="block";
  clearTimeout(toast._t); toast._t=setTimeout(()=>ui.toast.style.display="none",ms);
}

/* ---------- Hint (правый клик) boot ---------- */
// создаём DOM-подсказку один раз
const hintEl = (() => {
  const el = document.createElement('div');
  el.className = 'hintBox';
  el.innerHTML = `<div class="hintTitle"></div><div class="hintText"></div>`;
  document.body.appendChild(el);
  return el;
})();
// лениво подгружаем словарь, если его не подключили в HTML
if(!window.HINTS){
  const s=document.createElement('script');
  s.src='hints.js';
  document.head.appendChild(s);
}

/* ---------- Turn Overlay ---------- */
function showTurnOverlay(text){
  ui.turnOverlay.textContent = text.toUpperCase();
  ui.turnOverlay.classList.remove('show');
  void ui.turnOverlay.offsetWidth;
  ui.turnOverlay.classList.add('show');
}

/* ---------- UI ---------- */
function render(){
  // --- Может ли игрок действовать сейчас? ---
  const canAct = [0,1].map(pi => !state.lockUI && state.active===pi && !state.players[pi].done);

  // --- Руки (карты) ---
  state.players.forEach((p,pi)=>{
    const handEl = ui.hands[pi];
    const hideHandThisTurn = canAct[pi] && state.placedThisTurn[pi];

    handEl.style.display = canAct[pi] ? (hideHandThisTurn ? "none" : "flex") : "none";
    handEl.innerHTML = "";

    if(canAct[pi] && !hideHandThisTurn){
      p.hand.forEach((card,i)=>{
        const el=document.createElement("div");
        el.className="card"; el.textContent=card;
        el.dataset.cardIndex=i; el.dataset.owner=pi; el.dataset.type=wordType(card);
        el.addEventListener("dblclick",()=>quickPlace(pi, card));
        handEl.appendChild(el);
      });
    }
  });

  // --- Слоты (всегда видны) ---
  state.players.forEach((p,pi)=>{
    const sContainer=ui.slots[pi];
    [...sContainer.children].forEach(slot=>{
      const key=slot.dataset.slot;
      const has = !!p.slots[key];
      slot.classList.toggle("filled", has);
      slot.textContent = has ? p.slots[key] : "";
      slot.style.display = "flex";
    });
  });

  // --- Кнопки (прячем в ожидании) ---
  state.players.forEach((p,pi)=>{
    const anyPlaced    = Object.values(p.slots).some(Boolean);
    const actionFilled = !!p.slots.action;
    ui.btnPass[pi].disabled = !anyPlaced || p.done || !canAct[pi];
    ui.btnDone[pi].disabled = !actionFilled || p.done || !canAct[pi];

    const btnRow = ui.btnDone[pi].parentElement;
    btnRow.style.display = canAct[pi] ? "flex" : "none";
  });

  // --- HP / эффекты ---
  state.players.forEach((p,pi)=>{
    ui.hpText[pi].textContent = p.hp;
    ui.hpFill[pi].style.width = clamp(p.hp,0,100)+"%";
    ui.hpFill[pi].style.background = p.hp>50
      ? "linear-gradient(90deg,#38f,#6ff)"
      : p.hp>20 ? "linear-gradient(90deg,#ffd257,#ffef73)"
      : "linear-gradient(90deg,#ff5e5e,#ff9a9a)";
    ui.effText[pi].innerHTML = effectsListHTML(p);
  });

  // --- Плашки ожидания ---
  if(ui.waitBox){
    state.players.forEach((p,pi)=>{
      ui.waitBox[pi].style.display = canAct[pi] ? "none" : "block";
    });
  }

  ui.roundNum.textContent = state.round;
}

function effectsListHTML(p){
  const tags=[];
  if(p.eff.Burned>0)  tags.push(`<span class="tag">Burned (${p.eff.Burned})</span>`);
  if(p.eff.Frost>0)   tags.push(`<span class="tag">Frost (${p.eff.Frost})</span>`);
  if(p.eff.Cursed>0)  tags.push(`<span class="tag">Cursed (${p.eff.Cursed})</span>`);
  if(p.eff.Rage>0)    tags.push(`<span class="tag">Rage (+3, ${p.eff.Rage})</span>`);
  if(p.eff.Justice>0) tags.push(`<span class="tag">Not Guilty (-3, ${p.eff.Justice})</span>`);
  return tags.join("") || `<span class="tiny" style="opacity:.7">Эффектов нет</span>`;
}

/* ---------- Placement ---------- */
function allowPlaceWithCursed(pi, key){
  const p=state.players[pi];
  if(p.eff.Cursed>0){
    const emptyKeys = ["mult","status","action","buff"].filter(k=>!p.slots[k]);
    if(emptyKeys.length===1 && emptyKeys[0]===key) return false;
  }
  return true;
}
function quickPlace(pi, card){
  if(state.lockUI){ toast("Сейчас нельзя ходить"); return; }
  if(state.active!==pi || state.players[pi].done){ toast("Не ваш ход"); return; }
  if(state.placedThisTurn[pi]){ toast("За ход можно положить только один блок"); return; }

  const type=wordType(card);
  const order = ["mult","status","action","buff"];
  for(const key of order){
    if(key!==type) continue;
    if(!state.players[pi].slots[key]){
      if(!allowPlaceWithCursed(pi, key)) { toast("Проклятие: нельзя заполнять все 4 ячейки"); return; }
      state.players[pi].slots[key]=card;
      const idx=state.players[pi].hand.indexOf(card);
      if(idx>-1) state.players[pi].hand.splice(idx,1);
      state.placedThisTurn[pi]=true;
      render(); 
      return;
    }
  }
  toast("Нет подходящей свободной ячейки");
}

/* ---------- Buttons ---------- */
ui.btnPass[0].onclick=()=>endTurn(false);
ui.btnPass[1].onclick=()=>endTurn(false);
ui.btnDone[0].onclick=()=>endTurn(true);
ui.btnDone[1].onclick=()=>endTurn(true);

async function endTurn(isDone){
  if(state.lockUI) return;
  const p=state.players[state.active];
  const anyPlaced = Object.values(p.slots).some(Boolean);
  if(!anyPlaced){ toast("Сначала положите хотя бы один блок"); return; }
  if(isDone && !p.slots.action){ toast("Нельзя 'Готово' без 3-й ячейки"); return; }
  if(isDone) p.done=true;

  state.active = state.active===0?1:0;
  state.placedThisTurn[state.active]=false;
  render();

  if(!(state.players[0].done && state.players[1].done)){
    showTurnOverlay(`ХОД: ${state.players[state.active].name}`);
  }

  if(state.players[0].done && state.players[1].done){
    await preResolveThenResolve();
  }else if(state.players[state.active].done){
    state.active = state.active===0?1:0;
    state.placedThisTurn[state.active]=false;
    render();
    showTurnOverlay(`ХОД: ${state.players[state.active].name}`);
  }
}
function clearSlots(pi){ state.players[pi].slots={}; }
function appendLog(html, {center=false} = {}){
  const el = document.createElement('div');
  el.innerHTML = html;
  if (center) el.classList.add('log-center');
  ui.log.append(el);
  ui.log.scrollTop = ui.log.scrollHeight;
}

/* ---------- Round lifecycle ---------- */
let gameOver = false;

function appendLog(html, opts = {}) {
  const el = document.createElement("div");
  el.innerHTML = html;
  if (opts.center) el.classList.add("log-center");
  ui.log.append(el);

  const markers = ui.log.querySelectorAll(".log-center");
  if (markers.length > 2) {
    const firstMarker = markers[0];
    let node = firstMarker;
    while (node) {
      const next = node.nextSibling;
      ui.log.removeChild(node);
      if (next && next.classList && next.classList.contains("log-center")) break;
      node = next;
    }
  }

  ui.log.scrollTop = ui.log.scrollHeight;
}

function startRound(firstRound = false) {
  if (!firstRound) {
    state.players.forEach((p) => {
      if (p.eff.Burned > 0) {
        const burn    = rnd(1, 3);
        const reduced = Math.max(0, burn - (p.eff.Justice > 0 ? 3 : 0));
        p.hp = clamp(p.hp - reduced, 0, 100);
        appendLog(
          `<span class="tiny">🔥 ${p.name} получает Burned: <b>${burn}</b>${reduced!==burn?` → <b>${reduced}</b>`:""}.</span>`
        );
        p.eff.Burned = Math.max(0, p.eff.Burned - 1);
      }
    });
    checkVictory();
    if (gameOver) return;
  }

  state.lockUI = false;
  state.players.forEach(p => { p.done = false; p.slots = {}; });
  state.players.forEach(p => { p.hand = sampleHandEnsureAction(p.deck); });
  state.active = (state.round % 2 === 1) ? 0 : 1;
  state.placedThisTurn = [false, false];
  render();

  appendLog(`— — — Раунд <b>${state.round}</b> — — —`, { center: true });
  showTurnOverlay(`ХОД: ${state.players[state.active].name}`);
}

function checkVictory() {
  if (state.players[0].hp <= 0 && state.players[1].hp <= 0) {
    appendLog(`<b>Ничья.</b>`);
    gameOver = true;
  } else if (state.players[0].hp <= 0) {
    appendLog(`<b>Победа Мицуки!</b>`);
    gameOver = true;
  } else if (state.players[1].hp <= 0) {
    appendLog(`<b>Победа Такеши!</b>`);
    gameOver = true;
  }

  if (gameOver) {
    ui.btnPass[0].disabled = ui.btnPass[1].disabled = true;
    ui.btnDone[0].disabled = ui.btnDone[1].disabled = true;
  }
}

/* ---------- Диалоги по раундам ---------- */
const DIALOGUE_SEQUENCES = [
  [
    {"p": 1, "text": "..."},
    {"p": 1, "text": "Твой стиль... В нем нет ни капли чести. Сестрёнка."},
    {"p": 2, "text": "Честь? Забавно слышать от того, кто нарушил клятву, данную под кровавой луной... братик."},
    {"p": 1, "text": "Что?.. О чем ты говоришь?!"},
  ],
  [
    {p:2, text:"Ты поклялся защищать нашу деревню, а затем просто ушёл, обрекая её на смерть!"},
    {p:1, text:"Умерли? Все? Даже Акико?"},
    {p:2, text:"НЕ СМЕЙ ПРОИЗНОСИТЬ ЕЁ ИМЯ!"},
  ],
  [
    {p:1, text:"Я ушёл, чтобы найти тебя и освободить. Учитель сказал, что Многоликий овладел твоей душой!"},
    {p:2, text:"Учитель? Серьёзно? Он и есть прислужник Многоликого. Вот только не он носитель проклятой крови и не я."},
    {p:2, text:"ЕЁ НОСИТЕЛЬ - ТЫ, БРАТИК!"},
    {p:1, text:"Невозможно..."},
  ],
  [
    {p:1, text:"Но если Демон это я, почему ты не убила меня тогда?"},
    {p:2, text:"Ха-ха, смерть это слишком просто для такого как ты. Я заставлю тебя страдать."},
    {p:1, text:"Если же я исчадие Ада, то почему именно ты убила нашу маму?"},
    {p:2, text:"Многие пытались её убить. С тех пор, как она поглотила Чёрную Эссенцию."},
    {p:2, text:"Я всего-лишь защищала наш народ."},
  ],
  [
    {p:1, text:"Ты уже не та, что прежде, сестрёнка. Корчишь из себя героиню, но сама то использовала Амулет Полуночи."},
    {p:2, text:"Снова мимо. Он всего-лишь хранился у меня, а всю работу сделала душа учителя, затачённая внутри."},
    {p:1, text:"Но...я не понимаю...Учитель ведь жив?"},
    {p:2, text:"Жива его демоническая копия, впитавшая королевскую кровь. Всего-лишь обманка для таких дураков как ты."},
    {p:1, text:"Я устал это слушать. Скоро придёт твой конец, сестрёнка."},
  ],
  [
    {p:2, text:"Если ты так меня ненавидишь, то почему не дерёшься в полную силу"},
    {p:1, text:"Я...эээ..."},
    {p:2, text:"Что такое? Надеешься, что моё жертвенное заклинание вернёт маму?"},
    {p:1, text:"Кто тебе..."},
    {p:2, text:"Вот только мама..."},
    {p:2, text:"ЖИВА!"},
    {p:1, text:"Что? Невозможно!"},
  ],
  [
    {p:2, text:"Возможно, братик. Я всего-лишь наложила на неё забвение."},
    {p:2, text:"Иначе бы её нашли такие как ты и Учитель."},
    {p:2, text:"Было проще простого изменить ей внешность и выдать её за демона, чтобы провести через границу Падших."},
    {p:1, text:"Там её приняли за свою?"},
    {p:2, text:"Верно, она уничтожит Огненный Город изнутри. Как и планировал...НАШ ОТЕЦ!"},
    {p:1, text:"НЕ СМЕЙ УПОМИНАТЬ ОТЦА!"},
  ],
  [
    {p:2, text:"Отец знал, как всё произойдёт, после контакта с Оракулом."},
    {p:2, text:"И знал, про твою ментальную связь с матерью, через которую действовал учитель, чтобы опьянять её разум."},
    {p:1, text:"Я наложил 12 заклинаний защиты"},
    {p:2, text:"Ты смешон, братик. Думал превзойти своего учителя? Но лишь стал очередной проблемой в плане отца."},
    {p:2, text:"Ты ведь понимаешь, кто нажал на спусковой крючок."},
    {p:1, text:"АКИКО!"},
    {p:2, text:"Наконец-то ты всё понял. Всё, кроме одного..."},
    {p:2, text:"ТЫ И ЕСТЬ АКИКО, БРАТИК!"},
    {p:1, text:"Неееееееееееет!"},
  ],
];
let dialogueIndex = 0;
let introPlayed = false;

let voiceIndex = 0;
const voice = new Audio();
voice.preload = 'auto';

voice.volume = 1.0;

function stopVoice(){
  voice.pause();
  try { voice.currentTime = 0; } catch(_) {}
}

const sleep = ms => new Promise(r=>setTimeout(r,ms));

function waitForAdvance(){
  return new Promise(resolve=>{
    const onPointer = () => {
      stopVoice(); // обрываем текущую озвучку немедленно
      window.removeEventListener('pointerdown', onPointer);
      resolve();
    };
    window.addEventListener('pointerdown', onPointer, { once:true });
  });
}

async function bubblesSequence(){
  if(dialogueIndex >= DIALOGUE_SEQUENCES.length) return;
  const sequence = DIALOGUE_SEQUENCES[dialogueIndex];
  dialogueIndex++;

  for(const step of sequence){
    const b = ui.bubbles[step.p-1];
    b.textContent = step.text;
    b.classList.add("show");

    stopVoice();
    voice.src = `seyu/${voiceIndex}.mp3`;
    console.log(voiceIndex)
    voiceIndex++;
    voice.play().catch(()=>{});

    await waitForAdvance();

    b.classList.remove("show");
    await sleep(600);
  }
}

/* ---------- Fade & Cinematic helpers ---------- */
function setBlackout(on){ ui.blackout.style.opacity = on?1:0; }
async function fadeTo(on, ms=450){ setBlackout(on); await sleep(ms); }

function buildAttackTitle(pi){
  const s = state.players[pi].slots || {};
  const text = [s.mult,s.status,s.action,s.buff].filter(Boolean).join(' ').trim();
  return (text || "UNKNOWN STRIKE").toUpperCase();
}
function detectAction(slots){
  const act = (slots.action || "").toLowerCase();
  if(act.includes("attack"))  return "attack";
  if(act.includes("blade"))   return "blade";
  if(act.includes("rain"))    return "rain";
  if(act.includes("defence")) return "defence";
  return "attack";
}
async function playCinematic(){
  const v=ui.cvid, title=ui.cineTitle;
  const who = Math.random()<0.5 ? 0 : 1;
  const slots = state.players[who].slots || {};

  const actionKey = detectAction(slots);
  const file = `cinematics/${who+1}_${actionKey}.mp4`;

  v.src = file;
  title.textContent = buildAttackTitle(who);

  ui.cwrap.style.opacity=1; ui.cwrap.style.pointerEvents="auto";
  v.currentTime=0;
  try{ await v.play(); }catch(e){}
  const tId = setTimeout(()=>{ title.classList.add('show'); }, 2000);


  let charName = "";

  if(who == 0){
    charName = "takeshi";
  } else {
    charName = "mitsuki";
  }

  await playSlotSoundsSequential(charName, slots);

  await new Promise(res=>{ v.onended=()=>res(); });

  clearTimeout(tId);
  title.classList.remove('show');
  ui.cwrap.style.opacity=0; ui.cwrap.style.pointerEvents="none";
}

/* ---------- Новый порядок перед резолвом ---------- */
async function preResolveThenResolve(){
  state.lockUI = true;
  render();

  await fadeTo(true, 450);
  await playCinematic();
  await sleep(250);

  // убираем затемнение ПЕРЕД резолвом
  await fadeTo(false, 450);

  // теперь игроки видят поле, и пойдут анимации HP/эффектов
  await resolveRoundAnimated();

  await sleep(1000);
  await bubblesSequence();

  if(!gameOver){
    state.round++;
    startRound();
  }
}

// утилита для подсчёта базового урона/защиты/множителей
function pack(P,O){
  const frostBias = O.eff.Frost>0;
  let base=0, defense=0;
  if(P.slots.action==="DEFENCE"){ 
    defense=rnd(1,10); 
  } else { 
    base=rollActionDamage(P.slots.action, frostBias); 
  }
  if(P.eff.Rage>0 && base>0) base+=3;
  let dmg=Math.max(0, base)*multFactor(P.slots.mult||"");
  if(O.eff.Justice>0 && dmg>0) dmg=Math.max(0,dmg-3);
  return {base,defense,dmg};
}

/* ---------- Анимированный резолв ---------- */
async function resolveRoundAnimated(){
  const A = state.players[0], B = state.players[1];

  const a = pack(A,B);
  const b = pack(B,A);
  const Aout = Math.max(0,a.dmg - (b.defense||0));
  const Bout = Math.max(0,b.dmg - (a.defense||0));

  // логируем исходные действия
  appendLog(`<span class="tiny">🎲 ${A.name} использует ${A.slots.action||"—"} (урон ${a.dmg||0}, защита ${a.defense||0})</span>`);
  appendLog(`<span class="tiny">🎲 ${B.name} использует ${B.slots.action||"—"} (урон ${b.dmg||0}, защита ${b.defense||0})</span>`);

  await portraitsClash();

  // урон по Игроку A
  if(Bout > 0){
    appendLog(`<b>${B.name}</b> наносит <span style="color:var(--bad)">${Bout}</span> урона по <b>${A.name}</b>!`);
    await animateHpChange(A, -Bout);
    await sleep(500);
  } else {
    appendLog(`<span class="tiny">🛡 ${A.name} полностью блокирует атаку.</span>`);
  }
  await applyEffectsStepByStep(B, A);

  // урон по Игроку B
  if(Aout > 0){
    appendLog(`<b>${A.name}</b> наносит <span style="color:var(--bad)">${Aout}</span> урона по <b>${B.name}</b>!`);
    await animateHpChange(B, -Aout);
    await sleep(500);
  } else {
    appendLog(`<span class="tiny">🛡 ${B.name} полностью блокирует атаку.</span>`);
  }
  await applyEffectsStepByStep(A, B);

  render();
  checkVictory();
}

async function animateHpChange(player, delta){
  return new Promise(res=>{
    const target = clamp(player.hp + delta, 0, 100);
    const step = delta < 0 ? -1 : 1;
    const timer = setInterval(()=>{
      if(player.hp === target){ 
        clearInterval(timer); 
        res(); 
      } else { 
        player.hp += step; 
        render(); 
      }
    }, 30);
  });
}

async function applyEffectsStepByStep(P,O){
  if(P.slots.status==="FIRE"){
    O.eff.Burned=3; 
    appendLog(`<span class="tiny">🔥 ${O.name} получает статус <b>Burned (3)</b>.</span>`);
    render(); await sleep(500);
  }
  if(P.slots.status==="FROSEN"){
    O.eff.Frost=1;
    appendLog(`<span class="tiny">❄️ ${O.name} получает статус <b>Frost (1)</b>.</span>`);
    render(); await sleep(500);
  }
  if(P.slots.status==="CURSED"){
    O.eff.Cursed=2;
    appendLog(`<span class="tiny">☠️ ${O.name} получает статус <b>Cursed (2)</b>.</span>`);
    render(); await sleep(500);
  }
  if(P.slots.status==="BLESSED"){
    const heal = rnd(1,10);
    P.hp = clamp(P.hp+heal,0,100);
    appendLog(`<span class="tiny">✨ ${P.name} исцеляется на <b>${heal}</b> HP.</span>`);
    render(); await sleep(500);
  }

  if(P.slots.buff==="OF RAGE"){
    P.eff.Rage=2;
    appendLog(`<span class="tiny">💢 ${P.name} получает бафф <b>Rage (2)</b>.</span>`);
    render(); await sleep(500);
  }
  if(P.slots.buff==="OF JUSTICE"){
    P.eff.Justice=2;
    appendLog(`<span class="tiny">⚖️ ${P.name} получает бафф <b>Justice (2)</b>.</span>`);
    render(); await sleep(500);
  }
}

/* ---------- Init / Reset ---------- */
function resetGame(){
  gameOver = false;
  state.round = 1;
  state.players = [0,1].map(i=>({
    name: i===0 ? "Такеши" : "Мицуки",
    hp:100, deck:createDeck(), hand:[], slots:{}, done:false,
    eff:{Burned:0,Frost:0,Cursed:0,Rage:0,Justice:0}
  }));
  state.placedThisTurn = [false,false];
  ui.log.innerHTML = "";

  if(!introPlayed){
    introPlayed = true;

    state.lockUI = true;
    state.players.forEach(p=>{ p.done = true; p.slots = {}; p.hand = []; });
    render();

    (async () => {
      await bubblesSequence();
      startRound(true);
    })();
  } else {
    startRound(true);
  }
}

resetGame();

/* ---------- Автопуск музыки ---------- */
(function(){
  const bgm=document.getElementById('bgm');
  if(!bgm) return;
  
  bgm.volume = 0.05;
  bgm.loop = true; // Добавим зацикливание для фоновой музыки

  const launchMusic = () => {
    bgm.play().catch(e => {
      console.error("Ошибка при запуске BGM:", e);
    });
    
    document.removeEventListener('pointerdown', launchMusic);
    document.removeEventListener('keydown', launchMusic);
  };
  
  document.addEventListener('pointerdown', launchMusic, {once:true});
  document.addEventListener('keydown', launchMusic, {once:true});
})();

/* ---------- Hint (правый клик) helpers & listeners ---------- */
function getHintForKey(raw){
  const key = String(raw||'').trim().toUpperCase();
  const norm = key.replace(/\s+/g,' ').trim();
  return (window.HINTS && (window.HINTS[norm] || window.HINTS[key])) || null;
}

function showHintNear(text, x, y){
  const data = getHintForKey(text);
  const title = hintEl.querySelector('.hintTitle');
  const body  = hintEl.querySelector('.hintText');

  if(!data){
    title.textContent = (text||'').toUpperCase();
    body.textContent  = 'Описание не найдено.';
  }else{
    title.textContent = data.title;
    body.textContent  = data.desc;
  }

  // Определяем тип слова и красим заголовок
  const t = wordType(text);
  title.style.color = HINT_COLORS[t] || "#fff";

  // позиционирование как у тебя раньше...
  hintEl.style.display = 'block';
  hintEl.classList.add('show');

  const BOX = 300, GAP = 12;
  let left = x + GAP;
  let top  = y - BOX - GAP;

  const vw = window.innerWidth, vh = window.innerHeight;
  if(left + BOX > vw - 8) left = vw - BOX - 8;
  if(top < 8) top = 8;

  hintEl.style.left = left + 'px';
  hintEl.style.top  = top  + 'px';

  hintOpenedAt = Date.now();
}

function hideHint(){
  hintEl.classList.remove('show');
  setTimeout(()=>{ hintEl.style.display='none'; }, 120);
}
// ПКМ по карточке/слоту — показать подсказку
document.addEventListener('contextmenu', (ev)=>{
  const card = ev.target.closest('.card');
  const slot = ev.target.closest('.slot');
  if(card || (slot && slot.classList.contains('filled'))){
    ev.preventDefault();
    ev.stopPropagation();
    const text = (card ? card.textContent : slot.textContent) || '';
    showHintNear(text, ev.clientX, ev.clientY);
  }
});

// Любой ЛЕВЫЙ клик/тап, скролл, ресайз — закрыть подсказку.
// Правую кнопку игнорируем, иначе она срабатывает раньше contextmenu.
function globalHideHandler(e){
  // e.button: 0 — ЛКМ/тап, 1 — колесо, 2 — ПКМ
  if (e && typeof e.button === 'number' && e.button === 2) return; // игнор ПКМ
  hideHint();
}
window.addEventListener('pointerdown', globalHideHandler, {passive:true});
window.addEventListener('scroll',      globalHideHandler, {passive:true});
window.addEventListener('resize',      globalHideHandler, {passive:true});

// Также закрываем по Esc
window.addEventListener('keydown', (e)=>{
  if(e.key === 'Escape') hideHint();
});

async function portraitsClash(){
  return new Promise((resolve)=>{
    const wrap = document.querySelector('.portraits');
    const fx   = document.getElementById('clashFx');
    if(!wrap){ resolve(); return; }

    const onEnd = () => {
      wrap.removeEventListener('animationend', onEnd);
      wrap.classList.remove('duel');
      resolve();
    };
    wrap.addEventListener('animationend', onEnd, { once:true });

    // старт рывка
    wrap.classList.add('duel');

    // вспышка в момент "столкновения"
    // тайминги синхронизированы с 40–60% длительности (600 мс)
    setTimeout(()=> fx && fx.classList.add('show'), 230);
    
    playSound("slash.mp3");

    setTimeout(()=> fx && fx.classList.remove('show'), 460);
  });
}

function playSound(src){
  const a = new Audio("sfx/" + src);
  a.play().catch(()=>{});
}

function playSoundAwait(src){
  return new Promise(res => {
    const a = new Audio("sfx/" + src);
    a.addEventListener('ended', res, { once:true });
    a.play().catch(res);
  });
}

async function playSlotSoundsSequential(charName, slots){
  const order = ["mult","status","action","buff"];
  for (const key of order){
    const text = (slots[key] || "").toLowerCase().replace(/\s+/g,'');
    if (!text) continue;
    await playSoundAwait(charName + "/" + text + ".mp3");
  }
}