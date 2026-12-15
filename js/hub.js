// Hub screens: roster/inspect/filters, salvage (favorite lock + shard preview), skill trees, shop, mythic upgrades.
import { A } from './assets.js';
import { S, D, FX, unitStats, unitOf, isDeployed, nodeAvailable, buyNode, salvageValue, levelUpCost, shopUnlocked, save, rollDrop, addSoldier, computeFx } from './state.js';
import { h, ELEMENTS, CLASSES, RARITIES, RAR_COLOR, EL_COLOR, cap, fmt, clamp } from './util.js';
import { icon, sprId, openScreen, closeScreen, toast } from './ui.js';
import * as Au from './audio.js';

let onChange = () => {};
export const setOnChange = (f) => (onChange = f);
const rIdx = (u) => RARITIES.indexOf(D.sold.get(u.id).rarity);
const cardEl = (u, o = {}) => {
  const d = D.sold.get(u.id);
  return h('div', { class: 'card' + (o.sel ? ' sel' : '') + (o.dim ? ' dim' : ''), onclick: o.onclick },
    icon(sprId(d), 2), h('i', { class: 'frame', style: `background-image:url(assets/ui/ui_rarity_frame_${d.rarity}.png)` }),
    u.fav ? h('span', { class: 'tag' }, '★') : isDeployed(u.uid) ? h('span', { class: 'tag', style: 'color:#6fe070' }, '▲') : null, h('span', { class: 'lv' }, 'L' + u.level));
};

// ---------- inspect card (built strictly from data/unit_inspect_card.json) ----------
function getField(u, d, st, f) {
  if (f === 'cls') return cap(d.cls); if (f === 'rarity') return cap(d.rarity); if (f === 'element') return cap(d.element); if (f === 'level') return u.level + (u.star ? ` ★${u.star}` : '');
  const m = { 'stats.hp': st.hp, 'stats.dmg': st.dmg, 'stats.heal': st.heal, 'stats.attack_speed': st.spd, 'stats.range': st.range };
  if (f in m) return m[f];
  if (f === 'skill.name') return d.skill.name; if (f === 'skill.desc') return d.skill.desc + (d.passive && d.skill.kind !== 'passive' ? ' | ' + d.passive : '');
  return '';
}
function inspectCard(u, cmp) {
  const d = D.sold.get(u.id), st = unitStats(u), cs = cmp && cmp.uid !== u.uid ? unitStats(cmp) : null;
  const cmpKey = { 'stats.hp': 'hp', 'stats.dmg': 'dmg', 'stats.heal': 'heal', 'stats.attack_speed': 'spd', 'stats.range': 'range' };
  return h('div', { class: 'insp' },
    h('div', { class: 'nm', style: `color:${RAR_COLOR[rIdx(u)]}` }, d.name), h('div', { style: 'display:flex;gap:6px;align-items:center' }, icon(sprId(d), 3), h('div', { style: 'color:#a99d86;font-weight:400' }, cs ? 'vs unit in selected slot' : 'Slot empty: no comparison')),
    D.card.rows.map((r) => {
      const v = getField(u, d, st, r.field), wrap = !!r.wrap, k = cmpKey[r.field];
      let delta = null;
      if (cs && k) { const dv = st[k] - cs[k]; if (Math.abs(dv) >= 0.05) delta = h('span', { class: dv > 0 ? 'up' : 'dn' }, ` ${dv > 0 ? '▲+' : '▼'}${fmt(dv)}`); }
      return h('div', { class: 'row' + (wrap ? ' wrap' : '') }, h('span', { class: 'k' }, r.icon ? icon(r.icon.replace('ui/', '').replace('.png', ''), 1) : null, r.label), h('span', { class: 'v' }, typeof v === 'number' ? fmt(v) : v, delta));
    }));
}

// ---------- filters ----------
function filterBar(F, rerender) {
  const t = (set, key, ico, label) => h('div', { class: 'chip' + (set.has(key) ? ' on' : '') + (label ? ' txt' : ''), onclick: () => { set.has(key) ? set.delete(key) : set.add(key); rerender(); } }, ico ? icon(ico, 2) : label);
  return h('div', { class: 'chips' }, ELEMENTS.map((e) => t(F.el, e, 'ui_emblem_' + e)), h('span', { style: 'width:6px' }), CLASSES.map((c) => t(F.cls, c, 'ui_class_' + c)));
}
const passes = (u, F) => { const d = D.sold.get(u.id); return (!F.el.size || F.el.has(d.element)) && (!F.cls.size || F.cls.has(d.cls)); };
const sorted = () => [...S.roster].sort((a, b) => rIdx(b) - rIdx(a) || b.level - a.level || a.uid - b.uid);

