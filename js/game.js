// Combat simulation + rendering. World units: castle at (0,0); camera is locked on the castle.
import { A, draw, spr } from './assets.js';
import { S, D, FX, unitStats, towerBurstUnlocked, circleBurstUnlocked, rollDrop, addSoldier, save } from './state.js';
import * as Au from './audio.js';
import { clamp, rand, randi, pick, weighted, dist, EL_COLOR, ELEMENTS } from './util.js';

const CAS_SC = 6;          // castle logical scale (screen scale is snapped to an integer in applyZoom)
const BASE_H = 460;        // logical view height of the old hub camera
const COMBAT_OUT = 1.30;   // data/gameplay_hooks.json: new_zoom = old_zoom / 1.30
const RU = 26;             // world units per "range" point in data/soldiers.json
const SHADOW = 'rgba(9,6,8,0.706)'; // flat alpha-180 contact shadow
export const cam = { W: 800, H: 450, Z: 1, k: 4, cas: 6, oy: 0 };
export let R = null;        // current run (null while in the hub)

export function setView(w, h) { cam.W = w; cam.H = h; applyZoom(); floorDirty = true; }
function applyZoom() {
  cam.Z = cam.H / (BASE_H * (R ? COMBAT_OUT : 1));
  cam.k = Math.max(1, Math.round(CAS_SC * cam.Z));
  cam.cas = cam.k / cam.Z;
  cam.oy = R ? 0 : cam.H * 0.04;
}
const sx = (x) => cam.W / 2 + x * cam.Z;
const sy = (y) => cam.H / 2 + cam.oy + y * cam.Z;
const ks = (sc = 1) => Math.max(1, Math.round(sc * cam.Z));
export const toWorld = (px, py) => ({ x: (px - cam.W / 2) / cam.Z, y: (py - cam.H / 2 - cam.oy) / cam.Z });

// ---------- castle ----------
export function castleTier() { const n = Object.keys(S.nodes).filter((k) => k.startsWith('tower_')).length; return n >= 30 ? 3 : n >= 12 ? 2 : 1; }
function castleInfo() {
  const id = 'castle_tier_' + castleTier(), a = A.byId.get(id);
  return { id, fw: a?.frame_size.w || 32, fh: a?.frame_size.h || 32, anchors: a?.pad_anchors || [] };
}
export function padWorld(i) {
  const c = castleInfo(), an = c.anchors[i] || { x: c.fw / 2, y: c.fh / 2 };
  return { x: (an.x - c.fw / 2) * cam.cas, y: (an.y - c.fh / 2) * cam.cas };
}
const castleR = () => castleInfo().fw * cam.cas * 0.42;

// ---------- floor cache ----------
let floorCv = null, floorDirty = true, floorKey = '';
function hash(i, j) { let h = (i * 374761393 + j * 668265263) | 0; h = (h ^ (h >> 13)) * 1274126177; return ((h ^ (h >> 16)) >>> 0) / 4294967296; }
const DECOR = {
  chapel_crypt: ['prop_tombstone', 'prop_bone_pile', 'prop_candle_ring', 'prop_urn'], bell_belfry: ['prop_icicles', 'prop_rubble', 'prop_urn', 'prop_bell'],
  sunken_ossuary: ['prop_kelp', 'prop_bone_pile', 'prop_rubble'], ashen_nave: ['prop_rubble', 'prop_bone_pile', 'prop_brazier', 'prop_urn'],
  iron_reliquary: ['prop_weapon_rack', 'prop_anvil', 'prop_rubble'], gilded_throne_vault: ['prop_gold_pile', 'prop_chest_closed', 'prop_banner_red', 'prop_urn'],
};
function buildFloor(map) {
  const key = `${map.id}|${cam.W}x${cam.H}|${cam.Z.toFixed(3)}|${R ? R.islands?.length : 0}`;
  if (!floorDirty && floorKey === key && floorCv) return;
  floorDirty = false; floorKey = key;
  floorCv = floorCv || document.createElement('canvas');
  floorCv.width = cam.W; floorCv.height = cam.H;
  const x = floorCv.getContext('2d'); x.imageSmoothingEnabled = false;
  const k2 = ks(2), T = 16 * k2, sunken = map.id === 'sunken_ossuary';
  const ox = Math.round(sx(0)) % T, oy = Math.round(sy(0)) % T;
  for (let j = -1; j * T < cam.H + T; j++) for (let i = -1; i * T < cam.W + T; i++) {
    const id = sunken ? 'sunken_ossuary_water' : map.floor_tiles[Math.floor(hash(i, j) * 4)].split('/').pop().replace('.png', '');
    draw(x, id, 0, ox + i * T, oy + j * T, k2, { ax: 0, ay: 0 });
  }
  if (sunken && R) {
    for (const isl of [{ x: 0, y: 0, r: castleR() + 50 }, ...R.islands]) {
      x.save(); x.beginPath(); x.arc(sx(isl.x), sy(isl.y), isl.r * cam.Z, 0, 7); x.clip();
      for (let j = -1; j * T < cam.H + T; j++) for (let i = -1; i * T < cam.W + T; i++) draw(x, 'sunken_ossuary_dry_island', 0, ox + i * T, oy + j * T, k2, { ax: 0, ay: 0 });
      x.restore();
    }
  }
  const decor = DECOR[map.id] || [];
  for (let n = 0; n < 16; n++) {
    const a = hash(n, 11) * 6.283, rr = 150 + hash(n, 7) * 420, px = Math.cos(a) * rr * 1.6, py = Math.sin(a) * rr * 0.62;
    if (Math.abs(px) > cam.W / cam.Z / 2 - 20 || Math.abs(py) > cam.H / cam.Z / 2 - 20) continue;
    draw(x, decor[n % decor.length], 0, sx(px), sy(py), ks(1), { alpha: 0.7 });
  }
  x.fillStyle = 'rgba(9,6,8,0.26)'; x.fillRect(0, 0, cam.W, cam.H);       // keep floors dark / low contrast
  const g = x.createRadialGradient(cam.W / 2, cam.H / 2, cam.H * 0.35, cam.W / 2, cam.H / 2, cam.W * 0.62);
  g.addColorStop(0, 'rgba(9,6,8,0)'); g.addColorStop(1, 'rgba(9,6,8,0.78)');
  x.fillStyle = g; x.fillRect(0, 0, cam.W, cam.H);
}

// ---------- small draw helpers ----------
function shadow(ctx, x, y, w) { ctx.fillStyle = SHADOW; ctx.beginPath(); ctx.ellipse(Math.round(x), Math.round(y), w, Math.max(2, w * 0.36), 0, 0, 7); ctx.fill(); }
// draw strip `id` so its on-screen diameter ≈ d world units, with an integer pixel scale
function drawFit(ctx, id, f, x, y, d, o) { const p = spr(id); if (!p) return; draw(ctx, id, f, sx(x), sy(y), Math.max(1, Math.round((d * cam.Z) / p.fw)), o); }

// ---------- run setup ----------
export function startRun(mapIdx, cb) {
  const map = D.maps[mapIdx];
  R = {
    map, idx: mapIdx, stage: mapIdx + 1, wave: 0, waves: 8, t: 0, phase: 'between', cb, paused: false,
    enemies: [], corpses: [], projs: [], parts: [], texts: [], picks: [], zones: [], eProjs: [],
    castle: { hp: 0, max: 0, flash: 0 }, soldiers: [], circle: { x: 0, y: -120, r: 60, cd: 0.4, f: 0, slowT: 0 }, ptr: { x: 0, y: -120 },
    toSpawn: 0, spawnT: 0, dec: null, mods: { hp: 1, spd: 1, dmg: 1, count: 1, gold: 1, drop: 1 }, combo: 0, comboT: 0, coinChain: 0, coinT: 0,
    tb: 0, cb2: 0, tbFlash: 0, cbFlash: 0, shake: 0, gold: 0, kills: 0, drops: 0, bossDead: false, boss: null,
    bellT: 11, bellWarn: 0, toll: 0, ash: [], pillars: [], islands: [], veils: [], guards: [], tint: 0, introT: 1.2,
  };
  applyZoom();
  const max = (720 + (FX.gate || 0)) * (1 + (FX.hp || 0));
  R.castle.max = R.castle.hp = max;
  R.soldiers = S.slots.map((uid, i) => (uid ? mkSoldier(S.roster.find((u) => u.uid === uid), i) : null)).filter(Boolean);
  setupMap();
  floorDirty = true; buildFloor(map);
  Au.initAudio(); Au.startAmbience();
  return R;
}
export function endRun() { R = null; applyZoom(); floorDirty = true; }

