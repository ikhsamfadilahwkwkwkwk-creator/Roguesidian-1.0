// Central asset loader. Every referenced id is resolved here so a missing file degrades to "not drawn" instead of throwing.
export const A = { manifest: null, byId: new Map(), img: new Map(), missing: [], data: {}, track: {} };
const SKIP_GROUPS = new Set(['weapons']); // weapon icons are not used by this build
const DATA = ['soldiers', 'maps', 'skill_trees', 'loading_tips', 'unit_inspect_card', 'gameplay_hooks'];

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' -> ' + r.status);
  return r.json();
}

export async function loadAll(onProgress = () => {}) {
  A.manifest = await getJSON('assets/manifest.json');
  const ds = await Promise.all(DATA.map((n) => getJSON(`data/${n}.json`)));
  DATA.forEach((n, i) => (A.data[n] = ds[i]));
  const list = A.manifest.assets.filter((a) => !SKIP_GROUPS.has(a.group));
  let done = 0;
  await Promise.all(list.map((a) => new Promise((res) => {
    A.byId.set(a.id, a);
    const im = new Image();
    const fin = () => { onProgress(++done / list.length); res(); };
    im.onload = () => { A.img.set(a.id, im); fin(); };
    im.onerror = () => { A.missing.push(a.file_1x); fin(); };
    im.src = 'assets/' + a.file_1x;
  })));
  analyzeTracks();
  if (A.missing.length) console.warn('Missing assets:', A.missing);
}

// Skill-tree track tiles: detect which sides (N=1,E=2,S=4,W=8) are open so we never hard-code tile semantics.
function analyzeTracks() {
  for (const [id, a] of A.byId) {
    const m = id.match(/^track_(.+)_(on|off)$/);
    const im = A.img.get(id);
    if (!m || !im) continue;
    const W = a.frame_size.w, H = a.frame_size.h;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0);
    const px = (i, j) => x.getImageData(i, j, 1, 1).data[3] > 0;
    const mask = ((px(W / 2, 0) || px(W / 2 - 1, 0)) ? 1 : 0) | ((px(W - 1, H / 2) || px(W - 1, H / 2 - 1)) ? 2 : 0)
      | ((px(W / 2, H - 1) || px(W / 2 - 1, H - 1)) ? 4 : 0) | ((px(0, H / 2) || px(0, H / 2 - 1)) ? 8 : 0);
    (A.track[mask] ||= {})[m[2]] = id;
  }
}

export function spr(id) {
  const a = A.byId.get(id), im = A.img.get(id);
  if (!a || !im) return null;
  return { im, fw: a.frame_size.w, fh: a.frame_size.h, n: a.frames || 1, a };
}

// Draw frame `f` of strip `id` with integer scale `s` (nearest-neighbour). (x,y) is the anchor point.
export function draw(ctx, id, f, x, y, s, o = {}) {
  const p = spr(id);
  if (!p) return;
  const fr = ((Math.floor(f) % p.n) + p.n) % p.n;
  const w = p.fw * s, hh = p.fh * s;
  const dx = Math.round(x - w * (o.ax ?? 0.5)), dy = Math.round(y - hh * (o.ay ?? 0.5));
  if (o.alpha != null) ctx.globalAlpha = o.alpha;
  if (o.flip) {
    ctx.save(); ctx.translate(dx + w, dy); ctx.scale(-1, 1);
    ctx.drawImage(p.im, fr * p.fw, 0, p.fw, p.fh, 0, 0, w, hh);
    ctx.restore();
  } else ctx.drawImage(p.im, fr * p.fw, 0, p.fw, p.fh, dx, dy, w, hh);
  if (o.alpha != null) ctx.globalAlpha = 1;
}

export function url(id) { const a = A.byId.get(id); return a ? 'assets/' + a.file_1x : ''; }
