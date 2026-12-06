import { validateServerIcon } from './icon';
import { prepareWorldArchive } from './worldArchive';
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash, randomUUID } from "node:crypto";
import { rcon } from "./rcon";
const exec = promisify(execFile);
export class McError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export const settingsSchema: Record<
  string,
  {
    label: string;
    type: string;
    min?: number;
    max?: number;
    options?: string[];
  }
> = {
  motd: { label: "Sunucu açıklaması", type: "text" },
  "max-players": { label: "Oyuncu sınırı", type: "number", min: 1, max: 200 },
  difficulty: {
    label: "Zorluk",
    type: "select",
    options: ["peaceful", "easy", "normal", "hard"],
  },
  gamemode: {
    label: "Varsayılan oyun modu",
    type: "select",
    options: ["survival", "creative", "adventure", "spectator"],
  },
  "white-list": { label: "Beyaz liste", type: "boolean" },
  "enforce-whitelist": { label: "Beyaz listeyi zorunlu tut", type: "boolean" },
  pvp: { label: "Oyuncular arası savaş", type: "boolean" },
  "allow-flight": { label: "Uçuşa izin ver", type: "boolean" },
  "spawn-protection": {
    label: "Doğma alanı koruması",
    type: "number",
    min: 0,
    max: 256,
  },
  "view-distance": { label: "Görüş mesafesi", type: "number", min: 2, max: 32 },
  "simulation-distance": {
    label: "Simülasyon mesafesi",
    type: "number",
    min: 2,
    max: 32,
  },
  "spawn-monsters": { label: "Canavarların doğması", type: "boolean" },
  "spawn-animals": { label: "Hayvanların doğması", type: "boolean" },
  "generate-structures": { label: "Yapı üretimi", type: "boolean" },
  hardcore: { label: "Hardcore", type: "boolean" },
  "force-gamemode": { label: "Oyun modunu zorunlu tut", type: "boolean" },
};
export function properties(text: string): Record<string, string> {
  return Object.fromEntries(
    text
      .split(/\r?\n/)
      .filter((l) => l.trim() && !/^[#!]/.test(l))
      .map((l) => {
        const at = l.indexOf("=");
        return at < 0 ? [l, ""] : [l.slice(0, at).trim(), l.slice(at + 1)];
      }),
  );
}
export function patchProperties(text: string, patch: Record<string, unknown>) {
  if (!patch || Array.isArray(patch) || !Object.keys(patch).length)
    throw new McError("Değişiklik seçin.");
  for (const [key, value] of Object.entries(patch)) {
    const rule = settingsSchema[key];
    if (!rule) throw new McError("Bu ayar panelden değiştirilemez.");
    const v = String(value);
    if (/[\r\n\x00]/.test(v) || v.length > 200 || /\\$/.test(v))
      throw new McError("Geçersiz ayar değeri.");
    if (rule.type === "boolean" && !["true", "false"].includes(v))
      throw new McError("Geçersiz aç/kapat değeri.");
    if (
      rule.type === "number" &&
      (!/^\d+$/.test(v) || Number(v) < rule.min! || Number(v) > rule.max!)
    )
      throw new McError(
        `${rule.label}: ${rule.min}–${rule.max} arası bir sayı yazın.`,
      );
    if (rule.options && !rule.options.includes(v))
      throw new McError("Geçersiz ayar seçimi.");
  }
  const pending = { ...patch };
  const lines = text.split(/\r?\n/).map((line) => {
    const key = line.split("=")[0].trim();
    if (!(key in patch) || /^[#!]/.test(line)) return line;
    delete pending[key];
    return `${key}=${patch[key]}`;
  });
  return [
    ...lines,
    ...Object.entries(pending).map(([k, v]) => `${k}=${v}`),
  ].join("\n");
}
export const revision = (text: string) =>
  createHash("sha256").update(text).digest("hex");
export const editableFiles = [
  "bukkit.yml",
  "spigot.yml",
  "config/paper-global.yml",
  "config/paper-world-defaults.yml",
  "help.yml",
  "commands.yml",
];
const backupPattern = /^kapscraft-[0-9T_Z-]+-[a-f0-9]{8}\.tar\.gz$/;
export class MinecraftService {
  root: string;
  storage: string;
  unit: string;
  busy: string | null = null;
  constructor(
    root = process.env.MC_SERVER_DIR || "/opt/minecraft",
    storage = process.env.MC_PANEL_DATA_DIR ||
      path.resolve("data/minecraft-panel"),
  ) {
    this.root = path.resolve(root);
    this.storage = path.resolve(storage);
    this.unit = process.env.MC_SERVICE || "minecraft.service";
    if (!/^[a-zA-Z0-9_.@-]+\.service$/.test(this.unit))
      throw new Error("Geçersiz MC_SERVICE");
    if (
      this.storage === this.root ||
      this.storage.startsWith(this.root + path.sep)
    )
      throw new Error("MC_PANEL_DATA_DIR sunucu klasörünün dışında olmalı.");
  }
  async safe(relative: string) {
    if (
      !relative ||
      path.isAbsolute(relative) ||
      relative.split(/[\\/]/).some((p) => p === "..") ||
      relative.includes("\0")
    )
      throw new McError("Geçersiz dosya yolu.");
    if ((await fs.lstat(this.root)).isSymbolicLink())
      throw new McError("Sunucu kök klasörü sembolik bağlantı olamaz.");
    const root = await fs.realpath(this.root);
    const target = path.resolve(root, relative);
    if (!target.startsWith(root + path.sep))
      throw new McError("Geçersiz dosya yolu.");
    // Reject symlinks in every component, including links that point back inside the root.
    let cursor = root;
    for (const piece of relative.split("/")) {
      cursor = path.join(cursor, piece);
      const s = await fs.lstat(cursor);
      if (s.isSymbolicLink())
        throw new McError("Sembolik bağlantılara erişim kapalı.");
    }
    return target;
  }
  async props() {
    return properties(
      await fs.readFile(await this.safe("server.properties"), "utf8"),
    );
  }
  async command(command: string) {
    if (
      typeof command !== "string" ||
      !command.trim() ||
      Buffer.byteLength(command) > 1400 ||
      /[\r\n\x00]/.test(command)
    )
      throw new McError("Tek satırlık, en fazla 1400 bayt komut girin.");
    const p = await this.props();
    if (
      p["enable-rcon"] !== "true" ||
      !(process.env.MC_RCON_PASSWORD || p["rcon.password"])
    )
      throw new McError(
        "RCON etkin değil. Bağlantı bölümündeki kurulum adımlarını uygulayın.",
        503,
      );
    const port = Number(p["rcon.port"] || 25575);
    if (!Number.isInteger(port) || port < 1 || port > 65535)
      throw new McError("Geçersiz RCON portu.", 503);
    return rcon(
      port,
      process.env.MC_RCON_PASSWORD || p["rcon.password"],
      command.trim().replace(/^\//, ""),
    );
  }
  async system() {
    const { stdout } = await exec("systemctl", [
      "show",
      this.unit,
      "--no-pager",
      "--property=LoadState,ActiveState,SubState,MemoryCurrent,MemoryMax,MainPID,ActiveEnterTimestamp,CPUUsageNSec",
    ]);
    return properties(stdout);
  }
  async status() {
    const checks = await Promise.allSettled([this.system(), this.props()]);
    const sys = checks[0].status === "fulfilled" ? checks[0].value : null;
    const p = checks[1].status === "fulfilled" ? checks[1].value : null;
    let online: string[] | null = null,
      rconError: string | null = null;
    if (sys?.ActiveState === "active" && p) {
      try {
        const list = await this.command("list");
        const match = list.match(/:\s*(.*)$/s);
        online = match?.[1].trim()
          ? match[1]
              .split(",")
              .map((n) => n.trim())
              .filter(Boolean)
          : [];
      } catch (e: any) {
        rconError = e.message;
      }
    }
    const finite = (v: string | undefined) =>
      v && /^\d+$/.test(v) && Number(v) < Number.MAX_SAFE_INTEGER
        ? Number(v)
        : null;
    return {
      name: "KapsCraft",
      address: process.env.MC_PUBLIC_ADDRESS || "kapsapp.online",
      service: this.unit,
      state: sys?.LoadState === "loaded" ? sys.ActiveState : "unavailable",
      substate: sys?.SubState,
      memory: finite(sys?.MemoryCurrent),
      memoryMax: finite(sys?.MemoryMax),
      startedAt: sys?.ActiveEnterTimestamp || null,
      maxPlayers: p ? Number(p["max-players"] || 20) : null,
      online,
      busy: this.busy,
      rcon: {
        configured:
          p?.["enable-rcon"] === "true" &&
          Boolean(process.env.MC_RCON_PASSWORD || p?.["rcon.password"]),
        ready: online !== null,
        error: rconError,
      },
      checks: { service: sys?.LoadState === "loaded", directory: Boolean(p) },
      time: new Date().toISOString(),
    };
  }
  async exclusive<T>(label: string, fn: () => Promise<T>): Promise<T> {
    if (this.busy) throw new McError(`Devam eden işlem: ${this.busy}`, 409);
    this.busy = label;
    try {
      return await fn();
    } finally {
      this.busy = null;
    }
  }
  async power(action: string) {
    if (!["start", "stop", "restart"].includes(action))
      throw new McError("Geçersiz güç işlemi.");
    return this.exclusive(action, async () => {
      // systemd queues the job, and status polling tracks completion without HTTP timeouts.
      await exec(
        "systemctl",
        ["--no-ask-password", "--no-block", action, this.unit],
        { timeout: 10000 },
      );
      return {
        message: "İşlem servise iletildi. Durum otomatik güncellenecek.",
      };
    });
  }
  async stopped() {
    const sys = await this.system();
    if (
      sys.LoadState !== "loaded" ||
      !["inactive", "failed"].includes(sys.ActiveState)
    )
      throw new McError(
        "Bu işlem için sunucuyu durdurun ve tamamen kapanmasını bekleyin.",
        409,
      );
  }
  async audit(actor: string, action: string, detail: string) {
    await fs.mkdir(this.storage, { recursive: true, mode: 0o700 });
    const filename = path.join(this.storage, "audit.jsonl");
    try {
      if ((await fs.stat(filename)).size > 2 * 1024 * 1024)
        await fs.rename(filename, filename + ".previous");
    } catch (e: any) {
      if (e.code !== "ENOENT") throw e;
    }
    await fs.appendFile(
      filename,
      JSON.stringify({
        actor,
        action,
        detail: detail.slice(0, 200),
        time: new Date().toISOString(),
      }) + "\n",
      { mode: 0o600 },
    );
  }
  async history() {
    try {
      return (await fs.readFile(path.join(this.storage, "audit.jsonl"), "utf8"))
        .trim()
        .split("\n")
        .slice(-100)
        .map((l) => JSON.parse(l))
        .reverse();
    } catch (e: any) {
      if (e.code === "ENOENT") return [];
      throw e;
    }
  }
  async logs() {
    const file = await fs.open(await this.safe("logs/latest.log"), "r");
    try {
      const size = (await file.stat()).size;
      const buffer = Buffer.alloc(Math.min(size, 128 * 1024));
      await file.read(
        buffer,
        0,
        buffer.length,
        Math.max(0, size - buffer.length),
      );
      return buffer
        .toString("utf8")
        .split("\n")
        .slice(-300)
        .join("\n")
        .replace(/§[0-9a-fk-or]/gi, "");
    } finally {
      await file.close();
    }
  }
  async settings() {
    const raw = await fs.readFile(await this.safe("server.properties"), "utf8");
    const all = properties(raw);
    return {
      schema: settingsSchema,
      values: Object.fromEntries(
        Object.keys(settingsSchema).map((k) => [k, all[k] ?? ""]),
      ),
      revision: revision(raw),
    };
  }
  async saveSettings(patch: Record<string, unknown>, expected: string) {
    return this.exclusive("Ayarlar kaydediliyor", async () => {
      await this.stopped();
      const file = await this.safe("server.properties"),
        raw = await fs.readFile(file, "utf8");
      if (expected !== revision(raw))
        throw new McError("Ayarlar değişmiş. Yenileyip tekrar deneyin.", 409);
      const next = patchProperties(raw, patch);
      await this.atomic(file, next);
      return { message: "Ayarlar kaydedildi. Sonraki başlatmada uygulanacak." };
    });
  }
  async atomic(file: string, contents: string) {
    const stat = await fs.stat(file),
      temp = file + "." + randomUUID() + ".tmp";
    try {
      await fs.copyFile(file, file + ".panel.bak");
      await fs.writeFile(temp, contents, { mode: stat.mode });
      await fs.chown(temp, stat.uid, stat.gid);
      await fs.rename(temp, file);
    } finally {
      await fs.rm(temp, { force: true });
    }
  }
  async players() {
    const read = async (file: string) => {
      try {
        return JSON.parse(await fs.readFile(await this.safe(file), "utf8"));
      } catch (e: any) {
        if (e.code === "ENOENT") return [];
        throw e;
      }
    };
    const [whitelist, ops, banned, known] = await Promise.all(
      [
        "whitelist.json",
        "ops.json",
        "banned-players.json",
        "usercache.json",
      ].map(read),
    );
    return { whitelist, ops, banned, known };
  }
  async playerAction(action: string, name: string) {
    if (typeof name !== "string" || !/^[a-zA-Z0-9_]{1,16}$/.test(name))
      throw new McError("Geçerli bir Minecraft oyuncu adı yazın.");
    const commands: Record<string, string> = {
      kick: "kick",
      ban: "ban",
      pardon: "pardon",
      op: "op",
      deop: "deop",
      whitelistAdd: "whitelist add",
      whitelistRemove: "whitelist remove",
    };
    if (!commands[action]) throw new McError("Geçersiz oyuncu işlemi.");
    return { output: await this.command(`${commands[action]} ${name}`) };
  }
  async files() {
    const files = await Promise.all(
      editableFiles.map(async (name) => {
        try {
          const s = await fs.stat(await this.safe(name));
          return { name, size: s.size };
        } catch {
          return null;
        }
      }),
    );
    return files.filter(Boolean);
  }
  async file(name: string) {
    if (!editableFiles.includes(name))
      throw new McError("Bu dosya düzenlemeye açık değil.");
    const filename = await this.safe(name);
    if ((await fs.stat(filename)).size > 256 * 1024)
      throw new McError("Dosya düzenlemek için çok büyük.");
    const content = await fs.readFile(filename, "utf8");
    return { name, content, revision: revision(content) };
  }
  async saveFile(name: string, content: string, expected: string) {
    if (
      typeof content !== "string" ||
      Buffer.byteLength(content) > 256 * 1024 ||
      content.includes("\0")
    )
      throw new McError("Geçersiz dosya içeriği.");
    return this.exclusive("Dosya kaydediliyor", async () => {
      await this.stopped();
      const old = await this.file(name);
      if (old.revision !== expected)
        throw new McError("Dosya değişmiş. Yeniden açın.", 409);
      await this.atomic(await this.safe(name), content);
      return {
        message: "Dosya kaydedildi. Önceki sürüm .panel.bak olarak saklandı.",
      };
    });
  }
  async worlds() {
    const p = await this.props();
    const root = await fs.realpath(this.root);
    const entries = await fs.readdir(root, { withFileTypes: true });
    const found = await Promise.all(
      entries
        .filter((e) => e.isDirectory())
        .map(async (e) => {
          try {
            const directory = await this.safe(e.name);
            const children = await fs.readdir(directory);
            if (
              !children.includes("level.dat") &&
              !children.includes("DIM-1") &&
              !children.includes("DIM1")
            )
              return null;
            const stat = await fs.stat(directory);
            return {
              name: e.name,
              active: e.name === (p["level-name"] || "world"),
              modifiedAt: stat.mtime.toISOString(),
              dimensions: children.filter((n) =>
                ["DIM-1", "DIM1", "region", "dimensions"].includes(n),
              ),
            };
          } catch {
            return null;
          }
        }),
    );
    return {
      worlds: found.filter(Boolean),
      levelType: p["level-type"] || "minecraft:normal",
      current: p["level-name"] || "world",
    };
  }

  async serverIcon() {
    try { const file = await this.safe('server-icon.png'); const stat = await fs.stat(file); if (stat.size > 512*1024) throw new McError('Görsel çok büyük.'); return await fs.readFile(file); }
    catch (error: any) { if(error.code === 'ENOENT') return null; throw error; }
  }
  async saveServerIcon(data: Buffer) {
    await validateServerIcon(data);
    return this.exclusive('Sunucu görseli kaydediliyor', async () => {
      await this.safe('server.properties');
      const previous = await this.serverIcon();
      if(previous) {await fs.mkdir(path.join(this.storage,'icons'),{recursive:true,mode:0o700});await fs.writeFile(path.join(this.storage,'icons',Date.now()+'-'+randomUUID()+'.png'),previous,{mode:0o600});}
      const file=path.join(this.root,'server-icon.png'),temp=file+'.'+randomUUID()+'.tmp';
      try { await fs.writeFile(temp,data,{flag:'wx',mode:0o644});await fs.rename(temp,file); }
      finally {await fs.rm(temp,{force:true});}
      return {message:'Sunucu görseli kaydedildi. Minecraft sunucu listesine uygulanması için sunucuyu yeniden başlatın.'};
    });
  }
  async stopForWorldImport() {
    const state=await this.system();
    if(state.LoadState!=='loaded') throw new McError('Minecraft servisi kullanılamıyor.',503);
    if(state.ActiveState==='active') {
      await this.command('save-all flush').catch(()=>{});
      await exec('systemctl',['--no-ask-password','--no-block','stop',this.unit],{timeout:10000});
      const deadline=Date.now()+120000;
      while(Date.now()<deadline){const s=await this.system();if(['inactive','failed'].includes(s.ActiveState))return;await new Promise(r=>setTimeout(r,500));}
      throw new McError('Sunucu kapanmadı. Dünya dosyaları değiştirilmedi.',409);
    }
    await this.stopped();
  }
  async importWorld(archive: string) {
    return this.exclusive('Dünya değiştiriliyor',async()=>{
      const props=await this.props(),name=props['level-name']||'world';
      if(!/^[a-zA-Z0-9][a-zA-Z0-9 _.-]{0,79}$/.test(name)||name.includes('..'))throw new McError('Aktif dünya adı tek bir güvenli klasör adı olmalı.');
      const root=await fs.realpath(this.root),stage=path.join(root,'.panel-world-stage-'+randomUUID()),previous=path.join(root,'.panel-world-previous-'+randomUUID());
      const rootStat=await fs.stat(root);
      const active=await this.safe(name).catch((error:any)=>{if(error.code==='ENOENT')return null;throw error;});
      const owner=active?await fs.stat(active):rootStat;
      await fs.mkdir(stage,{mode:0o700});
      try {
        this.busy='Dünya ZIP dosyası doğrulanıyor';
        const info=await prepareWorldArchive(archive,stage,owner.uid,owner.gid,owner.mode);
        this.busy='Minecraft güvenli biçimde kapatılıyor';
        await this.stopForWorldImport(); await this.stopped();
        this.busy='Mevcut sunucunun tam yedeği alınıyor';
        const backup=await this.makeBackup();
        this.busy='Yeni dünya yerleştiriliyor';
        await fs.mkdir(previous,{mode:0o700});
        const moved:{from:string;to:string}[]=[],installed:{from:string;to:string}[]=[];
        try {
          await this.stopped();
          for(const suffix of ['', '_nether','_the_end']) {
            const folder=name+suffix;
            const old=await this.safe(folder).catch((error:any)=>{if(error.code==='ENOENT')return null;throw error;});
            if(old){const to=path.join(previous,folder);await fs.rename(old,to);moved.push({from:old,to});}
          }
          for(const [kind,suffix] of [['overworld',''],['nether','_nether'],['end','_the_end']]) {
            if(!info.dimensions.includes(kind))continue;
            const from=path.join(stage,kind),to=path.join(root,name+suffix);await fs.rename(from,to);installed.push({from,to});
          }
        } catch(error) {
          // Keep recovery copies if rollback itself cannot complete; never delete originals.
          for(const item of installed.reverse())await fs.rename(item.to,item.from);
          for(const item of moved.reverse())await fs.rename(item.to,item.from);
          throw error;
        }
        return {message:`Dünya değiştirildi. Güvenlik yedeği: ${backup.name}. Sunucu güvenli biçimde kapalı bırakıldı; uyumlu sürümü doğrulayıp Başlat'a basın.`,backup:backup.name,files:info.files};
      } finally {
        // Only extraction leftovers are disposable; the previous worlds and full backup are kept.
        await fs.rm(stage,{recursive:true,force:true});
      }
    });
  }

  async plugins() {
    let dir: string;
    try {
      dir = await this.safe("plugins");
    } catch (e: any) {
      if (e.code === "ENOENT") return [];
      throw e;
    }
    const entries = await fs.readdir(dir, { withFileTypes: true });
    return Promise.all(
      entries
        .filter((e) => e.isFile() && /\.jar(\.disabled)?$/.test(e.name))
        .map(async (e) => ({
          name: e.name,
          enabled: e.name.endsWith(".jar"),
          size: (await fs.stat(await this.safe(`plugins/${e.name}`))).size,
        })),
    );
  }
  async togglePlugin(name: string) {
    return this.exclusive("Eklenti değiştiriliyor", async () => {
      await this.stopped();
      if (
        typeof name !== "string" ||
        name.includes("/") ||
        name.includes("\\") ||
        !/\.jar(\.disabled)?$/.test(name)
      )
        throw new McError("Geçersiz eklenti.");
      const from = await this.safe(`plugins/${name}`);
      const to = name.endsWith(".disabled")
        ? from.slice(0, -9)
        : from + ".disabled";
      // link is an atomic no-overwrite move for files on the same filesystem.
      await fs.link(from, to);
      await fs.unlink(from);
      return { message: "Eklenti sonraki başlatma için güncellendi." };
    });
  }
  async backups() {
    await fs.mkdir(path.join(this.storage, "backups"), {
      recursive: true,
      mode: 0o700,
    });
    const entries = await fs.readdir(path.join(this.storage, "backups"), {
      withFileTypes: true,
    });
    return (
      await Promise.all(
        entries
          .filter((e) => e.isFile() && backupPattern.test(e.name))
          .map(async (e) => {
            const s = await fs.stat(path.join(this.storage, "backups", e.name));
            return {
              name: e.name,
              size: s.size,
              createdAt: s.mtime.toISOString(),
            };
          }),
      )
    ).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async backupPath(name: string) {
    if (typeof name !== "string" || !backupPattern.test(name))
      throw new McError("Geçersiz yedek adı.");
    const filename = path.join(this.storage, "backups", name);
    const s = await fs.lstat(filename);
    if (!s.isFile() || s.isSymbolicLink()) throw new McError("Geçersiz yedek.");
    return filename;
  }
  async createBackup() {
    return this.exclusive("Yedek oluşturuluyor", () => this.makeBackup());
  }
  async makeBackup() {
    // Cold snapshots avoid save-off failure, partial region files, and plugins mutating data.
    await this.stopped();
    await this.backups();
    if ((await fs.lstat(this.root)).isSymbolicLink())
      throw new McError("Sunucu kök klasörü sembolik bağlantı olamaz.");
    const root = await fs.realpath(this.root);
    const free = await fs.statfs(this.storage);
    const { stdout } = await exec("du", ["-sk", "--exclude=.panel-world-*", "--", root], {
      timeout: 30000,
    });
    const required = Number(stdout.split(/\s/)[0]) * 1024;
    if (free.bavail * free.bsize < required + 256 * 1024 * 1024)
      throw new McError("Yedek için yeterli boş alan yok.", 507);
    const name = `kapscraft-${new Date().toISOString().replace(/[:.]/g, "_")}-${randomUUID().slice(0, 8)}.tar.gz`;
    const target = path.join(this.storage, "backups", name);
    try {
      await exec(
        "tar",
        [
          "-czf",
          target + ".partial",
          "-C",
          root,
          "--exclude=./logs",
          "--exclude=./cache",
          "--exclude=./.git",
          "--exclude=./.panel-world-*",
          ".",
        ],
        { timeout: 10 * 60 * 1000, maxBuffer: 1024 * 1024 },
      );
      await fs.chmod(target + ".partial", 0o600);
      await fs.rename(target + ".partial", target);
    } catch (e) {
      await fs.rm(target + ".partial", { force: true });
      throw e;
    }
    return { message: "Tam sunucu yedeği oluşturuldu.", name };
  }
  async restore(name: string) {
    return this.exclusive("Yedek geri yükleniyor", async () => {
      await this.stopped();
      const archive = await this.backupPath(name);
      // Validate member paths before extraction. Only locally generated archives can be selected.
      const { stdout } = await exec("tar", ["-tzf", archive], {
        timeout: 60000,
        maxBuffer: 16 * 1024 * 1024,
      });
      if (
        stdout
          .split("\n")
          .some((s) => s.startsWith("/") || s.split("/").includes(".."))
      )
        throw new McError("Güvensiz yedek içeriği.");
      // Backup the current tree before replacing it; restore into staging then swap directories.
      const safety = await this.makeBackup();
      const stage = this.root + ".restore-" + randomUUID();
      const previous = this.root + ".previous-" + randomUUID();
      await fs.mkdir(stage);
      try {
        await exec(
          "tar",
          [
            "-xzf",
            archive,
            "-C",
            stage,
            ...(process.getuid?.() === 0 ? [] : ["--no-same-owner"]),
          ],
          { timeout: 10 * 60 * 1000 },
        );
        const original = await fs.stat(this.root);
        await fs.chmod(stage, original.mode);
        await fs.chown(stage, original.uid, original.gid);
        await fs.rename(this.root, previous);
        try {
          await fs.rename(stage, this.root);
        } catch (e) {
          await fs.rename(previous, this.root);
          throw e;
        }
        // Preserve previous tree for manual recovery; no destructive automatic cleanup.
        return {
          message: `Yedek geri yüklendi. Önceki durum ayrıca ${safety.name} olarak saklandı.`,
        };
      } finally {
        await fs.rm(stage, { recursive: true, force: true });
      }
    });
  }
}
