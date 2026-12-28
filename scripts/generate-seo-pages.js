import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
// Vite copies public HTML; never generate misleading login clones at private routes.
for (const name of ['index.html', 'hakkinda.html', 'about-kapsapp.css', 'robots.txt', 'sitemap.xml']) {
  if (!fs.existsSync(path.join(dist, name))) throw new Error('Missing public SEO document: ' + name);
}
console.log('[SEO-GEN] Verified public HTML, stylesheet, robots and sitemap.');
