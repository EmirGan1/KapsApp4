import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import express from "express";
import {
  MinecraftService,
  patchProperties,
  properties,
  revision,
} from "../src/server/minecraft/service";
import { packet, rcon } from "../src/server/minecraft/rcon";
import { registerMinecraft } from "../src/server/minecraft/controller";
const fixture = async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "mc-panel-"));
  const root = path.join(dir, "minecraft");
  await fs.mkdir(root);
  await fs.writeFile(
    path.join(root, "server.properties"),
    "# keep\nmax-players=2\nrcon.password=secret\nenable-rcon=true\n",
  );
  const service = new MinecraftService(root, path.join(dir, "panel"));
  service.system = async () => ({
    LoadState: "loaded",
    ActiveState: "inactive",
  });
  return {
    dir,
    root,
    service,
    clean: () => fs.rm(dir, { recursive: true, force: true }),
  };
};
test("settings validation prevents secret changes, newline injection and invalid ranges", () => {
  for (const patch of [
    { "rcon.password": "no" },
    { motd: "x\nenable-rcon=false" },
    { motd: "x\\" },
    { "max-players": 0 },
    { "view-distance": 100 },
    { pvp: "yes" },
    { difficulty: "impossible" },
  ])
    assert.throws(() => patchProperties("max-players=2", patch));
  const result = patchProperties(
    "# hello\nmax-players=2\nrcon.password=secret",
    { "max-players": 10, pvp: true },
  );
  assert.equal(properties(result)["max-players"], "10");
  assert.equal(properties(result)["rcon.password"], "secret");
  assert.ok(result.includes("# hello"));
});
test("settings never return RCON secrets, preserve backups and reject stale revisions", async () => {
  const f = await fixture();
  try {
    const s = await f.service.settings();
    assert.ok(!JSON.stringify(s).includes("secret"));
    await f.service.saveSettings({ "max-players": 10 }, s.revision);
    assert.equal((await f.service.props())["max-players"], "10");
    assert.match(
      await fs.readFile(
        path.join(f.root, "server.properties.panel.bak"),
        "utf8",
      ),
      /max-players=2/,
    );
    await assert.rejects(
      f.service.saveSettings({ "max-players": 20 }, s.revision),
      /değişmiş/,
    );
    f.service.system = async () => ({
      LoadState: "loaded",
      ActiveState: "active",
    });
    await assert.rejects(
      f.service.saveSettings({ "max-players": 20 }, revision("")),
      /durdurun/,
    );
  } finally {
    await f.clean();
  }
});
test("filesystem boundary rejects traversal and symlinks, editor allowlist excludes secrets", async () => {
  const f = await fixture();
  try {
    await fs.writeFile(path.join(f.dir, "outside.yml"), "password: secret");
    await fs.symlink(
      path.join(f.dir, "outside.yml"),
      path.join(f.root, "bukkit.yml"),
    );
    await assert.rejects(f.service.safe("../outside.yml"), /Geçersiz/);
    await assert.rejects(f.service.file("bukkit.yml"), /Sembolik/);
    await assert.rejects(f.service.file("server.properties"), /açık değil/);
    await assert.rejects(f.service.backupPath("../../etc/passwd"), /Geçersiz/);
    await assert.rejects(f.service.playerAction("op", "foo\nstop"), /oyuncu/);
    await assert.rejects(f.service.command("say hi\nstop"), /Tek satır/);
  } finally {
    await f.clean();
  }
});
test("cold backup and staged restore recover worlds and remove files absent in snapshot", async () => {
  const f = await fixture();
  try {
    await fs.mkdir(path.join(f.root, "world"));
    await fs.writeFile(path.join(f.root, "world/level.dat"), "original");
    const backup = await f.service.createBackup();
    assert.equal((await f.service.backups()).length, 1);
    await fs.writeFile(path.join(f.root, "world/level.dat"), "changed");
    await fs.writeFile(path.join(f.root, "world/new-region.dat"), "new");
    await f.service.restore(backup.name);
    assert.equal(
      await fs.readFile(path.join(f.root, "world/level.dat"), "utf8"),
      "original",
    );
    await assert.rejects(fs.access(path.join(f.root, "world/new-region.dat")));
    assert.equal((await f.service.backups()).length, 2);
    f.service.system = async () => ({
      LoadState: "loaded",
      ActiveState: "deactivating",
    });
    await assert.rejects(f.service.createBackup(), /tamamen kapanmasını/);
  } finally {
    await f.clean();
  }
});
test("plugin toggles are stopped-only and do not overwrite existing files", async () => {
  const f = await fixture();
  try {
    await fs.mkdir(path.join(f.root, "plugins"));
    await fs.writeFile(path.join(f.root, "plugins/Test.jar"), "jar");
    await f.service.togglePlugin("Test.jar");
    assert.equal((await f.service.plugins())[0].enabled, false);
    await fs.writeFile(path.join(f.root, "plugins/Test.jar"), "new");
    await assert.rejects(f.service.togglePlugin("Test.jar.disabled"));
    assert.equal(
      await fs.readFile(path.join(f.root, "plugins/Test.jar"), "utf8"),
      "new",
    );
  } finally {
    await f.clean();
  }
});
test("concurrent infrastructure operations cannot overlap", async () => {
  const f = await fixture();
  let release: () => void;
  try {
    const running = f.service.exclusive(
      "test",
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    await assert.rejects(
      f.service.exclusive("other", async () => {}),
      /Devam eden/,
    );
    release!();
    await running;
    assert.equal(f.service.busy, null);
  } finally {
    await f.clean();
  }
});
test("RCON handles split TCP frames, multi-packet output and UTF-8", async () => {
  const sockets = new Set<net.Socket>();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    let buffer = Buffer.alloc(0);
    socket.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 4 && buffer.length >= buffer.readInt32LE(0) + 4) {
        const length = buffer.readInt32LE(0),
          id = buffer.readInt32LE(4);
        buffer = buffer.subarray(length + 4);
        if (id === 1) {
          const p = packet(1, 2, "");
          socket.write(p.subarray(0, 6));
          setTimeout(() => socket.write(p.subarray(6)), 5);
        }
        if (id === 2)
          socket.write(
            Buffer.concat([packet(2, 0, "§aMerhaba "), packet(2, 0, "dünya")]),
          );
        if (id === 3) socket.write(packet(3, 0, ""));
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    assert.equal(
      await rcon((server.address() as net.AddressInfo).port, "pw", "list"),
      "Merhaba dünya",
    );
  } finally {
    for (const socket of sockets) socket.destroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
test("RCON authentication failures reject the command", async () => {
  const server = net.createServer((socket) => {
    socket.once("data", () => socket.end(packet(-1, 2, "")));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await assert.rejects(
      rcon((server.address() as net.AddressInfo).port, "bad", "list"),
      /parolası/,
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
test("HTTP routes enforce authenticated owner access for reads and mutations", async () => {
  const f = await fixture();
  const app = express();
  app.use(express.json());
  const stop = registerMinecraft(
    app,
    (req: any, res, next) => {
      if (!req.headers.authorization) return res.status(401).end();
      req.adminUser = {
        username:
          req.headers.authorization === "owner" ? "emirgan" : "other-admin",
        is_banned: 0,
      };
      next();
    },
    f.service,
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const url = `http://127.0.0.1:${(server.address() as net.AddressInfo).port}/api/admin/minecraft`;
  try {
    for (const endpoint of [
      "/status",
      "/mods",
      "/settings",
      "/backups",
      "/players",
      "/file?name=bukkit.yml",
    ]) {
      assert.equal((await fetch(url + endpoint)).status, 401);
      assert.equal(
        (await fetch(url + endpoint, { headers: { authorization: "other" } }))
          .status,
        403,
      );
    }
    assert.equal(
      (await fetch(url + "/settings", { headers: { authorization: "owner" } }))
        .status,
      200,
    );
    assert.equal(
      (
        await fetch(url + "/power", {
          method: "POST",
          headers: {
            authorization: "other",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ action: "stop" }),
        })
      ).status,
      403,
    );
    const invalid = await fetch(url + "/command", {
      method: "POST",
      headers: { authorization: "owner", "Content-Type": "application/json" },
      body: JSON.stringify({ command: "list\nstop" }),
    });
    assert.equal(invalid.status, 400);
    const restore = await fetch(url + "/backups/restore", {
      method: "POST",
      headers: { authorization: "owner", "Content-Type": "application/json" },
      body: JSON.stringify({ name: "invalid" }),
    });
    assert.equal(restore.status, 400);
    const headers = { authorization: "owner", "Content-Type": "application/json" };
    const zip = await new JSZip().file("mods/server.jar",await sampleMod()).generateAsync({type:"nodebuffer"});
    const stage=await fetch(url+"/staged-mods",{method:"POST",headers,
      body:JSON.stringify({size:zip.length,filename:"pack.zip",mimetype:"application/zip"})});
    assert.equal(stage.status,201);
    const {id}=await stage.json();
    const put=await fetch(url+"/staged-mods/"+id+"?offset=0",{method:"PUT",
      headers:{authorization:"owner","Content-Type":"application/octet-stream"},body:new Uint8Array(zip)});
    assert.ok(put.ok);
    const install=await fetch(url+"/mods/import",{method:"POST",headers,
      body:JSON.stringify({stagedUploadId:id,fields:{confirm:"MODLARI DEĞİŞTİR"}})});
    assert.equal(install.status,202);
    for(let i=0;i<100 && f.service.busy;i++) await new Promise(r=>setTimeout(r,50));
    assert.deepEqual(await mods(f.service),["server.jar"]);
  } finally {
    stop();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await f.clean();
  }
});

import JSZip from "jszip";
import {installMods,mods} from "../src/server/minecraft/modpack";
async function sampleMod() {
  return new JSZip().file("fabric.mod.json",'{"id":"test"}').generateAsync({type:"nodebuffer"});
}
test("mod packs back up before replacement, preserve worlds and reject invalid archives",async()=>{
  const f=await fixture();
  try {
    const file=path.join(f.dir,"pack.zip");
    const jar=await sampleMod();
    const write=async(z:JSZip)=>fs.writeFile(file,await z.generateAsync({type:"nodebuffer"}));
    await fs.mkdir(path.join(f.root,"mods"));
    await fs.writeFile(path.join(f.root,"mods","old.jar"),"old");
    await fs.mkdir(path.join(f.root,"world"));
    await fs.writeFile(path.join(f.root,"world","level.dat"),"original");
    for(const bad of [new JSZip().file("../mods/bad.jar",jar),new JSZip().file("mods/bad.jar","invalid"),new JSZip().file("server.jar","invalid")]){
      await write(bad);
      await assert.rejects(installMods(f.service,file));
      assert.deepEqual(await mods(f.service),["old.jar"]);
    }
    await write(new JSZip().file("pack/mods/new.jar",jar).file("world/level.dat","changed"));
    const system=f.service.system;
    f.service.system=async()=>({LoadState:"loaded",ActiveState:"active"});
    await assert.rejects(installMods(f.service,file),/durdurun/);
    f.service.system=system;
    const backup=f.service.makeBackup.bind(f.service);
    f.service.makeBackup=async()=>{throw Error("disk");};
    await assert.rejects(installMods(f.service,file),/disk/);
    assert.deepEqual(await mods(f.service),["old.jar"]);
    f.service.makeBackup=backup;
    await installMods(f.service,file);
    assert.deepEqual(await mods(f.service),["new.jar"]);
    assert.equal((await f.service.backups()).length,1);
    assert.equal(await fs.readFile(path.join(f.root,"world","level.dat"),"utf8"),"original");
    assert.equal(f.service.busy,null);
  } finally {await f.clean();}
});
test("MRPACK skips client-only downloads and supports bundled server overrides",async()=>{
  const f=await fixture();
  try {
    const z=new JSZip().file("modrinth.index.json",JSON.stringify({
      game:"minecraft",formatVersion:1,files:[{path:"mods/client.jar",env:{server:"unsupported"}}]
    })).file("server-overrides/mods/server.jar",await sampleMod());
    const archive=path.join(f.dir,"test.mrpack");
    await fs.writeFile(archive,await z.generateAsync({type:"nodebuffer"}));
    await installMods(f.service,archive);
    assert.deepEqual(await mods(f.service),["server.jar"]);
  } finally {await f.clean();}
});
