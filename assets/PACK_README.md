# Obsidian-Plum Pixel Pack (100% regenerated, no legacy sprite reused)

Everything is drawn procedurally with numpy + Pillow (`gen/`), integer NEAREST scaling only, 1px `#090608` outline, top-left bevel (1.24x / 0.72x), flat contact shadows.

| folder | contents |
|---|---|
| soldiers/ | 210 strips (2 frames, 24x24) `soldier_<rarity>_<element>_<1-7>.png` |
| enemies/ | 30 core + 6 unique (2 frames, 24x24) `<map>_<grunt|swarmer|brute|caster|elite|unique>.png`; `enemies_flash/` = 1-frame white hit-flash twins |
| bosses/ | 6 bosses (4 frames, 64x64: idle, bob, windup, slam) + `bosses_flash/` |
| castle/ | 3 tiers (32/36/40 px, 2 frames) with round cylindrical towers; the manifest lists the 7 `pad_anchors` per tier |
| tiles/ props/ pickups/ weapons/ | 24 floor tiles + water/island, 23 props, 15 pickups, 72 weapons (12 kinds x 6 rarities) |
| vfx/ | element burst rings (6 frames), torch halo (6 quantised bands, draw additive), charge arcs (tower 8 seg / circle 12 seg, `#fae28c` when charged), boss telegraph/entrance, crit/execute/hit, embers, projectiles, 5 Mythical skill effects |
| ui/ | 9-slice stone+brass panels, extruded gold buttons, tabs (incl. locked Mythical tab), hanging banners, element emblems, class/stat icons, rarity frames, brass progress bar, unlock banner, loading torch + citadel silhouette |
| tree/ | 6 logos (32 and 24 px), 40 node icons, 22 orthogonal track tiles |
| data/ | `soldiers.json`, `skill_trees.json` (4 x 50 nodes, Money forks into Blacksmith 15 / Shop 15), `maps.json`, `loading_tips.json`, `unit_inspect_card.json` (HEAL and DMG separate rows), `gameplay_hooks.json` |
| atlas.png / atlas.json / manifest.json | packed atlas, frame table, full asset manifest (sha256, sizes, frames) |

Every PNG has a `3x/` copy (`*_3x.png`). In-game keep `ctx.imageSmoothingEnabled = false`.
Castle: draw at 3x-4x and put soldiers (1x-2x) on the 7 pad anchors; the castle is authored at 32-40 px as requested, so pads are anchors rather than 24 px-wide slabs.
The contact shadow is one flat alpha level (180), not a gradient.

`integration/` holds the viewport meta + CSS and the Android edge-to-edge/cutout code. They are written for a Capacitor-style `BridgeActivity` and are untested against your project.
`delete_legacy_assets.sh` is a dry run by default (needs your project path).
Camera: `new_zoom = old_zoom / 1.30` (range /1.25 to /1.35). Gameplay logic (Siege Decree, flanking, map mechanics, drops) is NOT implemented here; `data/` only carries the numbers and text.
