import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
// Vite copies public HTML; never generate misleading login clones at private routes.
for (const name of ['index.html', 'hakkinda.html', 'about-kapsapp.css', 'robots.txt', 'sitemap.xml']) {
  if (!fs.existsSync(path.join(dist, name))) throw new Error('Missing public SEO document: ' + name);
}
console.log('[SEO-GEN] Verified public HTML, stylesheet, robots and sitemap.');

const pages = JSON.parse(fs.readFileSync(path.join(dist,'../src/guestPages.json'),'utf8'));
const shell = fs.readFileSync(path.join(dist,'index.html'),'utf8');
const escape = value => value.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
for (const [route, [name,description]] of Object.entries(pages)) {
  const url = 'https://kapsapp.online' + route;
  const title = escape(name + ' | KapsApp Online');
  const html = shell.replace(/<title>.*?<\/title>/,'<title>'+title+'</title>')
    .replace(/(<meta (?:name|property)="(?:og:title|twitter:title)" content=")[^"]*"/g,'$1'+title+'"')
    .replace(/(<meta (?:name|property)="(?:description|og:description|twitter:description)" content=")[^"]*"/g,'$1'+escape(description)+'"')
    .replace(/(<link rel="canonical" href="|<meta property="og:url" content=")[^"]*"/g,'$1'+url+'"')
    .replace(/<h1>KapsApp Online<\/h1><p[^>]*>.*?<\/p>/,'<h1>'+title+'</h1><p style="max-width:560px">'+escape(description)+'</p>');
  if (!html.includes('<h1>'+title+'</h1>') || !html.includes('href="'+url+'"')) throw new Error('Invalid guest page: '+route);
  fs.writeFileSync(path.join(dist,'guest-'+route.slice(1)+'.html'),html);
}
