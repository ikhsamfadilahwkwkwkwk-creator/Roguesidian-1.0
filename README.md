# Obsidian Citadel

Dark-fantasy horde-survival castle defense (HTML5 Canvas + plain ES modules, no bundler) built on the Obsidian-Plum Pixel Pack. Web + Capacitor Android.

## Run (web)
ES modules need http, not file://:
```
npm run serve        # or: python3 -m http.server 8080
npm run verify       # checks every referenced asset id exists
```

## Android (Capacitor)
```
npm install
npm run cap:add      # creates android/ (once)
npm run cap:sync     # copies the game to www/ and syncs
```
Then, once, in `android/`:
1. Copy `integration/MainActivity.java` to `android/app/src/main/java/com/obsidian/citadel/` (package already matches `appId`).
2. Merge `integration/AndroidManifest_snippet.xml` (landscape, `AppTheme.Fullscreen`, display-cutout styles) into the manifest/styles.
3. `index.html` already carries `viewport-fit=cover` (`integration/index_head_snippet.html`).

The canvas backing store is the full window, so the dark floor runs under the camera cutout; HUD and menus pad with `env(safe-area-inset-*)`.

## Layout
- `js/game.js` combat sim + rendering, 6 map mechanics, decree, bursts, drops
- `js/hub.js` roster/inspect/filters, salvage, skill trees, shop, mythic
- `js/state.js` save, tree effects (`FX`), drop economy (`rollRarity` and `rollLevel` are independent draws)
- `js/audio.js` Web Audio synth; `js/assets.js` loader; `js/ui.js` DOM helpers; `js/main.js` boot/HUD/input
- `assets/` pack PNGs + `manifest.json`; `data/` pack JSON; `integration/` Android snippets

## Controls
Move/drag the attack circle. Tap quickly to fire Circle Burst (once unlocked and charged). Tower Burst auto-fires when charged and 5+ enemies are close.

## Known simplifications
- Soldier signature skills map to four behaviours by skill name (cleave, mending wave, volley, arcane burst); Mythicals use five element-specific effects.
- Blacksmith nodes reduce level-up cost; Shop nodes size/seed the shop. No affix crafting.
- Sprites use integer nearest scaling; world positions are fractional, so sprite size can step slightly between devices.
