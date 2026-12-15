// Boot, loading screen, hub/fight HUD, input, main loop.
import { loadAll, A, draw } from './assets.js';
import { S, D, initData, load, save, resetAll, computeFx, deployedCount, FX, towerBurstUnlocked } from './state.js';
import * as G from './game.js';
import * as Au from './audio.js';
import * as Hub from './hub.js';
import { h, pick, EL_COLOR } from './util.js';
import { icon, toast, openScreen, closeScreen, setUnit } from './ui.js';

const cv = document.getElementById('game'), ctx = cv.getContext('2d');
const hubEl = document.getElementById('hub'), fightEl = document.getElementById('fight');
let mode = 'loading', selSlot = null, last = performance.now(), t = 0, hudRef = null;

function resize() {
  cv.width = window.innerWidth; cv.height = window.innerHeight; // backing store = full window, never a safe-area-reduced box
  ctx.imageSmoothingEnabled = false; G.setView(cv.width, cv.height); setUnit();
}
window.addEventListener('resize', resize); window.addEventListener('orientationchange', resize);

// ---------- loading screen: flickering torch + citadel silhouette + rotating tips ----------
function runLoading() {
  const lc = document.getElementById('loadcv'), lx = lc.getContext('2d'), tip = document.getElementById('loadtip'); lx.imageSmoothingEnabled = false;
  const tips = [
    'Loading…', 'The Citadel remembers every wall it has lost. Keep your banners high.', 'Fire finishes what the crypt would revive.',
  ];
  let i = 0, alive = true;
  const swap = () => { const arr = D.tips?.length ? D.tips : tips; tip.textContent = pick(arr); };
  tip.textContent = tips[1]; const ti = setInterval(swap, 2600);
  (function frame() {
    if (!alive) return;
    lx.clearRect(0, 0, 160, 96); lx.fillStyle = '#090608'; lx.fillRect(0, 0, 160, 96);
    draw(lx, 'loading_citadel_silhouette', 0, 80, 56, 1, { alpha: 0.9 });
    draw(lx, 'loading_torch', Math.floor(performance.now() / 120) % 4, 28, 54, 1); draw(lx, 'loading_torch', Math.floor(performance.now() / 120 + 2) % 4, 132, 54, 1);
    requestAnimationFrame(frame);
  })();
  return () => { alive = false; clearInterval(ti); };
}

async function boot() {
  resize();
  const bar = document.querySelector('#loadbar i');
  const t0 = performance.now();
  let stopLoad = () => {};
  try {
    await loadAll((p) => { bar.style.width = (p * 100).toFixed(0) + '%'; });
    initData(); load(); computeFx();
    stopLoad = runLoading();
    await new Promise((r) => setTimeout(r, Math.max(0, 1500 - (performance.now() - t0))));
  } catch (e) {
    document.getElementById('loadtip').textContent = 'Failed to load game data: ' + e.message + ' (serve the folder over http, e.g. npx serve .)';
    console.error(e); return;
  }
  stopLoad(); document.getElementById('loading').remove();
  Hub.setOnChange(refreshHub);
  showHub(); mode = 'hub'; requestAnimationFrame(loop);
}

