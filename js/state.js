// Save data + data lookups. All localStorage access is guarded; a fresh/corrupt save must never throw.
import { A } from './assets.js';
import { ELEMENTS, RARITIES, clamp, gauss, pick, weighted } from './util.js';

const KEY = 'obsidian_citadel_save_v1';
export const D = { sold: new Map(), maps: [], trees: {}, nodes: new Map(), tips: [], card: null, hooks: null };
export const S = {};

export function initData() {
  D.sold = new Map(A.data.soldiers.map((s) => [s.id, s]));
  D.maps = A.data.maps;
  D.trees = A.data.skill_trees;
  D.nodes = new Map();
  for (const t of Object.values(D.trees)) for (const n of t.nodes) D.nodes.set(n.id, n);
  D.tips = A.data.loading_tips;
  D.card = A.data.unit_inspect_card;
  D.hooks = A.data.gameplay_hooks;
}

const fresh = () => ({
  v: 1, gold: 150, shards: { light: 0, fire: 0, dark: 0, tree: 0, rock: 0 }, cores: 0, hasMythic: false, mythicSeen: false,
  nodes: {}, roster: [], slots: Array(7).fill(null), best: {}, cleared: {}, selMap: 0, nextUid: 1, muted: false, started: false,
  shop: null, bestRun: 0,
});

export function load() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { d = null; }
  for (const k of Object.keys(S)) delete S[k];
  Object.assign(S, fresh(), d && typeof d === 'object' ? d : {});
  S.roster = (Array.isArray(S.roster) ? S.roster : []).filter((u) => u && D.sold.has(u.id));
  S.slots = Array.from({ length: 7 }, (_, i) => (S.roster.some((u) => u.uid === S.slots?.[i]) ? S.slots[i] : null));
  S.shards = { ...fresh().shards, ...(S.shards || {}) };
  S.nodes ||= {}; S.best ||= {}; S.cleared ||= {};
  S.selMap = clamp(S.selMap | 0, 0, D.maps.length - 1);
  if (!S.started) giveStarters();
  S.hasMythic = S.roster.some((u) => D.sold.get(u.id).rarity === 'mythical');
  save();
}

export function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* storage full/blocked: play on */ } }
export function resetAll() { try { localStorage.removeItem(KEY); } catch {} load(); }

function giveStarters() {
  S.started = true;
  for (const cls of ['melee', 'ranged', 'healer']) {
    const d = [...D.sold.values()].find((s) => s.rarity === 'common' && s.cls === cls);
    if (d) { const u = addSoldier(d.id, 1); const i = S.slots.indexOf(null); if (i >= 0) S.slots[i] = u.uid; }
  }
}

export function addSoldier(id, level) {
  const u = { uid: S.nextUid++, id, level: clamp(level | 0, 1, 60), fav: false, star: 0 };
  S.roster.push(u);
  if (D.sold.get(id).rarity === 'mythical') S.hasMythic = true;
  return u;
}
export const unitOf = (uid) => S.roster.find((u) => u.uid === uid) || null;
export const isDeployed = (uid) => S.slots.includes(uid);
export const deployedCount = () => S.slots.filter(Boolean).length;

export function unitStats(u) {
  const s = D.sold.get(u.id).stats;
  const k = (1 + 0.06 * (u.level - 1)) * (1 + 0.25 * (u.star || 0));
  return { hp: s.hp * k, dmg: s.dmg * k, heal: s.heal * k, spd: s.attack_speed, range: s.range, aoe: s.aoe_radius };
}

// ---- Skill tree ----
export const nodeOwned = (id) => !!S.nodes[id];
export const nodeAvailable = (n) => !S.nodes[n.id] && n.requires.every((r) => S.nodes[r]);
export function buyNode(n) {
  if (!nodeAvailable(n) || S.gold < n.cost) return false;
  S.gold -= n.cost; S.nodes[n.id] = 1; computeFx(); save(); return true;
}
export const towerNodesOwned = () => Object.keys(S.nodes).filter((k) => k.startsWith('tower_')).length;
export const towerBurstUnlocked = () => !!S.nodes.tower_burst_tower_charge_1;
export const circleBurstUnlocked = () => !!S.nodes.circle_burst_circle_radius_1;