// ---------- roster / slots ----------
export function openRoster(selSlot = null) {
  const F = { el: new Set(), cls: new Set() }; let sel = null, slot = selSlot ?? Math.max(0, S.slots.indexOf(null));
  const draw = () => {
    const cmp = unitOf(S.slots[slot]);
    const slots = h('div', { class: 'slots' }, S.slots.map((uid, i) => { const u = unitOf(uid); return h('div', { class: 'slot' + (i === slot ? ' sel' : ''), onclick: () => { slot = i; sel = u?.uid ?? sel; draw(); } }, u ? icon(sprId(D.sold.get(u.id)), 2) : h('span', { style: 'color:#3a2c40' }, i + 1)); }));
    const grid = h('div', { class: 'grid' }, sorted().filter((u) => passes(u, F)).map((u) => cardEl(u, { sel: sel === u.uid, onclick: () => { sel = u.uid; draw(); } })));
    const su = unitOf(sel);
    const side = su ? h('div', {}, inspectCard(su, cmp), actions(su)) : h('div', { style: 'color:#a99d86;font-weight:400' }, 'Tap a soldier to inspect.');
    function actions(u) {
      const lc = levelUpCost(u), d = D.sold.get(u.id), can = u.level < 60 && S.gold >= lc.gold && S.shards[d.element] >= lc.shards;
      return h('div', { class: 'chips', style: 'margin-top:6px' },
        h('button', { class: 'btn', onclick: () => { S.slots.forEach((x, i) => x === u.uid && (S.slots[i] = null)); S.slots[slot] = u.uid; save(); Au.click(); onChange(); draw(); } }, `EQUIP→${slot + 1}`),
        isDeployed(u.uid) ? h('button', { class: 'btn', onclick: () => { S.slots = S.slots.map((x) => (x === u.uid ? null : x)); save(); onChange(); draw(); } }, 'UNEQUIP') : null,
        h('button', { class: 'btn', onclick: () => { u.fav = !u.fav; save(); draw(); } }, u.fav ? '★ LOCKED' : '☆ LOCK'),
        h('button', { class: 'btn', disabled: can ? null : 'disabled', onclick: () => { if (!can) return; S.gold -= lc.gold; S.shards[d.element] -= lc.shards; u.level++; save(); onChange(); draw(); } }, `LV+ ${lc.gold}g ${lc.shards}`, icon('ui_emblem_' + d.element, 1)));
    }
    openScreen('SOLDIERS', h('div', { class: 'cols' }, h('div', { style: 'display:flex;flex-direction:column;gap:6px;min-height:0' }, slots, filterBar(F, draw), h('div', { class: 'scroll', style: 'flex:1' }, grid)), h('div', { class: 'scroll inset', style: 'padding:2px' }, side)), () => onChange());
  };
  draw();
}

// ---------- salvage ----------
export function openSalvage() {
  const F = { el: new Set(), cls: new Set() }; const pick = new Set();
  const lockedOut = (u) => u.fav || isDeployed(u.uid);
  const draw = () => {
    const ret = {}; let n = 0;
    for (const uid of pick) { const u = unitOf(uid); if (!u) continue; const el = D.sold.get(u.id).element; ret[el] = (ret[el] || 0) + salvageValue(u); n++; }
    const grid = h('div', { class: 'grid' }, sorted().filter((u) => passes(u, F)).map((u) => cardEl(u, { sel: pick.has(u.uid), dim: lockedOut(u), onclick: () => { if (lockedOut(u)) return toast(u.fav ? 'Locked favorite — unlock it first' : 'Deployed soldier — unequip first'); pick.has(u.uid) ? pick.delete(u.uid) : pick.add(u.uid); draw(); } })));
    const preview = h('div', { class: 'chips' }, h('span', {}, `SELECTED ${n}  RETURN:`), ELEMENTS.filter((e) => ret[e]).map((e) => h('span', { class: 'stat' }, icon('ui_emblem_' + e, 1), '+' + ret[e])), n ? null : '—');
    const quick = h('button', { class: 'btn', onclick: () => { for (const u of S.roster) if (!lockedOut(u) && rIdx(u) <= 1) pick.add(u.uid); draw(); } }, 'PICK COMMON/UNCOMMON');
    const go = h('button', { class: 'btn', disabled: n ? null : 'disabled', onclick: () => { for (const uid of pick) { const u = unitOf(uid); if (!u || lockedOut(u)) continue; S.shards[D.sold.get(u.id).element] += salvageValue(u); S.roster = S.roster.filter((x) => x.uid !== uid); } pick.clear(); save(); onChange(); Au.stinger('drop'); draw(); } }, 'SALVAGE');
    openScreen('SALVAGE', [filterBar(F, draw), h('div', { class: 'scroll', style: 'flex:1' }, grid), h('div', { class: 'chips' }, preview, quick, go)], () => onChange());
  };
  draw();
}