// ---------- hub ----------
function showHub() {
  fightEl.classList.add('hidden'); hubEl.classList.remove('hidden'); G.endRun(); G.setView(cv.width, cv.height); refreshHub();
}
function refreshHub() {
  const map = D.maps[S.selMap], best = S.best[map.id] || 0, locked = S.selMap > 0 && !S.cleared[D.maps[S.selMap - 1].id];
  const btn = (txt, fn, dis) => h('button', { class: 'btn', disabled: dis ? 'disabled' : null, onclick: () => { Au.initAudio(); Au.startAmbience(); Au.click(); fn(); } }, txt);
  hubEl.replaceChildren(
    h('div', { class: 'topbar' }, h('span', { class: 'stat' }, icon('ui_stat_gold', 2), S.gold),
      h('div', { class: 'title' }, `${map.name.toUpperCase()} • BEST ${best}/8 • ${deployedCount()}/7 DEPLOYED`),
      h('div', { class: 'shards' }, Object.keys(S.shards).map((e) => h('span', { class: 'stat' }, icon('ui_emblem_' + e, 1), S.shards[e])), S.hasMythic ? h('span', { class: 'stat' }, icon('pickup_mythic_core', 1), S.cores) : null)),
    h('div', { class: 'botbar' },
      btn('◀', () => { S.selMap = (S.selMap + D.maps.length - 1) % D.maps.length; save(); refreshHub(); }), btn('▶', () => { S.selMap = (S.selMap + 1) % D.maps.length; save(); refreshHub(); }),
      btn(locked ? 'LOCKED' : 'BATTLE', startBattle, locked),
      btn('SLOTS', () => Hub.openRoster(selSlot)), btn('SKILLS', () => Hub.openTree()), btn('SALVAGE', Hub.openSalvage),
      shopOn() ? btn('SHOP', Hub.openShop) : null, S.hasMythic ? btn('MYTHIC', Hub.openMythic) : null,   // Mythic tab stays hidden until the first Mythical soldier
      btn(S.muted ? 'SND OFF' : 'SND', () => { S.muted = !S.muted; Au.setMuted(S.muted); save(); refreshHub(); }),
      btn(resetArmed ? 'SURE?' : 'RST', () => { if (resetArmed) { resetAll(); computeFx(); resetArmed = false; } else { resetArmed = true; setTimeout(() => { resetArmed = false; refreshHub(); }, 3000); } refreshHub(); })));
}
let resetArmed = false;
const shopOn = () => !!S.nodes.money_stock_size_1;

