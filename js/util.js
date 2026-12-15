// Small shared helpers (no DOM access at import time, so Node can import this file).
export const ELEMENTS = ['light', 'fire', 'dark', 'tree', 'rock'];
export const CLASSES = ['melee', 'ranged', 'healer', 'mage'];
export const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythical'];
export const RAR_COLOR = ['#b9b2a4', '#6fcf6a', '#5aa9ff', '#c07bff', '#ffc94a', '#ff6a8a'];
export const EL_COLOR = { light: '#f8e4a8', fire: '#ff8a3c', dark: '#b07cff', tree: '#6fe070', rock: '#b8b0a4' };

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randi = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const fmt = (n, d = 1) => (Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(d));

export function gauss(mu = 0, sd = 1) {
  let u = 0, v = 0;
  while (!u) u = Math.random();
  while (!v) v = Math.random();
  return mu + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function weighted(items, wf) {
  let total = 0;
  for (const i of items) total += wf(i);
  let r = Math.random() * total;
  for (const i of items) { r -= wf(i); if (r <= 0) return i; }
  return items[items.length - 1];
}

// DOM builder: h('div', {class:'x', onclick:fn}, child, 'text')
export function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const c of kids.flat(2)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