function setupMap() {
  const id = R.map.id;
  if (id === 'sunken_ossuary') {
    for (let i = 0; i < 4; i++) { const a = (i / 4) * 6.283 + rand(-0.3, 0.3), d = rand(210, 300); R.islands.push({ x: Math.cos(a) * d * 1.4, y: Math.sin(a) * d * 0.7, r: 62 }); }
  }
  if (id === 'iron_reliquary') {
    for (let i = 0; i < 4; i++) { const a = 0.785 + i * 1.571; R.pillars.push({ x: Math.cos(a) * 250 * 1.35, y: Math.sin(a) * 250 * 0.75, hp: 150, max: 150, cracked: false }); }
  }
  if (id === 'ashen_nave') for (let i = 0; i < 7; i++) R.ash.push({ x: rand(-700, 700), y: rand(-300, 300), v: rand(8, 22), s: rand(2, 4) });
}

function mkSoldier(u, i) {
  const d = D.sold.get(u.id), st = unitStats(u), skill = d.skill || {};
  const cdm = skill.desc?.match(/Every (\d+)s/);
  const mult = 1 + (FX.sHp || 0);
  return {
    u, d, st, slot: i, x: padWorld(i).x, y: padWorld(i).y, hp: st.hp * mult, max: st.hp * mult, cd: rand(0, 1), skillCd: rand(2, 5), down: 0, ph: rand(0, 6),
    leash: { melee: 88, ranged: 42, mage: 48, healer: 28 }[d.cls] || 40, face: 1, flash: 0, el: d.element,
    sigCd: (skill.kind === 'mythic_signature' ? 9 : cdm ? +cdm[1] : 6) * (1 - Math.min(0.5, FX.sCd || 0)),
  };
}

// ---------- decree / fate ----------
const BUFF = [
  ['Iron Hides', 'Enemies +35% HP', { hp: 1.35 }, 1.3, 1.25], ['Swift Dead', 'Enemies +28% speed', { spd: 1.28 }, 1.25, 1.2],
  ['Endless Legion', '+40% more enemies', { count: 1.4 }, 1.35, 1.2], ['Fevered Rage', 'Enemies +30% damage', { dmg: 1.3 }, 1.2, 1.15],
  ['Plague of Eyes', 'Enemies +20% HP, +15% speed', { hp: 1.2, spd: 1.15 }, 1.3, 1.2],
];
const NERF = [
  ['Brittle Bones', 'Enemies -28% HP', { hp: 0.72 }, 0.8, 0.8], ['Dragging Feet', 'Enemies -22% speed', { spd: 0.78 }, 0.85, 0.9],
  ['Thin Ranks', '-30% fewer enemies', { count: 0.7 }, 0.75, 0.8], ['Dimmed Eyes', 'Enemies -25% damage', { dmg: 0.75 }, 0.85, 0.9],
];
export function rollDecree() {
  const r = Math.random();
  if (r < 0.08) { const a = pick(BUFF), b = pick(BUFF.filter((x) => x !== a)); return { kind: 'DOOM', title: `${a[0]} + ${b[0]}`, desc: `${a[1]}; ${b[1]}`, mods: mergeMods(a[2], b[2]), gold: 1.9, drop: 1.6 }; }
  const buff = r < 0.66, e = pick(buff ? BUFF : NERF);
  return { kind: buff ? 'ENEMY BUFF' : 'ENEMY NERF', title: e[0], desc: e[1], mods: e[2], gold: e[3], drop: e[4] };
}
function mergeMods(a, b) { const m = { ...a }; for (const k in b) m[k] = (m[k] || 1) * b[k]; return m; }
export function applyDecree(dc) {
  R.dec = dc; R.mods = { hp: 1, spd: 1, dmg: 1, count: 1, gold: dc.gold, drop: dc.drop, ...dc.mods };
}

// ---------- waves ----------
const ARCH = {
  grunt: { hp: 40, spd: 26, dmg: 6, r: 12, gold: 1, drop: 0.006 }, swarmer: { hp: 16, spd: 48, dmg: 3, r: 9, gold: 0.5, drop: 0.002 },
  brute: { hp: 190, spd: 17, dmg: 18, r: 18, gold: 3, drop: 0.02 }, caster: { hp: 38, spd: 20, dmg: 10, r: 12, gold: 2, drop: 0.015, range: 120 },
  elite: { hp: 320, spd: 23, dmg: 22, r: 16, gold: 6, drop: 0.06 }, unique: { hp: 260, spd: 21, dmg: 14, r: 16, gold: 7, drop: 0.08 },
};
export function startWave() {
  R.wave++; R.phase = 'fight';
  const base = 12 + 4.5 * R.wave + 2.5 * R.stage;
  R.toSpawn = Math.round(base * R.mods.count * (R.wave === R.waves ? 0.6 : 1)); R.spawnT = 0.4;
  if (R.wave === R.waves) spawnBoss();
}
function spawnPoint(a) {
  const hw = cam.W / cam.Z / 2 + 44, hh = cam.H / cam.Z / 2 + 44, c = Math.abs(Math.cos(a)) || 1e-4, s = Math.abs(Math.sin(a)) || 1e-4, t = Math.min(hw / c, hh / s);
  return { x: Math.cos(a) * t, y: Math.sin(a) * t };
}
function spawnGroup() {
  const n = Math.min(R.toSpawn, randi(6, 10) + Math.floor(R.wave / 2)), arms = randi(2, 4), base = rand(0, 6.283);
  const angs = Array.from({ length: arms }, (_, i) => base + (i * 6.283) / arms + rand(-0.4, 0.4));
  const w = R.wave;
  for (let i = 0; i < n; i++) {
    const kind = weighted(['grunt', 'swarmer', 'brute', 'caster', 'elite', 'unique'], (k) => ({
      grunt: 5, swarmer: 3.2, brute: w >= 3 ? 0.6 + 0.3 * w : 0, caster: w >= 3 ? 1.2 : 0, elite: w >= 4 ? 0.5 + 0.2 * w : 0, unique: w >= 2 ? 0.8 : 0,
    })[k]);
    const p = spawnPoint(pick(angs) + rand(-0.2, 0.2)), out = rand(0, 60), l = Math.hypot(p.x, p.y);
    mkEnemy(kind, p.x * (1 + out / l), p.y * (1 + out / l));
  }
  R.toSpawn -= n;
}
function mkEnemy(kind, x, y) {
  const a = ARCH[kind], def = R.map.enemies.find((e) => e.archetype === kind) || R.map.enemies[0];
  const hpM = (1 + 0.2 * (R.wave - 1) + 0.45 * (R.stage - 1)) * R.mods.hp * rand(0.9, 1.25);
  const e = {
    x, y, kx: 0, ky: 0, kind, id: def.id, hp: a.hp * hpM, max: a.hp * hpM, spd: a.spd * R.mods.spd * rand(0.8, 1.3), dmg: a.dmg * (1 + 0.08 * (R.wave - 1) + 0.15 * (R.stage - 1)) * R.mods.dmg,
    r: a.r, a, flash: 0, ph: rand(0, 9), curve: rand(-0.55, 0.55), atk: rand(0, 1), blind: 0, root: 0, stun: 0, slow: 1, burn: 0, boost: 0, dead: false, face: 1, revived: false, stolen: 0, tmp: rand(2, 5),
  };
  R.enemies.push(e); return e;
}
function spawnBoss() {
  const b = R.map.boss, a = rand(-2.6, -0.5), p = spawnPoint(a);
  const hp = 2300 * (1 + 0.45 * (R.stage - 1)) * R.mods.hp;
  const e = { x: p.x * 0.8, y: p.y * 0.8, kx: 0, ky: 0, kind: 'boss', id: b.id, boss: true, hp, max: hp, spd: 13 * R.mods.spd, dmg: 30 * R.mods.dmg, r: 34, a: { gold: 90, drop: 1, r: 34 }, flash: 0, ph: 0, curve: 0, atk: 0, blind: 0, root: 0, stun: 0, slow: 1, burn: 0, boost: 0, dead: false, face: 1, state: 'walk', st: 3, tgt: null, revived: true, stolen: 0 };
  R.enemies.push(e); R.boss = e;
  R.zones.push({ kind: 'entrance', x: e.x, y: e.y, r: 90, t: 0, life: 1.1, vfx: 'vfx_boss_entrance' });
  R.shake = 14; Au.stinger('boss'); Au.thud(true);
}

