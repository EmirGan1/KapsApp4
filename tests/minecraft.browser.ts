import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "playwright";
import fs from "node:fs/promises";
import path from "node:path";
import { settingsSchema } from "../src/server/minecraft/service";
const screenshots = path.resolve(
  process.env.MC_SCREENSHOTS || "/tmp/kaps-mc-screenshots",
);
await fs.mkdir(screenshots, { recursive: true });
const vite = await createServer({
  logLevel: "error",
  server: { host: "127.0.0.1", port: 0 },
  plugins: [
    {
      name: "mc-fixture",
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (req.url !== "/mc-fixture") return next();
          res.setHeader("Content-Type", "text/html");
          res.end(
            await server.transformIndexHtml(
              req.url,
              '<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/tests/minecraft.fixture.tsx"></script>',
            ),
          );
        });
      },
    },
  ],
});
await vite.listen();
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const base = `http://127.0.0.1:${(vite.httpServer!.address() as any).port}`;
try {
  for (const width of [1440, 768, 390]) {
    const context = await browser.newContext({
      viewport: { width, height: 1050 },
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    let state = "active",
      failSettings = false;
    const calls: { url: string; body: any }[] = [];
    const initialValues = Object.fromEntries(
      Object.entries(settingsSchema).map(([key, rule]) => [
        key,
        rule.type === "boolean"
          ? "true"
          : rule.type === "number"
            ? key === "max-players"
              ? "10"
              : "8"
            : rule.options?.[0] || "KapsCraft",
      ]),
    );
    await page.route("**/api/admin/minecraft/**", async (route) => {
      const req = route.request(),
        endpoint = new URL(req.url()).pathname.split("/minecraft")[1],
        method = req.method();
      const body = req.postDataJSON();
      if (method !== "GET") calls.push({ url: endpoint, body });
      const json = (data: any, status = 200) =>
        route.fulfill({
          status,
          contentType: "application/json",
          body: JSON.stringify(data),
        });
      if (endpoint === "/status")
        return json({
          state,
          name: "KapsCraft",
          online: state === "active" ? ["Emirgan", "Dido"] : null,
          maxPlayers: 10,
          address: "mc.example.test",
          memory: 1500 * 1024 * 1024,
          memoryMax: 6 * 1024 ** 3,
          checks: { service: true, directory: true },
          rcon: { configured: true, ready: state === "active" },
          time: new Date().toISOString(),
        });
      if (endpoint === "/logs")
        return json({
          text: "[20:00:01] [Server thread/INFO]: Starting minecraft server\n[20:00:03] [Server thread/INFO]: Done!\n[20:01:00] [Server thread/INFO]: Emirgan joined the game",
        });
      if (endpoint === "/settings" && method === "GET")
        return failSettings
          ? json({ error: "Sunucu ayarları alınamadı." }, 503)
          : json({
              schema: settingsSchema,
              values: initialValues,
              revision: "test-revision",
            });
      if (endpoint === "/players")
        return json(
          method === "GET"
            ? {
                whitelist: [{ name: "Emirgan", uuid: "a" }],
                ops: [{ name: "Emirgan", uuid: "a", level: 4 }],
                banned: [],
                known: [{ name: "Dido", uuid: "b" }],
              }
            : { output: "Added player" },
        );
      if (endpoint === "/worlds")
        return json({
          current: "world",
          levelType: "minecraft:normal",
          worlds: [
            {
              name: "world",
              active: true,
              dimensions: ["region", "DIM-1", "DIM1"],
            },
          ],
        });
      if (endpoint === "/files")
        return json([{ name: "bukkit.yml", size: 2048 }]);
      if (endpoint === "/file")
        return json(
          method === "GET"
            ? {
                name: "bukkit.yml",
                content: "settings:\n  allow-end: true\n",
                revision: "file-revision",
              }
            : { message: "Kaydedildi." },
        );
      if (endpoint === "/plugins")
        return json([{ name: "Example.jar", enabled: true, size: 23423 }]);
      if (endpoint === "/backups" && method === "GET")
        return json([
          {
            name: "kapscraft-2026-12-05T08_00_00_000Z-12345678.tar.gz",
            size: 2 * 1024 ** 3,
            createdAt: "2026-12-05T08:00:00Z",
          },
        ]);
      if (endpoint === "/schedule" && method === "GET")
        return json({ enabled: false, time: "04:00", action: "backup" });
      if (endpoint === "/mods") return json(["voicechat.jar","test.jar"]);
      if (endpoint === "/history")
        return json([
          {
            action: "power",
            actor: "emirgan",
            detail: "start",
            time: new Date().toISOString(),
          },
        ]);
      if (endpoint === "/command")
        return json({
          output: "There are 2 of a max of 10 players online: Emirgan, Dido",
        });
      if (endpoint === "/power")
        state = body.action === "stop" ? "inactive" : "active";
      return json({ message: "İşlem tamamlandı." });
    });
    await page.goto(base + "/mc-fixture");
    await page.getByText("Çevrim içi", { exact: true }).waitFor();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    await page.screenshot({
      path: path.join(screenshots, `overview-${width}.png`),
      fullPage: true,
    });
    const nav = page.getByRole("navigation", {
      name: "Minecraft yönetim bölümleri",
    });
    await nav.getByRole("button", { name: "Konsol", exact: true }).click();
    await page
      .getByRole("textbox", { name: "Minecraft konsol komutu" })
      .fill("list");
    await page.getByRole("button", { name: "Gönder", exact: true }).click();
    await page.getByRole("dialog").waitFor();
    assert.equal(calls.filter((c) => c.url === "/command").length, 0);
    await page.getByRole("button", { name: /Onayla/ }).click();
    await page
      .getByText("There are 2 of a max of 10", { exact: false })
      .waitFor();
    await page.getByRole("button", { name: "Durdur", exact: true }).click();
    await page.getByRole("button", { name: "Vazgeç", exact: true }).click();
    assert.equal(calls.filter((c) => c.url === "/power").length, 0);
    await page.getByRole("button", { name: "Durdur", exact: true }).click();
    await page.getByRole("button", { name: /Onayla/ }).click();
    await page.getByText("Çevrim dışı", { exact: true }).waitFor();
    await nav.getByRole("button",{name:"Mod paketleri",exact:true}).click();
    await page.getByLabel("Kurulu modlarda ara").fill("voice");
    await page.getByText("voicechat.jar",{exact:true}).waitFor();
    assert.equal(await page.getByText("test.jar",{exact:true}).count(),0);
    await page.getByLabel("Mod paketi seç").setInputFiles({name:"test.zip",mimeType:"application/zip",buffer:Buffer.from("fixture")});
    await page.screenshot({path:path.join(screenshots,`mods-${width}.png`),fullPage:true});
    await page.getByRole("button",{name:"Yedekle ve kur"}).click();
    assert.ok(await page.getByRole("button",{name:/Onayla/}).isDisabled());
    await page.getByLabel("Onay için MODLARI DEĞİŞTİR yaz").fill("MODLARI DEĞİŞTİR");
    assert.ok(await page.getByRole("button",{name:/Onayla/}).isEnabled());
    await page.getByRole("button",{name:"Vazgeç",exact:true}).click();
    assert.ok(!calls.some(c=>c.url==="/mods/import"));
    await nav.getByRole("button", { name: "Ayarlar", exact: true }).click();
    await page.getByLabel("Oyuncu sınırı", { exact: false }).fill("12");
    await page.getByRole("button", { name: "Kaydet", exact: true }).click();
    await page
      .getByRole("button", { name: "Kaydet", exact: true })
      .waitFor({ state: "visible" });
    assert.deepEqual(calls.find((c) => c.url === "/settings")?.body, {
      values: { "max-players": "12" },
      revision: "test-revision",
    });
    // Confirm unsaved changes before leaving a settings form.
    await page.getByLabel("Oyuncu sınırı", { exact: false }).fill("13");
    await nav.getByRole("button", { name: "Dosyalar", exact: true }).click();
    await page.getByRole("dialog").waitFor();
    await page.getByRole("button", { name: "Vazgeç", exact: true }).click();
    await nav.getByRole("button", { name: "Dosyalar", exact: true }).click();
    await page.getByRole("button", { name: /Onayla/ }).click();
    await page.getByRole("button", { name: /bukkit.yml/ }).click();
    await page
      .getByRole("textbox", { name: "bukkit.yml içeriği" })
      .fill("settings:\n  allow-end: false\n");
    await page.getByRole("button", { name: "Kaydet", exact: true }).click();
    await page
      .getByRole("button", { name: "Kaydet", exact: true })
      .waitFor({ state: "visible" });
    for (const title of [
      "Oyuncular",
      "Dünyalar",
      "Eklentiler",
      "Yedekler",
      "Zamanlama",
      "İşlem geçmişi",
      "Bağlantı",
    ]) {
      await nav.getByRole("button", { name: title, exact: true }).click();
      await page.locator('.mc-main[aria-busy="false"]').waitFor();
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        `${title} overflow at ${width}`,
      );
    }
    await nav.getByRole("button", { name: "Yedekler", exact: true }).click();
    await page.getByRole("button", { name: "Geri yükle", exact: true }).click();
    assert.equal(
      await page.getByRole("button", { name: /Onayla/ }).isDisabled(),
      true,
    );
    await page
      .getByRole("textbox", { name: "Onay için GERİ YÜKLE yaz" })
      .fill("GERİ YÜKLE");
    assert.equal(
      await page.getByRole("button", { name: /Onayla/ }).isEnabled(),
      true,
    );
    await page.keyboard.press("Escape");
    assert.equal(calls.filter((c) => c.url.includes("restore")).length, 0);
    failSettings = true;
    await nav.getByRole("button", { name: "Ayarlar", exact: true }).click();
    await page
      .getByRole("alert")
      .filter({ hasText: "Sunucu ayarları alınamadı." })
      .waitFor();
    assert.deepEqual(errors, []);
    console.log(
      `PASS ${width}px: layout, all tabs, command confirmation, power cancellation, stopped settings patch, dirty guard, file editing, restore confirmation and API error`,
    );
    await context.close();
  }
} finally {
  await browser.close();
  await vite.close();
}
