// Run after npm run build with node tests/guesser.browser.mjs
import { chromium } from "playwright";
import { build } from "esbuild";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
const bundle = await build({
  stdin: {
    contents: `
import {createRoot} from 'react-dom/client'
import {BrowserRouter} from 'react-router-dom'
import K from './src/components/KapsGuesser'
createRoot(document.querySelector('#root')).render(<BrowserRouter><K onExit={()=>{}} socket={null}/></BrowserRouter>)`,
    loader: "tsx",
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  outdir: "out",
  jsx: "automatic",
  loader: { ".png": "dataurl" },
  plugins: [
    {
      name: "street",
      setup(b) {
        b.onResolve({ filter: /^\.\/guesserLayer$/ }, () => ({
          path: "map",
          namespace: "offline-map",
        }));
        b.onLoad({ filter: /.*/, namespace: "offline-map" }, () => ({
          resolveDir: process.cwd(),
          contents: `
          import L from "leaflet"
          export function englishLayer(map,error){
            const layer=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png").on("tileerror",error).addTo(map)
            return ()=>layer.remove()
          }`,
        }));
        b.onResolve({ filter: /^mapillary-js$/ }, () => ({
          path: "viewer",
          namespace: "mock",
        }));
        b.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
          contents: `
            export const TransitionMode={Instantaneous:1}
            export class GraphDataProvider {
              async getSequence(){window.routes=(window.routes||0)+1;return {image_ids:Array.from({length:80},(_,i)=>String(i))}}
            }
            export class Viewer {
              on(type,listener){this.listener=listener}
              async moveTo(id){window.frameId=id;this.listener?.({image:await this.getImage()});return this.getImage()}
              async getImage(){return {id:window.frameId,sequenceId:"route",compassAngle:0,spatialEdges:{edges:[]},sequenceEdges:{edges:[]}}}
              async getBearing(){return 0}
              async getFieldOfView(){return 60}
              remove(){}
            }`,
        }));
      },
    },
  ],
});
const css = readFileSync(
  "dist/assets/" +
    readdirSync("dist/assets").find((x) => /^index-.*\.css$/.test(x)),
  "utf8",
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
});
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [844, 390],
    [320, 568],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: width < 1000,
    });
    let offline = width === 390;
    const errors = [];
    let joined;
    const rooms = [
      {
        publicId: "join-id",
        hostName: "Host",
        region: "Dünya",
        ranked: false,
        seconds: 90,
        move: true,
        rounds: 5,
        count: 1,
        capacity: 4,
      },
    ];
    page.on("pageerror", (e) => errors.push(e.message));
    let game = {
      me: 1,
      code: "ABC",
      phase: "play",
      round: 1,
      rounds: 1,
      image: "42",
      move: width !== 320,
      players: [{ id: 1, name: "A", total: 0 }],
      until: Date.now() + 60000,
    };
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/guesser") {
        const { op, guess } = route.request().postDataJSON();
        if (op === "rooms") return route.fulfill({ json: { rooms } });
        if (op === "join") joined = route.request().postDataJSON();
        if (op === "guess")
          game = {
            ...game,
            phase: "end",
            answer: [40, 29],
            players: [{ ...game.players[0], guess, km: 50, points: 4800 }],
          };
        return route.fulfill({
          json:
            op === "home"
              ? { rooms, configured: true, counts: { Dünya: 338 }, leaders: [] }
              : { ...game, now: Date.now() },
        });
      }
      if (url.hostname === "tile.openstreetmap.org" && offline)
        return route.abort();
      if (url.hostname === "tile.openstreetmap.org")
        return route.fulfill({
          contentType: "image/svg+xml",
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="blue"/></svg>',
        });
      return route.fulfill({
        contentType: "text/html",
        body: '<div id="root"></div>',
      });
    });
    await page.goto("http://localhost/");
    await page.addStyleTag({ content: css });
    for (const f of bundle.outputFiles)
      if (f.path.endsWith(".css")) await page.addStyleTag({ content: f.text });
    await page.addScriptTag({
      content: bundle.outputFiles.find((f) => f.path.endsWith(".js")).text,
    });
    page.setDefaultTimeout(3500);
    await page.getByText("Çok oyunculu", { exact: true }).click();
    await page.getByLabel("Oda görünürlüğü").selectOption("open");
    await page.getByText("Açık oda oluştur", { exact: false }).waitFor();
    if (width === 390) {
      await page.getByText("Odaya katıl").click();
      await page.locator(".kg-street").waitFor();
      assert.equal(joined.publicId, "join-id");
      assert.equal(joined.code, undefined);
    } else {
      await page.getByText("Tek kişi", { exact: true }).click();
      await page.getByText(/Keşfe başla/).click();
    }
    await page.waitForFunction(() => window.frameId === "42");
    const street = page.locator(".kg-street");
    const tap = () => (width < 1000 ? street.tap() : street.click());
    const assertFrame = async (id) =>
      page.waitForFunction((n) => window.frameId === n, id);
    await tap();
    if (game.move) {
      await assertFrame("47");
      const ahead = page.getByLabel("Baktığın yöne ilerle", { exact: true });
      if (width < 1000) await ahead.tap();
      else await ahead.click();
      await assertFrame("52");
      await page.getByLabel("Baktığın yönün tersine ilerle").click();
      await assertFrame("47");
      await page.getByLabel("Adım uzunluğu").selectOption("10");
      await page.getByLabel("İleri git").click();
      await assertFrame("57");
      await page.getByLabel("Geri ilerle").click();
      await assertFrame("47");
      assert.equal(await page.evaluate(() => window.routes), 1);
      await page.getByLabel("Başlangıca dön").click();
      await assertFrame("42");
    } else assert.equal(await page.getByLabel("İleri git").count(), 0);
    await page.mouse.move(width / 2, height / 2);
    await page.mouse.down();
    await page.mouse.move(width / 2 + 70, height / 2);
    await page.mouse.up();
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => window.frameId), "42");
    await page.getByText("Haritada işaretle").click();
    const map = page.locator(".kg-map");
    await page.waitForTimeout(200);
    const box = await map.boundingBox();
    console.log(width, box);
    assert.ok(box?.height >= 120 && box.y >= 0 && box.y + box.height <= height);
    if (offline) {
      await page.getByText("Haritayı yeniden yükle").waitFor();
      offline = false;
      await page.getByText("Haritayı yeniden yükle").click();
    }
    await map.locator(".leaflet-tile-loaded").first().waitFor();
    if (width < 1000) await map.tap();
    else await map.click();
    await page.getByText("Küçült").click();
    await page.getByText("Haritayı büyüt").click();
    await map.locator("path").first().waitFor();
    await page.getByText("Tahmini gönder").click();
    await page.getByText("Gerçek konum").waitFor();
    assert.ok((await map.boundingBox()).height >= 150);
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