// ---------- skill trees ----------
const CELL = 64;
export function openTree(which = 'tower') {
  let tab = which, selNode = null;
  const draw = () => {
    const tree = D.trees[tab], nodes = tree.nodes, xs = nodes.map((n) => n.grid.x), ys = nodes.map((n) => n.grid.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), maxY = Math.max(...ys), W = (maxX - minX + 1) * CELL, H = (maxY + 1) * CELL;
    const cx = (x) => (x - minX) * CELL, cy = (y) => (maxY - y) * CELL, byId = new Map(nodes.map((n) => [n.id, n]));
    // orthogonal track routing: horizontal along the parent's row, then vertical into the child
    const cells = new Map(), mark = (x, y, bit, on) => { const k = x + ',' + y, c = cells.get(k) || { m: 0, on: false }; c.m |= bit; c.on ||= on; cells.set(k, c); };
    for (const n of nodes) for (const rq of n.requires) {
      const p = byId.get(rq); if (!p) continue; const on = !!S.nodes[n.id];
      let x = p.grid.x, y = p.grid.y; const sx = Math.sign(n.grid.x - x);
      while (x !== n.grid.x) { mark(x, y, sx > 0 ? 2 : 8, on); x += sx; mark(x, y, sx > 0 ? 8 : 2, on); }
      const sy = Math.sign(n.grid.y - y);
      while (y !== n.grid.y) { mark(x, y, sy > 0 ? 1 : 4, on); y += sy; mark(x, y, sy > 0 ? 4 : 1, on); }
    }
    const cv = h('canvas', { width: W, height: H, style: `width:${W}px;height:${H}px` }), g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
    for (const [k, c] of cells) {
      const [x, y] = k.split(',').map(Number); let m = c.m; const T = A.track[m] || A.track[m & 5 ? (m & 10 ? 15 : 5) : 10] || A.track[10];
      const id = T && (T[c.on ? 'on' : 'off'] || T.off), im = id && A.img.get(id); if (im) g.drawImage(im, 0, 0, im.width, im.height, cx(x), cy(y), CELL, CELL);
    }
    const stage = h('div', { class: 'tree', style: `width:${W}px;height:${H}px` }, cv, nodes.map((n) => {
      const own = !!S.nodes[n.id], av = nodeAvailable(n), last = own && !nodes.some((o) => o.requires.includes(n.id));
      const st = last ? 'maxed' : own ? 'owned' : av ? 'available' : 'locked';
      return h('div', { class: 'node' + (selNode === n.id ? ' sel' : ''), style: `left:${cx(n.grid.x) + 8}px;top:${cy(n.grid.y) + 8}px;background-image:url(assets/ui/ui_node_frame_${st}.png);${own ? '' : av ? '' : 'filter:brightness(.6)'}`, onclick: () => { selNode = n.id; draw(); } },
        icon(n.icon, 2), own ? null : h('span', { class: 'cost', style: 'background-image:url(assets/ui/ui_cost_tag.png)' }, n.cost));
    }));
    const n = selNode && D.nodes.get(selNode);
    const info = h('div', { class: 'chips' }, n ? [h('span', {}, `${n.name}  [${n.branch}]`), S.nodes[n.id] ? h('span', { class: 'up' }, 'OWNED') : h('button', { class: 'btn', disabled: nodeAvailable(n) && S.gold >= n.cost ? null : 'disabled', onclick: () => { if (buyNode(n)) { Au.stinger('burst'); onChange(); draw(); } } }, `BUY ${n.cost}g`), nodeAvailable(n) || S.nodes[n.id] ? null : h('span', { style: 'color:#a99d86;font-weight:400' }, 'needs previous node'), effectHint(n)] : 'Tap a node.');
    const tabs = h('div', { class: 'tabs' }, Object.keys(D.trees).map((t) => h('div', { class: 'tab' + (t === tab ? ' on' : ''), onclick: () => { tab = t; selNode = null; draw(); } }, icon(`logo_${t}_24`, 1), cap(t))));
    const sc = h('div', { class: 'scroll', style: 'flex:1' }, stage);
    openScreen('SKILLS', [tabs, sc, info], () => onChange(), h('span', { class: 'stat' }, icon('ui_stat_gold', 1), S.gold));
    sc.scrollTop = H - sc.clientHeight; sc.scrollLeft = Math.max(0, cx(0) + CELL / 2 - sc.clientWidth / 2); // trees grow upward from the base
  };
  draw();
}
function effectHint(n) {
  if (n.id === 'tower_burst_tower_charge_1') return h('span', { style: 'color:#f2c14e' }, 'Unlocks Tower Burst');
  if (n.id === 'circle_burst_circle_radius_1') return h('span', { style: 'color:#f2c14e' }, 'Unlocks Circle Burst (tap)');
  if (n.id === 'money_stock_size_1') return h('span', { style: 'color:#f2c14e' }, 'Unlocks Shop');
  return null;
}