const EFF = {
  tower_citadel_hp: ['hp', 0.12], tower_citadel_armor: ['armor', 0.03], tower_bolt_damage: ['bolt', 0.12], tower_parapet_aura: ['aura', 0.03],
  tower_repair_regen: ['regen', 1], tower_burst_tower_charge: ['tbCharge', 0.12], tower_burst_tower_potency: ['tbPot', 0.15],
  tower_bolt_rate: ['boltRate', 0.08], tower_gate_strength: ['gate', 60], tower_aura_radius: ['auraR', 0.06],
  circle_reticle_radius: ['cR', 0.05], circle_strike_damage: ['cDmg', 0.1], circle_cooldown: ['cCd', 0.04], circle_crit_threshold: ['cCrit', 0.02],
  circle_execute_threshold: ['cExec', 0.015], circle_status_proc: ['cStatus', 0.04], circle_burst_circle_radius: ['cbR', 0.08],
  circle_burst_circle_power: ['cbPow', 0.15], circle_drag_speed: ['cDrag', 0.06], circle_pierce: ['cPierce', 0.08],
  soldier_melee_scaling: ['sMelee', 0.04], soldier_ranged_scaling: ['sRanged', 0.04], soldier_healer_scaling: ['sHeal', 0.04],
  soldier_mage_aoe: ['sMage', 0.05], soldier_elemental_resonance: ['sRes', 0.1], soldier_attack_speed: ['sSpd', 0.03],
  soldier_drop_level_floor: ['dropLv', 0.6], soldier_mythic_core_chance: ['coreCh', 0.005], soldier_soldier_hp: ['sHp', 0.05],
  soldier_skill_cooldown: ['sCd', 0.03],
  money_coin_drop_rate: ['coinCh', 0.04], money_payout_multiplier: ['pay', 0.05], money_interest: ['interest', 0.01], money_bounty: ['bounty', 0.1],
  money_forge_unlock: ['forge', 0.06], money_tier_upgrade: ['forge', 0.06], money_affix_craft: ['forge', 0.06],
  money_sell_price: ['sell', 0.05], money_stock_size: ['stock', 1], money_refresh_rarity: ['refR', 0.1],
};
export const FX = {};
export function computeFx() {
  for (const k of Object.keys(FX)) delete FX[k];
  for (const id of Object.keys(S.nodes)) {
    const e = EFF[id.replace(/_\d+$/, '')];
    if (e) FX[e[0]] = (FX[e[0]] || 0) + e[1];
  }
  for (const [, [k]] of Object.entries(EFF)) FX[k] ||= 0;
}
export const shopUnlocked = () => !!S.nodes.money_stock_size_1;

// ---- Economy: rarity and level are rolled with independent RNG draws (data/gameplay_hooks.json) ----
const RAR_W = [62, 25, 9.5, 3, 0.45, 0.04];
export function rollRarity(boost = 1) {
  return weighted(RARITIES.map((r, i) => i), (i) => RAR_W[i] * (i >= 2 ? boost ** (i - 1) : 1));
}
export function accountPower() {
  return S.roster.reduce((a, u) => a + u.level * (RARITIES.indexOf(D.sold.get(u.id).rarity) + 1), 0);
}
export function rollLevel(stage) {
  const upg = Object.keys(S.nodes).filter((k) => k.startsWith('tower_')).length;
  const raw = 1 + 0.35 * (stage - 1) + 0.12 * upg + accountPower() / 1200 + gauss(0, 1.2) + (FX.dropLv || 0);
  return clamp(Math.round(raw), 1, 60);
}
export function rollSoldierDef(rarIdx) {
  const rar = RARITIES[rarIdx];
  const el = pick(ELEMENTS);
  const slot = 1 + Math.floor(Math.random() * 7);
  return D.sold.get(`sold_${rar}_${el}_${slot}`);
}
export function rollDrop(stage, boost = 1) {
  const def = rollSoldierDef(rollRarity(boost));      // draw #1: rarity
  return { def, level: rollLevel(stage) };           // draw #2: level (independent)
}
const SALV = [1, 2, 4, 8, 16, 40];
export function salvageValue(u) {
  const r = RARITIES.indexOf(D.sold.get(u.id).rarity);
  return Math.max(1, Math.floor(SALV[r] * (1 + 0.1 * (u.level - 1)) * (1 + (FX.sell || 0))));
}
export function levelUpCost(u) {
  const r = RARITIES.indexOf(D.sold.get(u.id).rarity);
  return { gold: Math.ceil(20 * u.level * (r + 1) * (1 - Math.min(0.5, FX.forge || 0))), shards: u.level + 1 };
}