// ---------- damage / kills ----------
function addText(x, y, txt, col, size) { R.texts.push({ x, y, txt, col, size, t: 0, vx: rand(-14, 14) }); }
function spark(x, y, el = 'light', n = 5) {
  R.parts.push({ x, y, vx: 0, vy: 0, t: 0, life: 0.28, kind: 'spark' });
  for (let i = 0; i < n; i++) R.parts.push({ x, y, vx: rand(-90, 90), vy: rand(-110, 40), t: 0, life: rand(0.35, 0.8), kind: 'ember', el });
}
function damageEnemy(e, dmg, src = {}) {
  if (e.dead || dmg <= 0) return;
  let d = dmg;
  if (R.map.id === 'iron_reliquary' && e.shielded && (src.kind === 'ranged' || src.kind === 'tower')) d *= 0.4;
  if (e.guard) d *= 0.6;
  e.hp -= d; e.flash = 0.11;
  if (src.from) { const dx = e.x - src.from.x, dy = e.y - src.from.y, l = Math.hypot(dx, dy) || 1, f = (src.kb ?? 50) * (e.kind === 'brute' || e.boss ? 0.25 : 1); e.kx += (dx / l) * f; e.ky += (dy / l) * f; }
  if (src.slow) e.slow = Math.min(e.slow, 0.55), e.slowT = 1.6;
  if (src.burn) e.burn = 3, e.burnDps = d * 0.4;
  if (src.leech) src.leech.hp = Math.min(src.leech.max, src.leech.hp + d * 0.04);
  const big = d >= 30 || src.crit;
  addText(e.x, e.y - e.r - 6, Math.round(d), src.crit ? '#ffd24a' : big ? '#fff1c0' : '#ffffff', src.crit ? 19 : clamp(10 + Math.log2(d + 1) * 1.5, 10, 17));
  if (src.crit) R.parts.push({ x: e.x, y: e.y, vx: 0, vy: 0, t: 0, life: 0.3, kind: 'crit' });
  Au.hit(R.combo, !!src.crit); if (big) R.shake = Math.max(R.shake, src.crit ? 3 : 1.5);
  if (e.hp <= 0) killEnemy(e, src);
}
function inLit(e) { return Math.hypot(e.x, e.y) < 150 * (1 + (FX.auraR || 0)) + castleR(); }
function killEnemy(e, src) {
  e.dead = true; R.kills++; R.combo++; R.comboT = 1.6;
  if (e.boss) { R.bossDead = true; R.shake = 16; Au.thud(true); }
  const el = src.el || 'light';
  // Chapel Crypt: corpses revive once unless finished by fire or purged inside a lit zone (a living Censer Reviver stops the purge)
  if (R.map.id === 'chapel_crypt' && !e.revived && !e.boss) {
    const censer = R.enemies.some((o) => !o.dead && o.id.endsWith('_unique') && Math.hypot(o.x - e.x, o.y - e.y) < 170);
    const purged = el === 'fire' || e.burning || (inLit(e) && !censer);
    if (!purged) { R.corpses.push({ e, t: 2.4 }); R.parts.push({ x: e.x, y: e.y, vx: 0, vy: 0, t: 0, life: 0.3, kind: 'spark' }); chargeMeters(0.4); return; }
  }
  spark(e.x, e.y, ['light', 'fire', 'dark', 'tree', 'rock'].includes(el) ? el : 'light', e.boss ? 24 : 7);
  chargeMeters(1);
  let g = e.a.gold * (1 + (FX.pay || 0)) * R.mods.gold * (e.boss ? 1 + (FX.bounty || 0) : 1);
  while (g >= 1) { coinAt(e.x, e.y, e.boss ? 3 : 1); g -= 1; if (e.boss) g -= 0; if (e.boss && g > 60) g -= 5; }
  if (Math.random() < g * (1 + (FX.coinCh || 0))) coinAt(e.x, e.y, 1);
  if (e.stolen) for (let i = 0; i < Math.min(8, e.stolen); i++) coinAt(e.x, e.y, Math.ceil(e.stolen / 8));
  if (e.kind === 'elite' && Math.random() < 0.12) R.picks.push(mkPick('heart', e.x, e.y));
  if (Math.random() < e.a.drop * R.mods.drop || e.boss) {
    R.picks.push(mkPick('sigil', e.x, e.y, rollDrop(R.stage, e.boss ? 2.2 : 1)));
    if (S.hasMythic && Math.random() < (e.boss ? 0.35 : 0.004) + (FX.coreCh || 0)) R.picks.push(mkPick('core', e.x + 8, e.y));
  }
}
function chargeMeters(k) {
  if (towerBurstUnlocked() && !R.tbFull) R.tb = Math.min(1, R.tb + 0.011 * k * (1 + (FX.tbCharge || 0)));
  if (circleBurstUnlocked() && !R.cbFull) R.cb2 = Math.min(1, R.cb2 + 0.012 * k);
}
function coinAt(x, y, v) { R.picks.push(mkPick(v > 1 ? 'bag' : 'coin', x + rand(-8, 8), y + rand(-8, 8), v)); }
function mkPick(type, x, y, val) { return { type, x, y, val: val ?? 1, vx: rand(-60, 60), vy: rand(-90, -20), t: 0, ph: rand(0, 5) }; }

// ---------- input ----------
export function setPointer(px, py) { if (!R) return; const w = toWorld(px, py); R.ptr.x = clamp(w.x, -cam.W / cam.Z / 2 + 10, cam.W / cam.Z / 2 - 10); R.ptr.y = clamp(w.y, -cam.H / cam.Z / 2 + 10, cam.H / cam.Z / 2 - 10); }
export function tapBurst() {
  if (!R || R.paused || R.phase !== 'fight' || !circleBurstUnlocked() || R.cb2 < 1) return;
  R.cb2 = 0; R.cbFlash = 0.35;
  const c = R.circle, rad = 120 * (1 + (FX.cbR || 0)), dmg = 90 * (1 + (FX.cbPow || 0)) * (1 + 0.2 * (R.stage - 1));
  const el = dominantElement();
  R.zones.push({ kind: 'burst', x: c.x, y: c.y, r: rad, t: 0, life: 0.6, vfx: `vfx_burst_ring_${el}` });
  for (const e of R.enemies) if (!e.dead && Math.hypot(e.x - c.x, e.y - c.y) < rad) damageEnemy(e, dmg, { kind: 'burst', el, from: c, kb: 160 });
  R.shake = 9; Au.stinger('burst'); Au.thud(true);
}
function dominantElement() { const c = {}; for (const s of R.soldiers) c[s.el] = (c[s.el] || 0) + 1; return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || 'light'; }

