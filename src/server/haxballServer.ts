import { performance } from "node:perf_hooks";
import { snapshotInterval, criticalEvents } from "../games/haxball/network.js";
import crypto from "crypto";
import { Server, Socket } from "socket.io";
import { FIXED_DT, HaxBallSimulation } from "../games/haxball/physics";
import { createDefaultSettings, isValidHexColor, sanitizeSettings } from "../games/haxball/stadiums";
import {
  HaxChatMessage,
  HaxMatchSettings,
  HaxRoomState,
  HaxRoomSummary,
  HaxSimEvent,
  TeamId,
} from "../games/haxball/types";

interface HaxUserAuth {
  id: number | string;
  username: string;
}

interface HaxServerRoom {
  roomCode: string;
  name: string;
  maxPlayers: number;
  passwordHash: string | null;
  passwordSalt: string | null;
  hostSocketId: string;
  hostUserId: number;
  sim: HaxBallSimulation;
  chat: HaxChatMessage[];
  loopTimer: NodeJS.Timeout | null;
  lastTickMs: number;
  accumulator: number;
  broadcastCounter: number;
  lastBroadcastMs?: number;
  pendingEvents?: HaxSimEvent[];
  createdAt: number;
}

function hashRoomPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 32).toString("hex");
}

function verifyRoomPassword(password: string, salt: string, expectedHash: string): boolean {
  try {
    const derived = Buffer.from(hashRoomPassword(password, salt), "hex");
    const target = Buffer.from(expectedHash, "hex");
    if (derived.length !== target.length) return false;
    return crypto.timingSafeEqual(derived, target);
  } catch {
    return false;
  }
}

function cleanAvatar(raw: unknown): string {
  if (typeof raw !== "string") return "";
  // Keep up to 2 visible code points (supports 2-digit numbers or 1-2 letters/emoji)
  const trimmed = raw.trim();
  return Array.from(trimmed).slice(0, 2).join("");
}

