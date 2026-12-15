// DOM helpers shared by hub + fight overlays.
import { h } from './util.js';
import { A, url } from './assets.js';

export function icon(id, scale = 2, frame = 0) {
  const a = A.byId.get(id);
  if (!a) return h('span', { class: 'px', style: `width:${16 * scale}px;height:${16 * scale}px` });
  const { w, h: hh } = a.frame_size, n = a.frames || 1;
  return h('span', { class: 'px', style: `width:${w * scale}px;height:${hh * scale}px;background-image:url(${url(id)});background-size:${w * n * scale}px ${hh * scale}px;background-position:-${frame * w * scale}px 0` });
}
export const sprId = (def) => def.file.split('/').pop().replace('.png', '');
export function toast(msg, ms) {
  const t = h('div', { class: 'toast' }, msg);
  document.getElementById('toast').append(t);
  setTimeout(() => t.remove(), ms || 2600);
}
export function openScreen(title, body, onClose, right) {
  const root = document.getElementById('screen');
  root.replaceChildren(h('div', { class: 'win' },
    h('div', { class: 'header' }, h('span', {}, title), h('span', { style: 'display:flex;gap:6px;align-items:center' }, right || null, onClose === false ? null : h('button', { class: 'btn', onclick: () => closeScreen(onClose) }, 'X'))),
    h('div', { class: 'panel body' }, body)));
  root.classList.remove('hidden');
}
export function closeScreen(cb) { document.getElementById('screen').classList.add('hidden'); document.getElementById('screen').replaceChildren(); cb && cb(); }
export const setUnit = () => {
  const u = Math.max(1, Math.min(2, Math.floor(window.innerHeight / 300)));
  document.documentElement.style.setProperty('--u', String(u));
};