// ---------- main update ----------
export function update(dt) {
  if (!R || R.paused) return;
  dt = Math.min(dt, 0.05); R.t += dt;
  R.shake = Math.max(0, R.shake - dt * 22); R.tbFlash = Math.max(0, R.tbFlash - dt); R.cbFlash = Math.max(0, R.cbFlash - dt);
  R.comboT -= dt; if (R.comboT <= 0) R.combo = 0;
  R.coinT -= dt; if (R.coinT <= 0) R.coinChain = 0;
  R.castle.flash = Math.max(0, R.castle.flash - dt);
  R.castle.hp = Math.min(R.castle.max, R.castle.hp + (FX.regen || 0) * dt);
  if (R.phase === 'fight') {
    R.spawnT -= dt;
    if (R.toSpawn > 0 && R.spawnT <= 0) { spawnGroup(); R.spawnT = rand(1.8, 2.8); }
    mapMechanics(dt);
    if (R.toSpawn <= 0 && !R.enemies.some((e) => !e.dead) && !R.corpses.length) waveDone();
  }
  updateAuras();
  updateSoldiers(dt); updateEnemies(dt); updateCircle(dt); updateTower(dt); updateProjs(dt); updateZones(dt); updatePicks(dt); updateFx(dt);
  R.enemies = R.enemies.filter((e) => !e.dead);
  if (R.castle.hp <= 0 && R.phase !== 'lose') { R.phase = 'lose'; Au.stinger('lose'); R.cb?.end(false); }
}
function waveDone() {
  S.best[R.map.id] = Math.max(S.best[R.map.id] || 0, R.wave);
  const interest = Math.floor(S.gold * (FX.interest || 0)); if (interest) S.gold += interest;
  save();
  if (R.wave >= R.waves) { R.phase = 'win'; S.cleared[R.map.id] = true; Au.stinger('win'); R.cb?.end(true); return; }
  R.phase = 'between'; R.mods = { hp: 1, spd: 1, dmg: 1, count: 1, gold: 1, drop: 1 }; R.dec = null;
  R.cb?.decree();
}

function updateAuras() {
  R.veils = []; R.guards = [];
  for (const e of R.enemies) if (!e.dead && e.id.endsWith('_unique')) { if (R.map.id === 'ashen_nave') R.veils.push(e); if (R.map.id === 'iron_reliquary') R.guards.push(e); }
}

function mapMechanics(dt) {
  const id = R.map.id;
  if (id === 'bell_belfry') {
    R.bellT -= dt; R.bellWarn = R.bellT < 1.2 ? 1 : 0;
    if (R.bellT <= 0) { R.bellT = 11 + rand(0, 3); R.toll = 2.2; Au.bell(); R.shake = Math.max(R.shake, 5); for (const e of R.enemies) e.boost = 2.2; }
    R.toll = Math.max(0, R.toll - dt);
  }
  if (id === 'ashen_nave') for (const a of R.ash) { a.x += a.v * dt; if (a.x > 760) a.x = -760; }
}

function updateSoldiers(dt) {
  const n = {}; for (const s of R.soldiers) n[s.el] = (n[s.el] || 0) + 1;
  const targets = R.enemies.filter((e) => !e.dead && !e.shroud);
  for (const s of R.soldiers) {
    s.flash = Math.max(0, s.flash - dt);
    if (s.down > 0) { s.down -= dt; if (s.down <= 0) { s.hp = s.max * 0.5; } continue; }
    const pad = padWorld(s.slot), same = (n[s.el] || 1) - 1, res = 1 + (FX.sRes || 0);
    let tgt = null, bd = 1e9;
    for (const e of targets) { const d = Math.hypot(e.x - s.x, e.y - s.y); if (d < bd) { bd = d; tgt = e; } }
    let gx = pad.x + Math.sin(R.t * 0.8 + s.ph) * 4, gy = pad.y + Math.cos(R.t * 0.9 + s.ph) * 2;
    if (s.d.cls === 'healer') { gx = (s.slot - 3) * 14; gy = castleInfo().fh * cam.cas * 0.5 - 6 + Math.sin(R.t * 2 + s.ph) * 3; }   // pulse near the gatehouse
    else if (tgt && bd < 420) {
      const dx = tgt.x - pad.x, dy = tgt.y - pad.y, l = Math.hypot(dx, dy) || 1;
      const reach = s.d.cls === 'melee' ? Math.min(s.leash, Math.max(0, l - 26)) : s.leash * 0.75;       // melee steps out to the perimeter; ranged/mage slide along the rim
      gx = pad.x + (dx / l) * reach; gy = pad.y + (dy / l) * reach * (s.d.cls === 'melee' ? 1 : 0.6);
    }
    const mx = gx - s.x, my = gy - s.y, ml = Math.hypot(mx, my);
    if (ml > 1) { const sp = Math.min(ml, 85 * dt); s.x += (mx / ml) * sp; s.y += (my / ml) * sp; if (Math.abs(mx) > 2) s.face = mx > 0 ? 1 : -1; }
    if (s.el === 'tree') s.hp = Math.min(s.max, s.hp + s.max * 0.01 * res * dt);
    // attack
    const spdMul = (1 + (FX.sSpd || 0)) * (s.el === 'light' ? 1 + 0.08 * same * res : 1);
    s.cd -= dt * s.st.spd * spdMul;
    const cls = s.d.cls, clsMul = 1 + (cls === 'melee' ? FX.sMelee : cls === 'ranged' ? FX.sRanged : cls === 'mage' ? FX.sMage : FX.sHeal || 0) + (FX.aura || 0);
    if (s.cd <= 0) {
      if (cls === 'healer') {
        s.cd = 1;
        const amt = Math.max(2, s.st.heal) * clsMul * 2.2;
        let low = null, lr = 1;
        for (const o of R.soldiers) if (o.down <= 0 && o.hp / o.max < lr) { lr = o.hp / o.max; low = o; }
        if (low && lr < 0.98) { low.hp = Math.min(low.max, low.hp + amt); addText(low.x, low.y - 16, '+' + Math.round(amt), '#7dffa0', 11); R.parts.push({ x: low.x, y: low.y - 8, vx: 0, vy: -20, t: 0, life: 0.5, kind: 'ember', el: 'tree' }); }
        else if (R.castle.hp < R.castle.max) R.castle.hp = Math.min(R.castle.max, R.castle.hp + amt * 0.8);
      } else if (tgt) {
        const rng = s.st.range * RU, dmg = s.st.dmg * clsMul * 1.15;
        if (cls === 'melee' && bd < rng + tgt.r + 10) {
          s.cd = 1; damageEnemy(tgt, dmg, { kind: 'melee', el: s.el, from: s, kb: 60, burn: s.el === 'fire', slow: s.el === 'rock', leech: s.el === 'dark' ? s : null });
        } else if ((cls === 'ranged' || cls === 'mage') && bd < rng) {
          s.cd = 1; shoot(s, tgt, dmg, cls === 'mage');
        } else s.cd = 0.1;
      } else s.cd = 0.1;
    }
    // signature skill
    s.skillCd -= dt;
    if (s.skillCd <= 0 && (tgt || s.d.cls === 'healer')) { s.skillCd = s.sigCd; castSkill(s, tgt, clsMul); }
  }
}
function shoot(s, tgt, dmg, mage, opt = {}) {
  const a = Math.atan2(tgt.y - s.y, tgt.x - s.x);
  R.projs.push({ x: s.x, y: s.y - 6, vx: Math.cos(a) * 360, vy: Math.sin(a) * 360, dmg, life: 1.4, el: s.el, img: mage ? `proj_${s.el}` : s.d.element === 'light' ? 'proj_arrow' : `proj_${s.el}`, aoe: mage ? (s.st.aoe || 2.5) * 14 * (1 + (FX.sMage || 0)) : 0, pierce: opt.pierce || 0, hit: new Set(), src: s, ang: a, burn: s.el === 'fire', slow: s.el === 'rock', leech: s.el === 'dark' ? s : null });
}

