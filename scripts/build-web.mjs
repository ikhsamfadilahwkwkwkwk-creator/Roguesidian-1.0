// Copies the static game into www/ (Capacitor webDir). No bundler needed: the game is plain ES modules.
import { cpSync, rmSync, mkdirSync, existsSync } from 'node:fs';
rmSync('www', { recursive: true, force: true }); mkdirSync('www');
for (const p of ['index.html', 'css', 'js', 'assets', 'data']) {
  if (!existsSync(p)) throw new Error('missing ' + p);
  cpSync(p, 'www/' + p, { recursive: true });
}
if (!existsSync('www/index.html')) throw new Error('www/index.html missing');
console.log('www/ ready');