// ---------- shop ----------
const PRICE = [40, 110, 300, 800, 2400, 8000];
function refreshStock() {
  const n = 3 + Math.floor(FX.stock || 0);
  S.shop = Array.from({ length: n }, () => { const r = rollDrop(1 + Object.keys(S.nodes).length / 40, 1 + (FX.refR || 0)); return { id: r.def.id, level: r.level, sold: false }; });
  save();
}
export function openShop() {
  if (!S.shop || S.shop.length < 3 + Math.floor(FX.stock || 0)) refreshStock();
  const draw = () => openScreen('SHOP', [h('div', { class: 'chips' }, h('span', { class: 'stat' }, icon('ui_stat_gold', 1), S.gold), h('button', { class: 'btn', disabled: S.gold >= 30 ? null : 'disabled', onclick: () => { S.gold -= 30; refreshStock(); onChange(); draw(); } }, 'REFRESH 30g')),
    h('div', { class: 'grid', style: 'grid-template-columns:repeat(auto-fill,150px)' }, S.shop.map((it, i) => {
      const d = D.sold.get(it.id), price = Math.round(PRICE[RARITIES.indexOf(d.rarity)] * (1 + 0.1 * it.level));
      return h('div', { class: 'inset', style: 'padding:2px;display:flex;flex-direction:column;gap:3px;align-items:center' }, icon(sprId(d), 3), h('span', { style: `color:${RAR_COLOR[RARITIES.indexOf(d.rarity)]}` }, d.name), h('span', {}, `${cap(d.cls)} · ${cap(d.element)} · L${it.level}`),
        h('button', { class: 'btn', disabled: it.sold || S.gold < price ? 'disabled' : null, onclick: () => { S.gold -= price; it.sold = true; const first = d.rarity === 'mythical' && !S.hasMythic; addSoldier(d.id, it.level); save(); onChange(); if (first) toast('MYTHICAL SOLDIER! Mythic tab unlocked'); draw(); } }, it.sold ? 'SOLD' : `BUY ${price}g`));
    }))], () => onChange());
  draw();
}

// ---------- mythic upgrades (only reachable after the first Mythical soldier) ----------
export function openMythic() {
  const draw = () => {
    const list = S.roster.filter((u) => D.sold.get(u.id).rarity === 'mythical');
    openScreen('MYTHIC', [h('div', { class: 'banner' }, icon('ui_mythic_unlock_banner', 3), h('span', { class: 'stat' }, icon('pickup_mythic_core', 2), 'Mythic Cores: ' + S.cores)),
      h('div', { class: 'scroll', style: 'flex:1' }, list.map((u) => {
        const d = D.sold.get(u.id), cost = (u.star + 1) * 2, can = u.star < 5 && S.cores >= cost;
        return h('div', { class: 'row' }, h('span', { class: 'k' }, icon(sprId(d), 2), `${d.name} L${u.level} ★${u.star}  ${d.skill.name}`), h('button', { class: 'btn', disabled: can ? null : 'disabled', onclick: () => { S.cores -= cost; u.star++; save(); onChange(); draw(); } }, u.star >= 5 ? 'MAX' : `★+ ${cost}`));
      }))], () => onChange());
  };
  draw();
}