function generateRoomCode(existing: Set<string>): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = "HB";
    for (let i = 0; i < 4; i++) {
      code += chars[crypto.randomInt(0, chars.length)];
    }
    if (!existing.has(code)) return code;
  }
  return `HB${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

export class HaxBallServerManager {
  private io: Server;
  private rooms = new Map<string, HaxServerRoom>();
  private socketToRoom = new Map<string, string>();
  private inputAt = new Map<string,number>();
  private lastChatMs = new Map<string, number>();

  constructor(io: Server) {
    this.io = io;
  }

  private isSuperAdmin(username: string): boolean {
    return String(username || "").trim().toLowerCase() === "emirgan";
  }

  private hasRoomControl(room: HaxServerRoom, socketId: string, username: string): boolean {
    if (room.hostSocketId === socketId) return true;
    const player = room.sim.players.get(socketId);
    if (player?.isAdmin || player?.isHost) return true;
    return this.isSuperAdmin(username);
  }

  public getRoomSummaries(): HaxRoomSummary[] {
    const list: HaxRoomSummary[] = [];
    for (const room of this.rooms.values()) {
      const humans = Array.from(room.sim.players.values()).filter((p) => !p.isBot);
      const host = room.sim.players.get(room.hostSocketId) || humans[0];
      list.push({
        roomCode: room.roomCode,
        name: room.name,
        hostUsername: host?.username || "Sunucu",
        stadium: room.sim.settings.stadium,
        pitchTheme: room.sim.settings.pitchTheme,
        scoreLimit: room.sim.settings.scoreLimit,
        timeLimit: room.sim.settings.timeLimit,
        playerCount: humans.length,
        maxPlayers: room.maxPlayers,
        hasPassword: Boolean(room.passwordHash),
        phase: room.sim.phase,
        scoreRed: room.sim.scoreRed,
        scoreBlue: room.sim.scoreBlue,
        botCount: room.sim.settings.botCount,
        botDifficulty: room.sim.settings.botDifficulty,
      });
    }
    return list.sort((a, b) => b.playerCount - a.playerCount);
  }

  public getUnifiedTables(): Array<{
    id: string;
    gameType: string;
    title: string;
    hostName: string;
    playersCount: number;
    maxPlayers: number;
    status: string;
    hasPassword: boolean;
  }> {
    return this.getRoomSummaries().map((r) => ({
      id: r.roomCode,
      gameType: "haxball",
      title: r.name,
      hostName: r.hostUsername,
      playersCount: r.playerCount,
      maxPlayers: r.maxPlayers,
      status: r.phase === "lobby" ? "waiting" : "playing",
      hasPassword: r.hasPassword,
    }));
  }

  private buildRoomState(room: HaxServerRoom): HaxRoomState {
    return {
      roomCode: room.roomCode,
      name: room.name,
      maxPlayers: room.maxPlayers,
      hasPassword: Boolean(room.passwordHash),
      hostSocketId: room.hostSocketId,
      hostUserId: room.hostUserId,
      settings: room.sim.settings,
      snapshot: room.sim.getSnapshot(),
      chat: room.chat.slice(-40),
    };
  }

  private broadcastRoomList(): void {
    this.io.emit("haxball:rooms_list", this.getRoomSummaries());
  }

  private broadcastRoomState(room: HaxServerRoom): void {
    this.io.to(`haxball:${room.roomCode}`).emit("haxball:room_state", this.buildRoomState(room));
  }

  private pushSystemChat(room: HaxServerRoom, text: string): void {
    const msg: HaxChatMessage = {
      id: `sys_${Date.now()}_${crypto.randomInt(1000, 9999)}`,
      senderId: "system",
      senderName: "Sistem",
      senderTeam: "system",
      text,
      timestamp: Date.now(),
    };
    room.chat.push(msg);
    if (room.chat.length > 60) room.chat.shift();
    this.io.to(`haxball:${room.roomCode}`).emit("haxball:chat_message", msg);
  }

  private ensureRoomLoop(room: HaxServerRoom): void {
    if (room.loopTimer) return;
    room.lastTickMs = performance.now();
    room.accumulator = 0;
    room.broadcastCounter = 0;
    room.lastBroadcastMs=0;room.pendingEvents=[];

    room.loopTimer = setInterval(() => {
      if (!this.rooms.has(room.roomCode)) {
        this.stopRoomLoop(room);
        return;
      }
      if (room.sim.phase === "lobby" || room.sim.phase === "match_over") {
        this.stopRoomLoop(room);
        return;
      }

      const now = performance.now();
      const dt = Math.min(0.12, Math.max(0, (now - room.lastTickMs) / 1000));
      room.lastTickMs = now;
      room.accumulator = Math.min(.12,room.accumulator+dt);
      // Release stale movement if a client backgrounds or loses its connection.
      for(const p of room.sim.players.values()){
        const at=this.inputAt.get(p.id);
        if(!p.isBot&&at!==undefined&&now-at>1400){
          room.sim.setInput(p.id,{up:false,down:false,left:false,right:false,kick:false});
          this.inputAt.delete(p.id);
        }
      }

      let steps = 0;
      const allEvents: HaxSimEvent[] = [];
      while (room.accumulator >= FIXED_DT && steps < 6) {
        const evs = room.sim.step();
        if (evs.length) allEvents.push(...evs);
        room.accumulator -= FIXED_DT;
        steps++;
      }

      room.pendingEvents!.push(...allEvents);
      // Keep critical transitions reliable; movement and cosmetic events use disposable packets
      // so a blocked client does not accumulate a queue of obsolete physics frames.
      const important=criticalEvents(allEvents);
      const interval=snapshotInterval(room.sim.players.size);
      if(important||now-(room.lastBroadcastMs||0)>=interval){
        room.lastBroadcastMs=important||!room.lastBroadcastMs||now-room.lastBroadcastMs>interval*2?now:room.lastBroadcastMs+interval;
        const channel=this.io.to(`haxball:${room.roomCode}`);
        const payload={snapshot:room.sim.getSnapshot(),events:room.pendingEvents!.splice(0)};
        if(important)channel.emit("haxball:tick",payload);
        else channel.volatile.emit("haxball:tick",payload);
      }

      if (allEvents.some((e) => e.type === "goal" || e.type === "match_over")) {
        this.broadcastRoomList();
      }
      if ((room.sim.phase as string) === "match_over") {
        this.broadcastRoomState(room);
        this.stopRoomLoop(room);
      }
    }, 16);
  }

  private stopRoomLoop(room: HaxServerRoom): void {
    if (room.loopTimer) {
      clearInterval(room.loopTimer);
      room.loopTimer = null;
    }
  }

  public createRoomDirect(
    socketId: string,
    user: HaxUserAuth,
    payload: {
      name?: string;
      password?: string;
      maxPlayers?: number;
      avatar?: string;
      settings?: Partial<HaxMatchSettings>;
    },
  ): { success: boolean; room?: HaxRoomState; error?: string } {
    const existingCode = this.socketToRoom.get(socketId);
    if (existingCode) {
      this.leaveRoomDirect(socketId);
    }

    const rawName = typeof payload?.name === "string" ? payload.name.trim() : "";
    const name = (rawName || `${user.username} Masası`).slice(0, 36);
    const maxPlayers = Math.max(2, Math.min(16, Math.round(Number(payload?.maxPlayers) || 8)));
    const rawPass = typeof payload?.password === "string" ? payload.password.trim() : "";
    if (rawPass.length > 40) {
      return { success: false, error: "Oda şifresi en fazla 40 karakter olabilir." };
    }

    const salt = rawPass ? crypto.randomBytes(16).toString("hex") : null;
    const passwordHash = rawPass && salt ? hashRoomPassword(rawPass, salt) : null;

    const settings = sanitizeSettings(payload?.settings, createDefaultSettings());
    const sim = new HaxBallSimulation(settings);
    const userIdNum = Number(user.id) || 0;
    const roomCode = generateRoomCode(new Set(this.rooms.keys()));

    sim.addPlayer({
      id: socketId,
      userId: userIdNum,
      username: user.username,
      avatar: cleanAvatar(payload?.avatar) || user.username.slice(0, 2).toUpperCase(),
      team: "red",
      isBot: false,
      isHost: true,
      isAdmin: true,
    });
    sim.syncBots();

    const room: HaxServerRoom = {
      roomCode,
      name,
      maxPlayers,
      passwordHash,
      passwordSalt: salt,
      hostSocketId: socketId,
      hostUserId: userIdNum,
      sim,
      chat: [],
      loopTimer: null,
      lastTickMs: Date.now(),
      accumulator: 0,
      broadcastCounter: 0,
      createdAt: Date.now(),
    };

    this.rooms.set(roomCode, room);
    this.socketToRoom.set(socketId, roomCode);
    this.pushSystemChat(room, `${user.username} odayı kurdu (${roomCode}).`);
    this.broadcastRoomList();

    return { success: true, room: this.buildRoomState(room) };
  }

  public joinRoomDirect(
    socketId: string,
    user: HaxUserAuth,
    payload: { roomCode?: string; password?: string; avatar?: string },
  ): { success: boolean; room?: HaxRoomState; error?: string } {
    const code = String(payload?.roomCode || "").trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      return { success: false, error: "Oda bulunamadı. Oda kodunu kontrol et." };
    }

    // Already in this room
    if (room.sim.players.has(socketId)) {
      return { success: true, room: this.buildRoomState(room) };
    }

    const existingCode = this.socketToRoom.get(socketId);
    if (existingCode && existingCode !== code) {
      this.leaveRoomDirect(socketId);
    }

    const humanCount = Array.from(room.sim.players.values()).filter((p) => !p.isBot).length;
    if (humanCount >= room.maxPlayers) {
      return { success: false, error: "Bu oda dolu." };
    }

    if (room.passwordHash && room.passwordSalt) {
      const supplied = typeof payload?.password === "string" ? payload.password.trim() : "";
      if (!supplied || !verifyRoomPassword(supplied, room.passwordSalt, room.passwordHash)) {
        return { success: false, error: "Oda şifresi hatalı." };
      }
    }

    // Auto-place into smaller team during lobby if unlocked, otherwise spectator
    let initialTeam: TeamId = "spectator";
    if (room.sim.phase === "lobby" && !room.sim.settings.teamsLocked) {
      let redHumans = 0;
      let blueHumans = 0;
      for (const p of room.sim.players.values()) {
        if (p.isBot) continue;
        if (p.team === "red") redHumans++;
        else if (p.team === "blue") blueHumans++;
      }
      initialTeam = redHumans <= blueHumans ? "red" : "blue";
    }

    const userIdNum = Number(user.id) || 0;
    room.sim.addPlayer({
      id: socketId,
      userId: userIdNum,
      username: user.username,
      avatar: cleanAvatar(payload?.avatar) || user.username.slice(0, 2).toUpperCase(),
      team: initialTeam,
      isBot: false,
      isHost: false,
      isAdmin: this.isSuperAdmin(user.username),
    });

    if (room.sim.phase === "lobby") {
      room.sim.syncBots();
    }

    this.socketToRoom.set(socketId, code);
    this.pushSystemChat(room, `${user.username} odaya katıldı.`);
    this.broadcastRoomState(room);
    this.broadcastRoomList();

    return { success: true, room: this.buildRoomState(room) };
  }

  public leaveRoomDirect(socketId: string): { roomCode?: string } {
    this.inputAt.delete(socketId);
    const code = this.socketToRoom.get(socketId);
    if (!code) return {};
    this.socketToRoom.delete(socketId);
    this.lastChatMs.delete(socketId);

    const room = this.rooms.get(code);
    if (!room) return { roomCode: code };

    const leaving = room.sim.players.get(socketId);
    room.sim.removePlayer(socketId);

    const remainingHumans = Array.from(room.sim.players.values()).filter((p) => !p.isBot);
    if (remainingHumans.length === 0) {
      this.stopRoomLoop(room);
      this.rooms.delete(code);
      this.broadcastRoomList();
      return { roomCode: code };
    }

    if (room.hostSocketId === socketId) {
      const nextHost = remainingHumans[0];
      room.hostSocketId = nextHost.id;
      room.hostUserId = nextHost.userId;
      nextHost.isHost = true;
      nextHost.isAdmin = true;
      this.pushSystemChat(room, `Oda sahipliği ${nextHost.username} oyuncusuna geçti.`);
    } else if (leaving) {
      this.pushSystemChat(room, `${leaving.username} odadan ayrıldı.`);
    }

    this.broadcastRoomState(room);
    this.broadcastRoomList();
    return { roomCode: code };
  }

  public moveTeamDirect(
    requesterSocketId: string,
    requesterUsername: string,
    targetPlayerId: string,
    team: TeamId,
  ): { success: boolean; error?: string; room?: HaxRoomState } {
    if (team !== "red" && team !== "blue" && team !== "spectator") {
      return { success: false, error: "Geçersiz takım." };
    }
    const code = this.socketToRoom.get(requesterSocketId);
    if (!code) return { success: false, error: "Aktif bir odada değilsin." };
    const room = this.rooms.get(code);
    if (!room) return { success: false, error: "Oda bulunamadı." };

    const isSelf = targetPlayerId === requesterSocketId;
    const isAdmin = this.hasRoomControl(room, requesterSocketId, requesterUsername);

    if (!isAdmin) {
      if (!isSelf) {
        return { success: false, error: "Diğer oyuncuları yalnızca oda sahibi veya yönetici taşıyabilir." };
      }
      if (room.sim.settings.teamsLocked) {
        return { success: false, error: "Takımlar oda sahibi tarafından kilitli." };
      }
    }

    if (!room.sim.players.has(targetPlayerId)) {
      return { success: false, error: "Oyuncu bulunamadı." };
    }

    room.sim.setPlayerTeam(targetPlayerId, team);
    this.broadcastRoomState(room);
    return { success: true, room: this.buildRoomState(room) };
  }

  public updateSettingsDirect(
    requesterSocketId: string,
    requesterUsername: string,
    patch: Partial<HaxMatchSettings>,
  ): { success: boolean; error?: string; room?: HaxRoomState } {
    const code = this.socketToRoom.get(requesterSocketId);
    if (!code) return { success: false, error: "Aktif bir odada değilsin." };
    const room = this.rooms.get(code);
    if (!room) return { success: false, error: "Oda bulunamadı." };
    if (!this.hasRoomControl(room, requesterSocketId, requesterUsername)) {
      return { success: false, error: "Ayarları yalnızca oda sahibi veya yönetici değiştirebilir." };
    }

    const prevBotCount = room.sim.settings.botCount;
    const next = sanitizeSettings(patch, room.sim.settings);
    room.sim.applySettings(next);
    if (next.botCount !== prevBotCount) {
      room.sim.syncBots();
    }
    this.broadcastRoomState(room);
    this.broadcastRoomList();
    return { success: true, room: this.buildRoomState(room) };
  }

  public startMatchDirect(
    requesterSocketId: string,
    requesterUsername: string,
  ): { success: boolean; error?: string; room?: HaxRoomState } {
    const code = this.socketToRoom.get(requesterSocketId);
    if (!code) return { success: false, error: "Aktif bir odada değilsin." };
    const room = this.rooms.get(code);
    if (!room) return { success: false, error: "Oda bulunamadı." };
    if (!this.hasRoomControl(room, requesterSocketId, requesterUsername)) {
      return { success: false, error: "Maçı yalnızca oda sahibi veya yönetici başlatabilir." };
    }

    // Ensure bots match settings and at least 1 active player exists on field
    room.sim.syncBots();
    const onField = Array.from(room.sim.players.values()).filter((p) => p.team !== "spectator");
    if (onField.length === 0) {
      return { success: false, error: "Maçı başlatmak için sahada en az 1 oyuncu olmalı." };
    }

    const events = room.sim.startMatch();
    this.ensureRoomLoop(room);
    this.broadcastRoomState(room);
    this.io.to(`haxball:${room.roomCode}`).emit("haxball:tick", {
      snapshot: room.sim.getSnapshot(),
      events,
    });
    this.broadcastRoomList();
    return { success: true, room: this.buildRoomState(room) };
  }

  public stopMatchDirect(
    requesterSocketId: string,
    requesterUsername: string,
  ): { success: boolean; error?: string; room?: HaxRoomState } {
    const code = this.socketToRoom.get(requesterSocketId);
    if (!code) return { success: false, error: "Aktif bir odada değilsin." };
    const room = this.rooms.get(code);
    if (!room) return { success: false, error: "Oda bulunamadı." };
    if (!this.hasRoomControl(room, requesterSocketId, requesterUsername)) {
      return { success: false, error: "Maçı yalnızca oda sahibi veya yönetici durdurabilir." };
    }
    this.stopRoomLoop(room);
    room.sim.stopMatch();
    this.broadcastRoomState(room);
    this.broadcastRoomList();
    return { success: true, room: this.buildRoomState(room) };
  }

  public pauseMatchDirect(
    requesterSocketId: string,
    requesterUsername: string,
    paused: boolean,
  ): { success: boolean; error?: string; room?: HaxRoomState } {
    const code = this.socketToRoom.get(requesterSocketId);
    if (!code) return { success: false, error: "Aktif bir odada değilsin." };
    const room = this.rooms.get(code);
    if (!room) return { success: false, error: "Oda bulunamadı." };
    if (!this.hasRoomControl(room, requesterSocketId, requesterUsername)) {
      return { success: false, error: "Duraklatma yetkisi oda sahibine aittir." };
    }
    room.sim.setPaused(Boolean(paused));
    this.broadcastRoomState(room);
    return { success: true, room: this.buildRoomState(room) };
  }

  public shuffleTeamsDirect(
    requesterSocketId: string,
    requesterUsername: string,
  ): { success: boolean; error?: string; room?: HaxRoomState } {
    const code = this.socketToRoom.get(requesterSocketId);
    if (!code) return { success: false, error: "Aktif bir odada değilsin." };
    const room = this.rooms.get(code);
    if (!room) return { success: false, error: "Oda bulunamadı." };
    if (!this.hasRoomControl(room, requesterSocketId, requesterUsername)) {
      return { success: false, error: "Takımları yalnızca oda sahibi veya yönetici karıştırabilir." };
    }

    const active = Array.from(room.sim.players.values()).filter((p) => !p.isBot && p.team !== "spectator");
    const pool = active.length > 0 ? active : Array.from(room.sim.players.values()).filter((p) => !p.isBot);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    pool.forEach((p, idx) => {
      room.sim.setPlayerTeam(p.id, idx % 2 === 0 ? "red" : "blue");
    });
    room.sim.syncBots();
    this.pushSystemChat(room, "Takımlar rastgele dengelendi.");
    this.broadcastRoomState(room);
    return { success: true, room: this.buildRoomState(room) };
  }

  public handleChatDirect(
    socketId: string,
    username: string,
    rawText: unknown,
  ): { success: boolean; error?: string; message?: HaxChatMessage } {
    const code = this.socketToRoom.get(socketId);
    if (!code) return { success: false, error: "Aktif bir odada değilsin." };
    const room = this.rooms.get(code);
    if (!room) return { success: false, error: "Oda bulunamadı." };

    const now = Date.now();
    const prev = this.lastChatMs.get(socketId) || 0;
    if (now - prev < 350) {
      return { success: false, error: "Çok hızlı mesaj gönderiyorsun." };
    }
    this.lastChatMs.set(socketId, now);

    const text = typeof rawText === "string" ? rawText.trim().slice(0, 200) : "";
    if (!text) return { success: false, error: "Boş mesaj gönderilemez." };

    const player = room.sim.players.get(socketId);
    if (!player) return { success: false, error: "Oyuncu bulunamadı." };

    // Classic HaxBall slash commands
    if (text.startsWith("/avatar ")) {
      const av = cleanAvatar(text.slice(8));
      player.avatar = av;
      this.broadcastRoomState(room);
      this.pushSystemChat(room, `${player.username} avatarını "${av || "boş"}" yaptı.`);
      return { success: true };
    }
    if (text === "/clear_avatar") {
      player.avatar = "";
      this.broadcastRoomState(room);
      return { success: true };
    }
    if (text.startsWith("/colors ")) {
      if (!this.hasRoomControl(room, socketId, username)) {
        return { success: false, error: "/colors komutu yalnızca oda sahibi içindir." };
      }
      const parts = text.split(/\s+/);
      const side = parts[1]?.toLowerCase();
      const angle = Number(parts[2]);
      const textHex = parts[3]?.startsWith("#") ? parts[3] : `#${parts[3] || ""}`;
      const colors = parts
        .slice(4, 7)
        .map((c) => (c.startsWith("#") ? c : `#${c}`))
        .filter(isValidHexColor);
      if ((side === "red" || side === "blue") && Number.isFinite(angle) && isValidHexColor(textHex) && colors.length > 0) {
        const kit = { angle: ((Math.round(angle) % 360) + 360) % 360, textColor: textHex, colors };
        const patch = side === "red" ? { redKit: kit } : { blueKit: kit };
        room.sim.applySettings(sanitizeSettings(patch, room.sim.settings));
        this.broadcastRoomState(room);
        this.pushSystemChat(room, `${side === "red" ? "Kırmızı" : "Mavi"} takım forması güncellendi.`);
        return { success: true };
      }
      return { success: false, error: "Kullanım: /colors red 60 FFFFFF E56E56 [renk2] [renk3]" };
    }

    const msg: HaxChatMessage = {
      id: `msg_${now}_${crypto.randomInt(1000, 9999)}`,
      senderId: socketId,
      senderName: player.username,
      senderTeam: player.team,
      text,
      timestamp: now,
    };
    room.chat.push(msg);
    if (room.chat.length > 60) room.chat.shift();
    this.io.to(`haxball:${room.roomCode}`).emit("haxball:chat_message", msg);
    return { success: true, message: msg };
  }

  public register(socket: Socket, user: HaxUserAuth): void {
    const authUser: HaxUserAuth = {
      id: Number(user?.id) || 0,
      username: String(user?.username || "Oyuncu").slice(0, 32),
    };

    socket.on("haxball:get_rooms", (cb?: (rooms: HaxRoomSummary[]) => void) => {
      const list = this.getRoomSummaries();
      if (typeof cb === "function") cb(list);
      else socket.emit("haxball:rooms_list", list);
    });

    socket.on("haxball:create_room", (payload: any, cb?: any) => {
      const res = this.createRoomDirect(socket.id, authUser, payload || {});
      if (res.success && res.room) {
        socket.join(`haxball:${res.room.roomCode}`);
      }
      if (typeof cb === "function") cb(res);
    });

    socket.on("haxball:join_room", (payload: any, cb?: any) => {
      const res = this.joinRoomDirect(socket.id, authUser, payload || {});
      if (res.success && res.room) {
        socket.join(`haxball:${res.room.roomCode}`);
      }
      if (typeof cb === "function") cb(res);
    });

    socket.on("haxball:leave_room", (cb?: any) => {
      const { roomCode } = this.leaveRoomDirect(socket.id);
      if (roomCode) socket.leave(`haxball:${roomCode}`);
      if (typeof cb === "function") cb({ success: true });
    });

    socket.on("haxball:move_team", (payload: any, cb?: any) => {
      const targetId = typeof payload?.playerId === "string" ? payload.playerId : socket.id;
      const res = this.moveTeamDirect(socket.id, authUser.username, targetId, payload?.team);
      if (typeof cb === "function") cb(res);
    });

    socket.on("haxball:shuffle_teams", (cb?: any) => {
      const res = this.shuffleTeamsDirect(socket.id, authUser.username);
      if (typeof cb === "function") cb(res);
    });

    socket.on("haxball:reset_teams", (cb?: any) => {
      const code = this.socketToRoom.get(socket.id);
      const room = code ? this.rooms.get(code) : undefined;
      if (!room || !this.hasRoomControl(room, socket.id, authUser.username)) {
        if (typeof cb === "function") cb({ success: false, error: "Yetkisiz işlem." });
        return;
      }
      for (const p of room.sim.players.values()) {
        if (!p.isBot) room.sim.setPlayerTeam(p.id, "spectator");
      }
      this.broadcastRoomState(room);
      if (typeof cb === "function") cb({ success: true, room: this.buildRoomState(room) });
    });

    socket.on("haxball:update_settings", (payload: any, cb?: any) => {
      const res = this.updateSettingsDirect(socket.id, authUser.username, payload?.settings || payload);
      if (typeof cb === "function") cb(res);
    });

    socket.on("haxball:start_match", (cb?: any) => {
      const res = this.startMatchDirect(socket.id, authUser.username);
      if (typeof cb === "function") cb(res);
    });

    socket.on("haxball:stop_match", (cb?: any) => {
      const res = this.stopMatchDirect(socket.id, authUser.username);
      if (typeof cb === "function") cb(res);
    });

    socket.on("haxball:pause_match", (payload: any, cb?: any) => {
      const res = this.pauseMatchDirect(socket.id, authUser.username, Boolean(payload?.paused));
      if (typeof cb === "function") cb(res);
    });

    socket.on("haxball:input", (payload: any) => {
      const code = this.socketToRoom.get(socket.id);
      if (!code) return;
      const room = this.rooms.get(code);
      if (!room || !payload || typeof payload !== "object") return;
      this.inputAt.set(socket.id,performance.now());
      room.sim.setInput(socket.id, {
        up: Boolean(payload.up),
        down: Boolean(payload.down),
        left: Boolean(payload.left),
        right: Boolean(payload.right),
        kick: Boolean(payload.kick),
      });
    });

    socket.on("haxball:set_avatar", (payload: any, cb?: any) => {
      const code = this.socketToRoom.get(socket.id);
      const room = code ? this.rooms.get(code) : undefined;
      const p = room?.sim.players.get(socket.id);
      if (!room || !p) {
        if (typeof cb === "function") cb({ success: false, error: "Aktif oda yok." });
        return;
      }
      p.avatar = cleanAvatar(payload?.avatar);
      this.broadcastRoomState(room);
      if (typeof cb === "function") cb({ success: true, avatar: p.avatar });
    });

    socket.on("haxball:chat", (payload: any, cb?: any) => {
      const res = this.handleChatDirect(socket.id, authUser.username, payload?.text);
      if (typeof cb === "function") cb(res);
    });

    socket.on("haxball:kick_player", (payload: any, cb?: any) => {
      const code = this.socketToRoom.get(socket.id);
      const room = code ? this.rooms.get(code) : undefined;
      if (!room || !this.hasRoomControl(room, socket.id, authUser.username)) {
        if (typeof cb === "function") cb({ success: false, error: "Yetkisiz işlem." });
        return;
      }
      const targetId = typeof payload?.playerId === "string" ? payload.playerId : "";
      if (!targetId || targetId === socket.id || targetId === room.hostSocketId) {
        if (typeof cb === "function") cb({ success: false, error: "Bu oyuncu atılamaz." });
        return;
      }
      const targetPlayer = room.sim.players.get(targetId);
      if (!targetPlayer || targetPlayer.isBot) {
        if (typeof cb === "function") cb({ success: false, error: "Oyuncu bulunamadı." });
        return;
      }
      const targetSocket = this.io.sockets.sockets.get(targetId);
      this.leaveRoomDirect(targetId);
      if (targetSocket) {
        targetSocket.leave(`haxball:${room.roomCode}`);
        targetSocket.emit("haxball:kicked", { reason: "Oda sahibi tarafından odadan çıkarıldın." });
      }
      if (typeof cb === "function") cb({ success: true });
    });

    socket.on("haxball:toggle_admin", (payload: any, cb?: any) => {
      const code = this.socketToRoom.get(socket.id);
      const room = code ? this.rooms.get(code) : undefined;
      if (!room || (room.hostSocketId !== socket.id && !this.isSuperAdmin(authUser.username))) {
        if (typeof cb === "function") cb({ success: false, error: "Yalnızca oda sahibi yönetici atayabilir." });
        return;
      }
      const targetId = typeof payload?.playerId === "string" ? payload.playerId : "";
      const target = room.sim.players.get(targetId);
      if (!target || target.isBot || target.isHost) {
        if (typeof cb === "function") cb({ success: false, error: "Geçersiz oyuncu." });
        return;
      }
      target.isAdmin = !target.isAdmin;
      this.broadcastRoomState(room);
      if (typeof cb === "function") cb({ success: true, isAdmin: target.isAdmin });
    });
  }

  public handleDisconnect(socket: Socket): void {
    this.inputAt.delete(socket.id);
    const { roomCode } = this.leaveRoomDirect(socket.id);
    if (roomCode) socket.leave(`haxball:${roomCode}`);
  }
}
