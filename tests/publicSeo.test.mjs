import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
test('Public HTML has readable content, canonical URL and real navigation without JS', () => {
  const about = read('public/hakkinda.html');
  assert.match(about, /<h1>KapsApp Online/);
  assert.match(about, /rel="canonical" href="https:\/\/kapsapp.online\/hakkinda"/);
  for (const section of ['ozellikler','oyunlar','mobil','amac']) assert.ok(about.includes('id="' + section + '"'));
  assert.ok(!/<script[^>]+src=/.test(about));
  assert.match(about, /href="\/"/);
  assert.match(read('index.html'), /href="\/hakkinda"/);
  assert.match(read('src/components/Auth.tsx'), /href="\/hakkinda"/);
});
test('Both documents have coherent and parseable structured data', () => {
  for (const p of ['index.html','public/hakkinda.html']) {
    const html = read(p);
    const json = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const app = json['@graph'].find(x => x['@type'] === 'WebApplication');
    assert.equal(app.name, 'KapsApp Online');
    assert.ok(!app.softwareVersion);
    assert.ok(app.featureList.some(x => x.includes('Deep Orbit')));
  }
});
test('Sitemap lists only the public canonical pages', () => {
  const urls = [...read('public/sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(x => x[1]);
  assert.deepEqual(urls, ['https://kapsapp.online/', 'https://kapsapp.online/hakkinda', ...Object.keys(JSON.parse(read('src/guestPages.json'))).map(p=>'https://kapsapp.online'+p)]);
  assert.ok(read('public/robots.txt').includes('Sitemap: https://kapsapp.online/sitemap.xml'));
});
test('Server wiring precedes SPA fallback and keeps private pages noindex', () => {
  const server = read('server.ts');
  assert.ok(server.indexOf('app.get(["/hakkinda"') < server.indexOf('app.use(vite.middlewares)'));
  assert.match(server, /X-Robots-Tag", "noindex, nofollow"/);
  assert.match(read('src/App.tsx'), /noindex: \(location.pathname !== "\/"/);
});