// ---------- fight ----------
function startBattle() {
  if (!S.slots.some(Boolean)) return toast('Deploy at least one soldier first');
  hubEl.classList.add('hidden'); fightEl.classList.remove('hidden');
  const run = G.startRun(S.selMap, {
    end: (win) => setTimeout(() => endScreen(win), 900),
    decree: () => decreeScreen(),
    drop: (def, level, first) => { toast(`${def.name} (${def.rarity.toUpperCase()}) Lv${level}`); if (first) { S.mythicSeen = true; toast('MYTHICAL OBTAINED — Mythic upgrades unlocked!', 4200); } },
  });
  fightEl.replaceChildren(h('div', { class: 'fhud' },
    h('div', { class: 'hpbar' }, h('i', { class: 'lft' }), h('div', { class: 'mid' }, h('i', { class: 'fill', id: 'hpfill' })), h('i', { class: 'rgt' })),
    h('span', { id: 'wavec' }, '1/8'), h('span', { class: 'stat' }, icon('ui_stat_gold', 2), h('span', { id: 'goldc' }, S.gold)), h('span', { class: 'grow' }),
    h('button', { class: 'btn', id: 'pause', onclick: pauseScreen }, 'II')));
  mode = 'fight'; G.startWave();
  document.getElementById('wavec').textContent = `${run.wave}/${run.waves}`;
}
function pauseScreen() {
  const R = G.R; if (!R || R.phase === 'win' || R.phase === 'lose') return; R.paused = true;
  openScreen('PAUSED', h('div', { class: 'decree' }, h('button', { class: 'btn big', onclick: () => { R.paused = false; closeScreen(); } }, 'RESUME'), h('button', { class: 'btn big', onclick: () => { closeScreen(); R.paused = false; R.phase = 'lose'; endScreen(false, true); } }, 'RETREAT')), false);
}
function decreeScreen() {
  const R = G.R; R.paused = true; let rolled = null; Au.stinger('fate');
  const body = h('div', { class: 'decree' }), pool = ['Iron Hides', 'Brittle Bones', 'Swift Dead', 'Thin Ranks', 'Endless Legion', 'Dimmed Eyes', 'Fevered Rage', 'Dragging Feet'];
  const reel = h('div', { class: 'reel' }, '?'), go = h('button', { class: 'btn big' }, 'ROLL FATE');
  body.append(h('div', { class: 'kind' }, 'SIEGE DECREE'), h('div', { style: 'color:#a99d86;font-weight:400' }, `Wave ${R.wave}/${R.waves} cleared. Fate cuts both ways.`), reel, go);
  openScreen('FATE ROLL', body, false);
  go.onclick = () => {
    if (rolled) { G.applyDecree(rolled); closeScreen(); R.paused = false; G.startWave(); document.getElementById('wavec').textContent = `${R.wave}/${R.waves}`; return; }
    go.disabled = true; let n = 0;
    const iv = setInterval(() => {
      reel.textContent = pick(pool); Au.click();
      if (++n > 14) {
        clearInterval(iv); rolled = G.rollDecree(); Au.stinger(rolled.kind === 'ENEMY NERF' ? 'win' : 'boss');
        reel.textContent = rolled.title;
        const cls = rolled.kind === 'ENEMY BUFF' ? 'buff' : rolled.kind === 'ENEMY NERF' ? 'nerf' : 'doom';
        body.insertBefore(h('div', { class: 'kind ' + cls }, rolled.kind), reel);
        body.insertBefore(h('div', {}, rolled.desc), go);
        body.insertBefore(h('div', { class: 'stat' }, `Gold x${rolled.gold}  ·  Drops x${rolled.drop}`), go);
        go.textContent = 'FACE THE WAVE'; go.disabled = false;
      }
    }, 70);
  };
}
function endScreen(win, retreat) {
  const R = G.R; if (!R) return; R.paused = true; save();
  openScreen(win ? 'CITADEL HOLDS' : retreat ? 'RETREATED' : 'CITADEL FALLEN',
    h('div', { class: 'decree' }, h('div', { class: 'kind' }, `${R.map.name} — wave ${R.wave}/${R.waves}`), h('div', {}, `Kills ${R.kills} · Gold +${R.gold} · Soldiers found ${R.drops}`), win ? h('div', { class: 'up' }, 'Next map unlocked') : null,
      h('button', { class: 'btn big', onclick: () => { closeScreen(); showHub(); mode = 'hub'; } }, 'RETURN')), false);
}

// ---------- input ----------
let down = null;
cv.addEventListener('pointerdown', (e) => {
  Au.initAudio(); down = { x: e.clientX, y: e.clientY, t: performance.now() };
  if (mode === 'fight') G.setPointer(e.clientX, e.clientY);
  else if (mode === 'hub') for (let i = 0; i < 7; i++) { const p = G.padScreen(i); if (Math.abs(p.x - e.clientX) < 20 && Math.abs(p.y - e.clientY) < 26) { selSlot = i; Hub.openRoster(i); break; } }
});
cv.addEventListener('pointermove', (e) => { if (mode === 'fight' && (e.pointerType !== 'touch' || down)) G.setPointer(e.clientX, e.clientY); });
cv.addEventListener('pointerup', (e) => { if (mode === 'fight' && down && performance.now() - down.t < 220 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 12) G.tapBurst(); down = null; });
cv.addEventListener('contextmenu', (e) => e.preventDefault());

function loop(now) {
  const dt = Math.min(0.06, (now - last) / 1000); last = now; t += dt;
  if (mode === 'fight' && G.R) {
    G.update(dt); G.render(ctx);
    const R = G.R, f = document.getElementById('hpfill');
    if (f) f.style.width = Math.max(0, (R.castle.hp / R.castle.max) * 100) + '%';
    const g = document.getElementById('goldc'); if (g) g.textContent = S.gold;
    const w = document.getElementById('wavec'); if (w) w.textContent = `${Math.max(1, R.wave)}/${R.waves}`;
  } else if (mode === 'hub') G.renderHub(ctx, t, selSlot);
  requestAnimationFrame(loop);
}
boot();
window.__dbg = { G, S, D, Hub };