function castSkill(s, tgt, clsMul) {
  const sk = s.d.skill, d = s.st.dmg * clsMul;
  if (sk.kind === 'mythic_signature') return castMythic(s, d);
  const nm = sk.name;
  if (nm.includes('Mending')) { for (const o of R.soldiers) if (o.down <= 0) o.hp = Math.min(o.max, o.hp + Math.max(6, s.st.heal) * 4); R.castle.hp = Math.min(R.castle.max, R.castle.hp + Math.max(6, s.st.heal) * 4); R.zones.push({ kind: 'ring', x: s.x, y: s.y, r: 70, t: 0, life: 0.5, vfx: `vfx_burst_ring_${s.el}` }); }
  else if (nm.includes('Cleave') && tgt) { R.zones.push({ kind: 'ring', x: s.x, y: s.y, r: 64, t: 0, life: 0.4, vfx: `vfx_burst_ring_${s.el}` }); for (const e of R.enemies) if (!e.dead && Math.hypot(e.x - s.x, e.y - s.y) < 64 + e.r) damageEnemy(e, d * 2.2, { kind: 'melee', el: s.el, from: s, kb: 90 }); }
  else if (nm.includes('Volley') && tgt) { const near = [...R.enemies].filter((e) => !e.dead && !e.shroud).sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y)).slice(0, 5); near.forEach((e) => shoot(s, e, d * 1.2, false, { pierce: 3 })); }
  else if (nm.includes('Arcane') || nm.includes('Burst')) { const c = densest(); if (c) { R.zones.push({ kind: 'ring', x: c.x, y: c.y, r: 62, t: 0, life: 0.45, vfx: `vfx_burst_ring_${s.el}` }); for (const e of R.enemies) if (!e.dead && Math.hypot(e.x - c.x, e.y - c.y) < 62) damageEnemy(e, d * 3, { kind: 'skill', el: s.el, from: c, kb: 70 }); R.shake = Math.max(R.shake, 3); } }
  else if (tgt) shoot(s, tgt, d * 1.5, false);
}
function densest() {
  let best = null, bn = 0;
  const live = R.enemies.filter((e) => !e.dead && !e.shroud);
  for (const e of live.slice(0, 60)) { let n = 0; for (const o of live) if (Math.hypot(o.x - e.x, o.y - e.y) < 60) n++; if (n > bn) { bn = n; best = e; } }
  return best;
}
// Mythical skills break the normal rules; each pairs with a dedicated VFX strip.
function castMythic(s, d) {
  const live = R.enemies.filter((e) => !e.dead && !e.shroud); if (!live.length && s.d.cls !== 'healer') return;
  const el = s.el, c = densest() || { x: 0, y: -100 };
  Au.stinger('burst'); R.shake = Math.max(R.shake, 5);
  if (el === 'light') for (let i = 0; i < 3 && live.length; i++) { const e = pick(live); R.zones.push({ kind: 'pillar', x: e.x, y: e.y, r: 46, t: 0, life: 4, vfx: 'vfx_mythic_judgment_pillar', tick: 0, d }); }
  else if (el === 'fire') for (let i = 0; i < 5; i++) { const e = live.length ? pick(live) : c; R.zones.push({ kind: 'meteor', x: e.x + rand(-20, 20), y: e.y + rand(-20, 20), r: 52, t: -i * 0.18, life: 1.1, vfx: 'vfx_mythic_meteor_rings', d: d * 4, done: false }); }
  else if (el === 'dark') R.zones.push({ kind: 'vortex', x: c.x, y: c.y, r: 86, t: 0, life: 4, vfx: 'vfx_mythic_eclipse_vortex', tick: 0, d });
  else if (el === 'tree') R.zones.push({ kind: 'root', x: c.x, y: c.y, r: 96, t: 0, life: 4, vfx: 'vfx_mythic_rootbind_zone', tick: 0, d });
  else R.zones.push({ kind: 'spike', x: c.x, y: c.y, r: 84, t: 0, life: 1.6, vfx: 'vfx_mythic_stone_spikes', d: d * 3, done: false });
  if (s.d.cls === 'healer') for (const o of R.soldiers) if (o.down <= 0) o.hp = Math.min(o.max, o.hp + o.max * 0.25);
}

function updateEnemies(dt) {
  const cr = castleR();
  for (const e of R.enemies) {
    if (e.dead) continue;
    e.flash = Math.max(0, e.flash - dt); e.boost = Math.max(0, e.boost - dt);
    e.blind = Math.max(0, e.blind - dt); e.root = Math.max(0, e.root - dt); e.stun = Math.max(0, e.stun - dt);
    if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slow = 1; }
    if (e.burn > 0) { e.burn -= dt; e.burning = true; damageEnemy(e, e.burnDps * dt, { kind: 'burn', el: 'fire' }); if (e.dead) continue; } else e.burning = false;
    e.kx *= Math.max(0, 1 - dt * 7); e.ky *= Math.max(0, 1 - dt * 7);
    const dc = Math.hypot(e.x, e.y);
    // map flags
    e.shroud = R.map.id === 'ashen_nave' && !e.boss && (dc > 250 || R.veils.some((v) => v !== e && Math.hypot(v.x - e.x, v.y - e.y) < 100));
    e.guard = R.map.id === 'iron_reliquary' && R.guards.some((v) => v !== e && Math.hypot(v.x - e.x, v.y - e.y) < 90);
    e.shielded = R.pillars.some((p) => !p.cracked && Math.hypot(p.x - e.x, p.y - e.y) < 70);
    uniqueTick(e, dt);
    if (e.boss) { bossTick(e, dt); continue; }
    if (e.stun > 0 || e.root > 0) { e.x += e.kx * dt; e.y += e.ky * dt; continue; }
    // blocked by a soldier? melee enemies swing at the nearest soldier in reach instead of the castle
    let victim = null;
    for (const s of R.soldiers) if (s.down <= 0 && Math.hypot(s.x - e.x, s.y - e.y) < e.r + 14) { victim = s; break; }
    const range = e.a.range ? e.a.range + cr : cr + e.r;
    let vx = 0, vy = 0;
    if (e.blind > 0) { const a = e.ph + R.t * 2; vx = Math.cos(a) * e.spd * 0.6; vy = Math.sin(a) * e.spd * 0.6; }
    else if (dc > range && !victim) {
      const ang = Math.atan2(-e.y, -e.x) + e.curve * clamp(dc / 340, 0, 1) * (Math.sin(e.ph + R.t * 0.7) > -0.9 ? 1 : 0.2);   // multi-angle flanking arcs
      const sp = e.spd * e.slow * (e.boost > 0 ? 1.7 : 1) * (R.map.id === 'sunken_ossuary' ? 1 : 1);
      vx = Math.cos(ang) * sp; vy = Math.sin(ang) * sp; e.face = vx >= 0 ? 1 : -1;
    }
    e.x += (vx + e.kx) * dt; e.y += (vy + e.ky) * dt;
    if (e.blind > 0) continue;
    e.atk -= dt;
    if (e.atk <= 0) {
      if (victim) { e.atk = 1; hurtSoldier(victim, e.dmg); }
      else if (dc <= range + 4) {
        e.atk = 1 + rand(0, 0.2);
        if (e.a.range) R.eProjs.push({ x: e.x, y: e.y, a: Math.atan2(-e.y, -e.x), dmg: e.dmg, life: 2 });
        else hurtCastle(e.dmg, e);
      }
    }
  }
  // separation so hordes do not stack into one pixel
  const L = R.enemies;
  for (let i = 0; i < L.length; i += 1) { const a = L[i]; for (let j = i + 1; j < Math.min(L.length, i + 14); j++) { const b = L[j], dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy, m = a.r + b.r - 4; if (d2 < m * m && d2 > 0.01) { const d = Math.sqrt(d2), p = (m - d) * 0.25; if (!a.boss) { a.x -= (dx / d) * p; a.y -= (dy / d) * p; } if (!b.boss) { b.x += (dx / d) * p; b.y += (dy / d) * p; } } } }
  for (const c of R.corpses) { c.t -= dt; if (c.t <= 0) { const e = c.e; e.dead = false; e.revived = true; e.hp = e.max * 0.4; e.flash = 0.2; R.enemies.push(e); spark(e.x, e.y, 'dark', 4); c.done = true; } }
  R.corpses = R.corpses.filter((c) => !c.done);
}
function uniqueTick(e, dt) {
  if (!e.id.endsWith('_unique')) return;
  e.tmp -= dt;
  const id = R.map.id;
  if (id === 'bell_belfry' && e.tmp <= 0) { e.tmp = 4; R.zones.push({ kind: 'ring', x: e.x, y: e.y, r: 70, t: 0, life: 0.4, vfx: 'vfx_burst_ring_light' }); for (const o of R.enemies) if (Math.hypot(o.x - e.x, o.y - e.y) < 100) o.boost = 1.5; }
  if (id === 'sunken_ossuary' && e.tmp <= 0) { e.tmp = 5; if (Math.hypot(R.circle.x - e.x, R.circle.y - e.y) < 170) R.circle.slowT = 1.4; R.zones.push({ kind: 'ring', x: e.x, y: e.y, r: 70, t: 0, life: 0.4, vfx: 'vfx_burst_ring_tree' }); }
}
function hurtCastle(d, e) {
  const dm = d * (1 - Math.min(0.6, FX.armor || 0));
  R.castle.hp -= dm; R.castle.flash = 0.12; R.shake = Math.max(R.shake, 1.2);
  if (e?.id === 'gilded_throne_vault_unique') { const take = Math.min(S.gold, 4); if (take > 0) { S.gold -= take; e.stolen += take; addText(e.x, e.y - 20, '-' + take + 'g', '#ffcf40', 12); } }
  Au.thud(false);
}
function hurtSoldier(s, d) {
  s.hp -= d * (s.el === 'rock' ? 0.9 : 1); s.flash = 0.1;
  if (s.hp <= 0) { s.down = 12; addText(s.x, s.y - 18, 'DOWN', '#ff6a6a', 12); }
}
function bossTick(e, dt) {
  e.stun = Math.max(0, e.stun - dt);
  const dc = Math.hypot(e.x, e.y);
  e.face = e.x > 0 ? -1 : 1;
  if (e.state === 'walk') {
    if (dc > castleR() + 90) { const a = Math.atan2(-e.y, -e.x); e.x += Math.cos(a) * e.spd * e.slow * dt + e.kx * dt; e.y += Math.sin(a) * e.spd * e.slow * dt + e.ky * dt; }
    e.st -= dt;
    if (e.st <= 0 && e.stun <= 0) {
      let t = { x: 0, y: 0 }, bd = 1e9;
      for (const s of R.soldiers) if (s.down <= 0) { const d = Math.hypot(s.x - e.x, s.y - e.y); if (d < bd) { bd = d; t = { x: s.x, y: s.y }; } }
      if (bd > 260) t = { x: e.x * 0.25, y: e.y * 0.25 };
      e.tgt = t; e.state = 'windup'; e.st = 1.15;
    }
  } else if (e.state === 'windup') {
    e.st -= dt;
    if (e.st <= 0) {
      e.state = 'slam'; e.st = 0.45; R.shake = 12; Au.thud(true);
      const t = e.tgt, rad = 74;
      for (const s of R.soldiers) if (s.down <= 0 && Math.hypot(s.x - t.x, s.y - t.y) < rad) hurtSoldier(s, e.dmg * 2);
      if (Math.hypot(t.x, t.y) < castleR() + rad * 0.6) hurtCastle(e.dmg * 1.8, null);
      for (let i = 0; i < 3; i++) { const m = mkEnemy('swarmer', t.x + rand(-30, 30), t.y + rand(-30, 30)); m.revived = true; }
      spark(t.x, t.y, 'rock', 12);
    }
  } else { e.st -= dt; if (e.st <= 0) { e.state = 'walk'; e.st = rand(3.2, 4.4); } }
}

