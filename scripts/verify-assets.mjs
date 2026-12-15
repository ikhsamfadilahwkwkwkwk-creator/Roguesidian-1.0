// Fails if any asset id referenced from js/ or data/ is missing from assets/manifest.json or its PNG is absent.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
const m = JSON.parse(readFileSync('assets/manifest.json', 'utf8'));
const ids = new Set(m.assets.map((a) => a.id));
let bad = 0;
for (const a of m.assets) if (a.group !== 'weapons' && !existsSync('assets/' + a.file_1x)) { console.error('missing file', a.file_1x); bad++; }
const want = new Set();
for (const f of readdirSync('js')) {
  const src = readFileSync('js/' + f, 'utf8');
  for (const [, s] of src.matchAll(/['"`]((?:vfx|proj|prop|pickup|ui|logo|castle|boss|loading|sunken|track|node)_[a-z0-9_]+)['"`]/g)) want.add(s);
}
for (const e of ['light', 'fire', 'dark', 'tree', 'rock']) { want.add('proj_' + e); want.add('vfx_ember_' + e); want.add('vfx_burst_ring_' + e); want.add('ui_emblem_' + e); want.add('ui_banner_' + e); }
for (const c of ['melee', 'ranged', 'healer', 'mage']) want.add('ui_class_' + c);
for (const r of ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythical']) want.add('ui_rarity_frame_' + r);
for (const s of ['owned', 'available', 'locked', 'maxed']) want.add('ui_node_frame_' + s);
for (const t of ['tower', 'circle', 'soldier', 'money']) want.add(`logo_${t}_24`);
for (const t of [1, 2, 3]) want.add('castle_tier_' + t);
const skip = (id) => id.endsWith('_') || id === 'loading_tips' || id === 'sunken_ossuary';
for (const id of want) if (!skip(id) && !ids.has(id)) { console.error('unknown asset id:', id); bad++; }
for (const mp of JSON.parse(readFileSync('data/maps.json', 'utf8'))) {
  for (const e of mp.enemies) for (const id of [e.id, e.id + '_flash']) if (!ids.has(id)) { console.error('map', mp.id, 'missing', id); bad++; }
  for (const id of [mp.boss.id, mp.boss.id + '_flash']) if (!ids.has(id)) { console.error('boss missing', id); bad++; }
}
for (const s of JSON.parse(readFileSync('data/soldiers.json', 'utf8'))) if (!ids.has(s.file.split('/').pop().replace('.png', ''))) { console.error('soldier missing', s.id); bad++; }
for (const t of Object.values(JSON.parse(readFileSync('data/skill_trees.json', 'utf8')))) for (const n of t.nodes) if (!ids.has(n.icon)) { console.error('node icon missing', n.icon); bad++; }
console.log(bad ? `FAILED (${bad})` : `assets OK (${ids.size} ids, ${want.size} referenced)`);
process.exit(bad ? 1 : 0);