function updateCircle(dt) {
  const c = R.circle;
  c.r = 58 * (1 + (FX.cR || 0));
  let sp = 320 * (1 + (FX.cDrag || 0));
  if (R.map.id === 'sunken_ossuary' && !onIsland(c)) sp *= 0.38;        // shallow water drags the attack circle
  c.slowT = Math.max(0, c.slowT - dt); if (c.slowT > 0) sp *= 0.5;
  const dx = R.ptr.x - c.x, dy = R.ptr.y - c.y, l = Math.hypot(dx, dy);
  if (l > 0.5) { const m = Math.min(l, sp * dt); c.x += (dx / l) * m; c.y += (dy / l) * m; }
  c.cd -= dt;
  if (c.cd > 0) return;
  c.cd = 0.7 * (1 - Math.min(0.5, FX.cCd || 0)); c.f++;
  const dmg = 16 * (1 + (FX.cDmg || 0)) * (1 + 0.2 * (R.stage - 1)), crit = 0.08 + (FX.cCrit || 0), ex = 0.06 + (FX.cExec || 0), pierce = 0.35 + (FX.cPierce || 0);
  let hits = 0;
  for (const e of R.enemies) {
    if (e.dead) continue;
    const d = Math.hypot(e.x - c.x, e.y - c.y);
    if (d < c.r + e.r) {
      hits++;
      if (!e.boss && e.hp / e.max < ex) { damageEnemy(e, e.hp + 1, { kind: 'circle', crit: true, el: 'light', from: c }); continue; }
      const isCrit = Math.random() < crit;
      damageEnemy(e, dmg * (isCrit ? 2.2 : 1), { kind: 'circle', crit: isCrit, el: 'light', from: c, kb: 45, slow: Math.random() < (FX.cStatus || 0) + 0.03 });
    } else if (d < c.r * 1.35 + e.r) damageEnemy(e, dmg * pierce, { kind: 'circle', el: 'light', from: c, kb: 20 });
  }
  for (const p of R.pillars) if (!p.cracked && Math.hypot(p.x - c.x, p.y - c.y) < c.r + 20) { p.hp -= dmg * 1.1; if (p.hp <= 0) { p.cracked = true; spark(p.x, p.y, 'rock', 12); R.shake = 6; Au.thud(true); } }
  if (circleBurstUnlocked() && hits) R.cb2 = Math.min(1, R.cb2 + 0.003 * hits);
}
const onIsland = (c) => Math.hypot(c.x, c.y) < castleR() + 50 || R.islands.some((i) => Math.hypot(i.x - c.x, i.y - c.y) < i.r);

function updateTower(dt) {
  R.boltT = (R.boltT ?? 0) - dt;
  if (R.boltT <= 0) {
    let t = null, bd = 330;
    for (const e of R.enemies) if (!e.dead && !e.shroud) { const d = Math.hypot(e.x, e.y); if (d < bd) { bd = d; t = e; } }
    if (t) { R.boltT = 1.5 / (1 + (FX.boltRate || 0)); const a = Math.atan2(t.y, t.x); R.projs.push({ x: 0, y: -castleInfo().fh * cam.cas * 0.35, vx: Math.cos(a) * 420, vy: Math.sin(a) * 420, dmg: 14 * (1 + (FX.bolt || 0)) * (1 + 0.15 * (R.stage - 1)), life: 1.2, el: 'light', img: 'proj_bolt', aoe: 0, pierce: 0, hit: new Set(), ang: a, tower: true }); }
    else R.boltT = 0.2;
  }
  R.tbFull = R.tb >= 1;
  R.cbFull = R.cb2 >= 1;
  if (towerBurstUnlocked() && R.tbFull && R.phase === 'fight') {
    const rad = 210, near = R.enemies.filter((e) => !e.dead && Math.hypot(e.x, e.y) < rad);
    if (near.length >= 5) {
      R.tb = 0; R.tbFlash = 0.35; Au.stinger('burst'); Au.thud(true); R.shake = 10;
      R.zones.push({ kind: 'burst', x: 0, y: 0, r: rad, t: 0, life: 0.7, vfx: 'vfx_burst_ring_light' });
      for (const e of near) damageEnemy(e, 70 * (1 + (FX.tbPot || 0)) * (1 + 0.2 * (R.stage - 1)), { kind: 'burst', el: 'light', from: { x: 0, y: 0 }, kb: 200 });
    }
  }
}

function updateProjs(dt) {
  for (const p of R.projs) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
    if (p.life <= 0) { p.dead = true; continue; }
    for (const e of R.enemies) {
      if (e.dead || p.hit.has(e) || e.shroud && !p.tower) continue;
      if (Math.hypot(e.x - p.x, e.y - p.y) < e.r + 6) {
        p.hit.add(e);
        if (p.aoe) { R.zones.push({ kind: 'ring', x: p.x, y: p.y, r: p.aoe, t: 0, life: 0.3, vfx: `vfx_burst_ring_${p.el}` }); for (const o of R.enemies) if (!o.dead && Math.hypot(o.x - p.x, o.y - p.y) < p.aoe + o.r) damageEnemy(o, p.dmg, { kind: 'ranged', el: p.el, from: p, burn: p.burn, slow: p.slow }); }
        else damageEnemy(e, p.dmg, { kind: p.tower ? 'tower' : 'ranged', el: p.el, from: p, kb: 35, burn: p.burn, slow: p.slow, leech: p.leech });
        if (p.pierce > 0) p.pierce--; else { p.dead = true; break; }
      }
    }
  }
  R.projs = R.projs.filter((p) => !p.dead);
  for (const p of R.eProjs) {
    p.x += Math.cos(p.a) * 150 * dt; p.y += Math.sin(p.a) * 150 * dt; p.life -= dt;
    if (Math.hypot(p.x, p.y) < castleR() * 0.9) { hurtCastle(p.dmg, null); p.life = 0; }
    else for (const s of R.soldiers) if (s.down <= 0 && Math.hypot(s.x - p.x, s.y - p.y) < 12) { hurtSoldier(s, p.dmg); p.life = 0; break; }
  }
  R.eProjs = R.eProjs.filter((p) => p.life > 0);
}

function updateZones(dt) {
  for (const z of R.zones) {
    z.t += dt;
    const live = () => R.enemies.filter((e) => !e.dead && Math.hypot(e.x - z.x, e.y - z.y) < z.r + e.r);
    if (z.kind === 'pillar') { z.tick -= dt; if (z.tick <= 0) { z.tick = 0.3; for (const e of live()) { e.blind = 1.2; damageEnemy(e, z.d * 0.35, { kind: 'skill', el: 'light' }); } } }
    else if (z.kind === 'vortex') { for (const e of live()) { const a = Math.atan2(z.y - e.y, z.x - e.x); e.x += Math.cos(a) * 90 * dt; e.y += Math.sin(a) * 90 * dt; } z.tick -= dt; if (z.tick <= 0) { z.tick = 0.4; for (const e of live()) damageEnemy(e, z.d * 0.7, { kind: 'skill', el: 'dark' }); } }
    else if (z.kind === 'root') { for (const e of live()) e.root = 0.4; z.tick -= dt; if (z.tick <= 0) { z.tick = 0.5; for (const e of live()) damageEnemy(e, z.d * 0.5, { kind: 'skill', el: 'tree' }); } }
    else if (z.kind === 'meteor' && !z.done && z.t >= z.life) { z.done = true; R.shake = Math.max(R.shake, 4); for (const e of live()) damageEnemy(e, z.d, { kind: 'skill', el: 'fire', from: z, kb: 80, burn: true }); }
    else if (z.kind === 'spike' && !z.done && z.t >= 0.4) { z.done = true; for (const e of live()) { damageEnemy(e, z.d, { kind: 'skill', el: 'rock', from: z }); e.stun = 1.5; } }
  }
  R.zones = R.zones.filter((z) => z.t < z.life + (z.kind === 'meteor' ? 0.5 : 0));
}

function updatePicks(dt) {
  const cr = castleR();
  for (const p of R.picks) {
    p.t += dt;
    if (p.t < 0.45) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; p.vx *= 1 - dt * 3; }
    else { const l = Math.hypot(p.x, p.y) || 1, sp = 120 + (p.t - 0.45) * 520; p.x -= (p.x / l) * sp * dt; p.y -= (p.y / l) * sp * dt; }   // magnetise to the Citadel
    if (Math.hypot(p.x, p.y) < Math.min(36, cr * 0.5)) collect(p);
  }
  R.picks = R.picks.filter((p) => !p.got);
}
function collect(p) {
  p.got = true;
  if (p.type === 'coin' || p.type === 'bag') { const v = Math.max(1, Math.round(p.val)); S.gold += v; R.gold += v; R.coinChain = Math.min(10, R.coinChain + 1); R.coinT = 0.9; Au.coin(R.coinChain); }
  else if (p.type === 'heart') R.castle.hp = Math.min(R.castle.max, R.castle.hp + R.castle.max * 0.06);
  else if (p.type === 'core') { S.cores++; addText(0, -70, '+Mythic Core', '#ff9ad0', 13); Au.stinger('drop'); }
  else if (p.type === 'sigil') {
    const { def, level } = p.val, first = def.rarity === 'mythical' && !S.hasMythic;
    addSoldier(def.id, level); R.drops++;
    addText(0, -80, `${def.name} Lv${level}`, '#ffd24a', 13); Au.stinger('drop');
    R.cb?.drop(def, level, first);
  }
  save();
}

function updateFx(dt) {
  for (const t of R.texts) { t.t += dt; t.x += t.vx * dt; }
  R.texts = R.texts.filter((t) => t.t < 0.85);
  for (const p of R.parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 120 * dt; }
  R.parts = R.parts.filter((p) => p.t < p.life);
  if (R.parts.length > 400) R.parts.splice(0, R.parts.length - 400);
}

// ---------- rendering ----------
const flickers = (t, i) => Math.floor(t * 8 + i * 3) % 5;
export function render(ctx) {
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#090608'; ctx.fillRect(0, 0, cam.W, cam.H);
  if (!R) return;
  const sh = R.shake, ox = sh ? rand(-sh, sh) : 0, oy = sh ? rand(-sh, sh) : 0;
  ctx.save(); ctx.translate(Math.round(ox), Math.round(oy));
  buildFloor(R.map); ctx.drawImage(floorCv, 0, 0);
  drawScene(ctx, R.t, true);
  ctx.restore();
}
export function renderHub(ctx, t, selSlot) {
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#090608'; ctx.fillRect(0, 0, cam.W, cam.H);
  buildFloor(D.maps[S.selMap]); ctx.drawImage(floorCv, 0, 0);
  const sold = S.slots.map((uid, i) => (uid ? { u: S.roster.find((u) => u.uid === uid), slot: i } : null)).filter((s) => s && s.u);
  const c = castleInfo(); shadow(ctx, sx(0), sy(c.fh * cam.cas * 0.5 - 6), c.fw * cam.k * 0.5);
  draw(ctx, c.id, Math.floor(t * 2), sx(0), sy(0), cam.k);
  for (const s of sold) {
    const p = padWorld(s.slot), d = D.sold.get(s.u.id), bob = Math.sin(t * 2.2 + s.slot) * 1.5;
    shadow(ctx, sx(p.x), sy(p.y) + 10 * ks(1), 8 * ks(1));
    draw(ctx, d.file.split('/').pop().replace('.png', ''), Math.floor(t * 2 + s.slot), sx(p.x), sy(p.y) + bob, ks(1), { ay: 0.75 });
  }
  if (selSlot != null) { const p = padWorld(selSlot); ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 2; ctx.strokeRect(Math.round(sx(p.x) - 14), Math.round(sy(p.y) - 20), 28, 34); }
  halos(ctx, t);
}
export function padScreen(i) { const p = padWorld(i); return { x: sx(p.x), y: sy(p.y) }; }

function torchSpots() { const c = castleInfo(), w = c.fw * cam.cas, h = c.fh * cam.cas; return [[-0.62 * w, 0.3 * h], [0.62 * w, 0.3 * h], [-0.52 * w, -0.3 * h], [0.52 * w, -0.3 * h]]; }
function halos(ctx, t) {
  const spots = torchSpots();
  spots.forEach(([x, y], i) => draw(ctx, 'prop_torch', flickers(t, i), sx(x), sy(y), ks(1), { ay: 0.9 }));
  ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.65;
  spots.forEach(([x, y], i) => drawFit(ctx, 'vfx_torch_halo', flickers(t, i + 2), x, y - 10, 105 * (1 + (FX.auraR || 0)) * (0.96 + 0.06 * Math.sin(t * 9 + i))));
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

function drawScene(ctx, t, combat) {
  const c = castleInfo(), K = ks(1);
  // map decor: pillars, ash, bell tell
  for (const p of R.pillars) { draw(ctx, p.cracked ? 'prop_rubble' : 'prop_pillar', 0, sx(p.x), sy(p.y), K * 2, { ay: 0.8, alpha: p.cracked ? 0.8 : 1 }); if (!p.cracked && p.hp < p.max) { ctx.fillStyle = '#090608'; ctx.fillRect(sx(p.x) - 14, sy(p.y) + 8, 28, 4); ctx.fillStyle = '#d98c3a'; ctx.fillRect(sx(p.x) - 13, sy(p.y) + 9, 26 * (p.hp / p.max), 2); } }
  // corpses (Chapel Crypt)
  for (const k of R.corpses) { draw(ctx, k.e.id + '_flash', 0, sx(k.e.x), sy(k.e.y) + 4, K, { alpha: 0.35 + 0.25 * Math.sin(t * 12) }); }
  shadow(ctx, sx(0), sy(c.fh * cam.cas * 0.5 - 6), c.fw * cam.k * 0.5);
  const cf = R.castle.flash > 0;
  draw(ctx, c.id, Math.floor(t * 2), sx(0), sy(0), cam.k);
  if (cf) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.35; draw(ctx, c.id, Math.floor(t * 2), sx(0), sy(0), cam.k); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
  for (const z of R.zones) if (['pillar', 'vortex', 'root', 'spike', 'meteor', 'entrance', 'ring', 'burst'].includes(z.kind)) {
    const pr = clamp(z.t / z.life, 0, 1), p = spr(z.vfx); if (!p || z.t < 0) continue;
    ctx.globalAlpha = z.kind === 'ring' || z.kind === 'burst' ? 1 - pr * 0.4 : 0.9;
    if (z.kind === 'ring' || z.kind === 'burst' || z.kind === 'entrance') ctx.globalCompositeOperation = 'lighter';
    drawFit(ctx, z.vfx, Math.min(p.n - 1, Math.floor(pr * p.n)), z.x, z.y, z.r * 2);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  // boss telegraph
  for (const e of R.enemies) if (e.boss && e.state === 'windup') { const pr = 1 - e.st / 1.15, p = spr('vfx_boss_telegraph'); drawFit(ctx, 'vfx_boss_telegraph', Math.min((p?.n || 1) - 1, Math.floor(pr * (p?.n || 1))), e.tgt.x, e.tgt.y, 148, { alpha: 0.9 }); }
  // y-sorted units
  const items = [];
  for (const s of R.soldiers) if (s.down <= 0) items.push({ y: s.y, s });
  for (const e of R.enemies) items.push({ y: e.y, e });
  items.sort((a, b) => a.y - b.y);
  for (const it of items) it.s ? drawSoldier(ctx, it.s, t, K) : drawEnemy(ctx, it.e, t, K);
  for (const s of R.soldiers) if (s.down > 0) draw(ctx, 'prop_tombstone', 0, sx(s.x), sy(s.y), K, { alpha: 0.7 });
  for (const p of R.eProjs) draw(ctx, 'proj_dark', 0, sx(p.x), sy(p.y), K);
  for (const p of R.projs) { const sp = spr(p.img); if (!sp) continue; ctx.save(); ctx.translate(Math.round(sx(p.x)), Math.round(sy(p.y))); ctx.rotate(p.ang || 0); draw(ctx, p.img, 0, 0, 0, K); ctx.restore(); }
  for (const p of R.picks) {
    const id = { coin: 'pickup_coin', bag: 'pickup_gold_bag', heart: 'pickup_heart', sigil: 'pickup_soldier_sigil', core: 'pickup_mythic_core' }[p.type];
    shadow(ctx, sx(p.x), sy(p.y) + 6, 5); draw(ctx, id, Math.floor(R.t * 8 + p.ph), sx(p.x), sy(p.y) - Math.abs(Math.sin(p.t * 6)) * 2, K);
  }
  for (const p of R.parts) {
    if (p.kind === 'spark') draw(ctx, 'vfx_hit_spark', (p.t / p.life) * 4, sx(p.x), sy(p.y), K * 1.0 | 0 || 1);
    else if (p.kind === 'crit') draw(ctx, 'vfx_crit_slash', (p.t / p.life) * 4, sx(p.x), sy(p.y), K);
    else draw(ctx, `vfx_ember_${p.el === 'light' ? 'light' : p.el}`, (p.t / p.life) * 4, sx(p.x), sy(p.y), K, { alpha: 1 - p.t / p.life });
  }
  // attack circle (+ charge arcs only once the matching Burst node is unlocked)
  const cc = R.circle;
  drawFit(ctx, 'vfx_attack_circle', cc.f, cc.x, cc.y, cc.r * 2.1, { alpha: 0.95 });
  if (circleBurstUnlocked()) { const p = spr('vfx_charge_arc_burst_circle'); if (p) { const full = R.cb2 >= 1, f = R.cbFlash > 0 ? p.n - 1 : Math.min(p.n - 2, Math.floor(R.cb2 * (p.n - 1))); drawFit(ctx, 'vfx_charge_arc_burst_circle', f, cc.x, cc.y, cc.r * 2.9, { alpha: full ? 0.6 + 0.4 * Math.sin(t * 10) : 0.9 }); } }
  if (towerBurstUnlocked()) { const p = spr('vfx_charge_arc_burst_tower'); if (p) { const f = R.tbFlash > 0 ? p.n - 1 : Math.min(p.n - 2, Math.floor(R.tb * (p.n - 1))); drawFit(ctx, 'vfx_charge_arc_burst_tower', f, 0, 0, 250, { alpha: 0.9 }); } }
  halos(ctx, t);
  // ash drift (Ashen Nave)
  for (const a of R.ash) draw(ctx, 'prop_ash_cloud', 0, sx(a.x), sy(a.y), K * a.s, { alpha: 0.18 });
  if (R.map.id === 'bell_belfry' && R.bellWarn) draw(ctx, 'prop_bell', 0, sx(0), sy(-castleInfo().fh * cam.cas * 0.62), K * 2, { alpha: 0.6 + 0.4 * Math.sin(t * 30) });
  ctx.textAlign = 'center'; ctx.lineJoin = 'round';
  for (const x of R.texts) {
    const a = 1 - x.t / 0.85; ctx.globalAlpha = a; ctx.font = `bold ${Math.round(x.size)}px ui-monospace, Menlo, Consolas, monospace`;
    ctx.lineWidth = 3; ctx.strokeStyle = '#090608'; ctx.strokeText(x.txt, sx(x.x), sy(x.y) - x.t * 28); ctx.fillStyle = x.col; ctx.fillText(x.txt, sx(x.x), sy(x.y) - x.t * 28);
  }
  ctx.globalAlpha = 1;
}
function drawSoldier(ctx, s, t, K) {
  const id = s.d.file.split('/').pop().replace('.png', ''), x = sx(s.x), y = sy(s.y);
  shadow(ctx, x, y + 9 * K, 8 * K);
  draw(ctx, id, Math.floor(t * 3 + s.ph), x, y, K, { ay: 0.75, flip: s.face < 0 });
  if (s.flash > 0) { ctx.globalCompositeOperation = 'lighter'; draw(ctx, id, Math.floor(t * 3 + s.ph), x, y, K, { ay: 0.75, flip: s.face < 0, alpha: 0.5 }); ctx.globalCompositeOperation = 'source-over'; }
  if (s.hp < s.max) { ctx.fillStyle = '#090608'; ctx.fillRect(x - 10, y - 16 * K * 0.8 - 4, 20, 4); ctx.fillStyle = '#6fe070'; ctx.fillRect(x - 9, y - 16 * K * 0.8 - 3, 18 * (s.hp / s.max), 2); }
}
function drawEnemy(ctx, e, t, K) {
  const x = sx(e.x), y = sy(e.y), boss = e.boss, sc = boss ? K : K;
  const frame = boss ? ({ walk: Math.floor(t * 2) % 2, windup: 2, slam: 3 }[e.state] ?? 0) : Math.floor(t * 5 + e.ph);
  shadow(ctx, x, y + (boss ? 26 : 8) * sc, (boss ? 26 : 8) * sc);
  const alpha = e.shroud ? 0.22 : e.blind > 0 ? 0.7 : 1;
  const opt = { ay: boss ? 0.8 : 0.75, flip: e.face < 0, alpha };
  if (e.flash > 0) draw(ctx, e.id + '_flash', frame, x, y, sc, opt);
  else draw(ctx, e.id, frame, x, y, sc, opt);
  if (e.stun > 0 || e.root > 0) { ctx.fillStyle = '#6fe070'; ctx.fillRect(x - 5, y + 10 * sc, 10, 2); }
  if (e.boss || (e.hp < e.max && e.kind !== 'swarmer')) { const w = boss ? 56 : 18; ctx.fillStyle = '#090608'; ctx.fillRect(x - w / 2 - 1, y - (boss ? 58 : 18) * 0.9, w + 2, 4); ctx.fillStyle = boss ? '#ff4a4a' : '#d9503a'; ctx.fillRect(x - w / 2, y - (boss ? 58 : 18) * 0.9 + 1, w * clamp(e.hp / e.max, 0, 1), 2); }
}
