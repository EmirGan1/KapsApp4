import { Server, Socket } from 'socket.io';
import type {
  Difficulty,
  GameMode,
  MultiplayerRoomSummary,
  RemotePlayerState,
  WeatherType,
  WorldType,
} from '../games/kapscraft2/types';
import { hashSeedString } from '../games/kapscraft2/worldGen';

export interface KapsCraft2ServerRoom {
  roomCode: string;
  name: string;
  hostId: number;
  hostName: string;
  seed: string;
  seedNum: number;
  worldType: WorldType;
  gameMode: GameMode;
  difficulty: Difficulty;
  structures: boolean;
  bonusChest: boolean;
  allowCheats: boolean;
  maxPlayers: number;
  isPublic: boolean;
  worldTime: number;
  weather: WeatherType;
  createdAt: number;
  blockEdits: Map<string, number>;
  players: Map<number, RemotePlayerState & { socketId: string }>;
  chatHistory: { id: string; sender: string; text: string; color?: string; system?: boolean; timestamp: number }[];
}

export class KapsCraft2ServerManager {
  private io: Server;
  private client: any;
  public rooms = new Map<string, KapsCraft2ServerRoom>();
  private socketRoomMap = new Map<string, { roomCode: string; userId: number }>();

  constructor(io: Server, client: any) {
    this.io = io;
    this.client = client;
  }

  public async initialize(): Promise<void> {
    if (!this.client) return;
    try {
      await this.client.execute(`
        CREATE TABLE IF NOT EXISTS kapscraft2_worlds (
          room_code TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          host_id INTEGER NOT NULL,
          host_name TEXT NOT NULL,
          seed TEXT NOT NULL,
          world_type TEXT NOT NULL DEFAULT 'default',
          game_mode TEXT NOT NULL DEFAULT 'survival',
          difficulty TEXT NOT NULL DEFAULT 'normal',
          structures INTEGER NOT NULL DEFAULT 1,
          allow_cheats INTEGER NOT NULL DEFAULT 1,
          max_players INTEGER NOT NULL DEFAULT 8,
          is_public INTEGER NOT NULL DEFAULT 1,
          world_time INTEGER NOT NULL DEFAULT 1800,
          weather TEXT NOT NULL DEFAULT 'clear',
          created_at INTEGER NOT NULL
        )
      `);
      await this.client.execute(`
        CREATE TABLE IF NOT EXISTS kapscraft2_block_edits (
          room_code TEXT NOT NULL,
          coord_key TEXT NOT NULL,
          block_id INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          PRIMARY KEY (room_code, coord_key)
        )
      `);

      const worldsRes = await this.client.execute(`SELECT * FROM kapscraft2_worlds ORDER BY created_at DESC LIMIT 30`);
      for (const row of worldsRes.rows || []) {
        const roomCode = String(row.room_code);
        const editsRes = await this.client.execute({
          sql: `SELECT coord_key, block_id FROM kapscraft2_block_edits WHERE room_code = ?`,
          args: [roomCode],
        });
        const blockEdits = new Map<string, number>();
        for (const er of editsRes.rows || []) {
          blockEdits.set(String(er.coord_key), Number(er.block_id));
        }

        const seed = String(row.seed || 'kapscraft2');
        this.rooms.set(roomCode, {
          roomCode,
          name: String(row.name || 'KapsCraft2 Dünyası'),
          hostId: Number(row.host_id || 0),
          hostName: String(row.host_name || 'Oyuncu'),
          seed,
          seedNum: hashSeedString(seed),
          worldType: (String(row.world_type) as WorldType) || 'default',
          gameMode: (String(row.game_mode) as GameMode) || 'survival',
          difficulty: (String(row.difficulty) as Difficulty) || 'normal',
          structures: Number(row.structures ?? 1) === 1,
          bonusChest: false,
          allowCheats: Number(row.allow_cheats ?? 1) === 1,
          maxPlayers: Math.max(2, Math.min(16, Number(row.max_players || 8))),
          isPublic: Number(row.is_public ?? 1) === 1,
          worldTime: Number(row.world_time || 1800),
          weather: (String(row.weather) as WeatherType) || 'clear',
          createdAt: Number(row.created_at || Date.now()),
          blockEdits,
          players: new Map(),
          chatHistory: [],
        });
      }
    } catch (err) {
      console.error('[KapsCraft2] DB init error:', err);
    }
  }

  private generateRoomCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = 'KC-';
      for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
      if (!this.rooms.has(code)) return code;
    }
    return `KC-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  }

  public getRoomSummaries(): MultiplayerRoomSummary[] {
    const list: MultiplayerRoomSummary[] = [];
    for (const r of this.rooms.values()) {
      if (!r.isPublic) continue;
      list.push(this.toSummary(r));
    }
    return list.sort((a, b) => b.playerCount - a.playerCount || b.createdAt - a.createdAt);
  }

  private toSummary(r: KapsCraft2ServerRoom): MultiplayerRoomSummary {
    return {
      roomCode: r.roomCode,
      name: r.name,
      hostName: r.hostName,
      hostId: r.hostId,
      seed: r.seed,
      worldType: r.worldType,
      gameMode: r.gameMode,
      difficulty: r.difficulty,
      playerCount: r.players.size,
      maxPlayers: r.maxPlayers,
      isPublic: r.isPublic,
      createdAt: r.createdAt,
      blockEditCount: r.blockEdits.size,
    };
  }

  public getUnifiedTables() {
    const tables: any[] = [];
    for (const r of this.rooms.values()) {
      if (!r.isPublic || r.players.size === 0) continue;
      tables.push({
        id: r.roomCode,
        roomCode: r.roomCode,
        name: r.name,
        gameType: 'kapscraft2',
        hostName: r.hostName,
        players: r.players.size,
        maxPlayers: r.maxPlayers,
        status: 'playing',
      });
    }
    return tables;
  }

  public createRoom(
    host: { id: number; username: string },
    opts: {
      name?: string;
      seed?: string;
      worldType?: WorldType;
      gameMode?: GameMode;
      difficulty?: Difficulty;
      structures?: boolean;
      allowCheats?: boolean;
      maxPlayers?: number;
      isPublic?: boolean;
    }
  ): KapsCraft2ServerRoom {
    const roomCode = this.generateRoomCode();
    const cleanName = String(opts.name || `${host.username} Dünyası`).trim().slice(0, 40) || 'KapsCraft2 Sunucusu';
    const seed = String(opts.seed || '').trim().slice(0, 32) || String(Math.floor(100000 + Math.random() * 899999));
    const room: KapsCraft2ServerRoom = {
      roomCode,
      name: cleanName,
      hostId: Number(host.id),
      hostName: host.username,
      seed,
      seedNum: hashSeedString(seed),
      worldType: opts.worldType || 'default',
      gameMode: opts.gameMode || 'survival',
      difficulty: opts.difficulty || 'normal',
      structures: opts.structures !== false,
      bonusChest: false,
      allowCheats: opts.allowCheats !== false,
      maxPlayers: Math.max(2, Math.min(16, Number(opts.maxPlayers) || 8)),
      isPublic: opts.isPublic !== false,
      worldTime: 1800,
      weather: 'clear',
      createdAt: Date.now(),
      blockEdits: new Map(),
      players: new Map(),
      chatHistory: [],
    };
    this.rooms.set(roomCode, room);

    if (this.client) {
      this.client
        .execute({
          sql: `INSERT OR REPLACE INTO kapscraft2_worlds
                (room_code, name, host_id, host_name, seed, world_type, game_mode, difficulty, structures, allow_cheats, max_players, is_public, world_time, weather, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            room.roomCode,
            room.name,
            room.hostId,
            room.hostName,
            room.seed,
            room.worldType,
            room.gameMode,
            room.difficulty,
            room.structures ? 1 : 0,
            room.allowCheats ? 1 : 0,
            room.maxPlayers,
            room.isPublic ? 1 : 0,
            room.worldTime,
            room.weather,
            room.createdAt,
          ],
        })
        .catch(() => {});
    }

    this.io?.emit('kapscraft2:rooms_updated', this.getRoomSummaries());
    return room;
  }

  public joinRoom(
    socket: Socket | null,
    user: { id: number; username: string; color?: string | null },
    roomCodeRaw: string
  ): { ok: boolean; error?: string; snapshot?: any } {
    const roomCode = String(roomCodeRaw || '').trim().toUpperCase();
    const room = this.rooms.get(roomCode);
    if (!room) return { ok: false, error: 'Sunucu dünyası bulunamadı.' };
    if (!room.players.has(user.id) && room.players.size >= room.maxPlayers) {
      return { ok: false, error: 'Bu dünya dolu.' };
    }

    // Leave any previous room for this socket
    if (socket) {
      this.leaveCurrentRoom(socket);
      socket.join(`kapscraft2:${roomCode}`);
      this.socketRoomMap.set(socket.id, { roomCode, userId: user.id });
    }

    const playerState: RemotePlayerState & { socketId: string } = {
      userId: user.id,
      username: user.username,
      color: user.color || '#22c55e',
      x: 0.5,
      y: 26,
      z: 0.5,
      yaw: 0,
      pitch: 0,
      heldItemId: 0,
      swinging: false,
      sneaking: false,
      gameMode: room.gameMode,
      health: 20,
      lastUpdate: Date.now(),
      socketId: socket?.id || `mem_${user.id}`,
    };
    room.players.set(user.id, playerState);

    const joinMsg = {
      id: `join_${Date.now()}_${user.id}`,
      sender: 'Sistem',
      text: `${user.username} dünyaya katıldı.`,
      color: '#facc15',
      system: true,
      timestamp: Date.now(),
    };
    room.chatHistory.push(joinMsg);
    if (room.chatHistory.length > 60) room.chatHistory.shift();

    if (socket) {
      socket.to(`kapscraft2:${roomCode}`).emit('kapscraft2:player_joined', playerState);
      this.io?.to(`kapscraft2:${roomCode}`).emit('kapscraft2:chat_message', joinMsg);
    }
    this.io?.emit('kapscraft2:rooms_updated', this.getRoomSummaries());

    const editsObj: Record<string, number> = {};
    for (const [k, v] of room.blockEdits.entries()) editsObj[k] = v;

    return {
      ok: true,
      snapshot: {
        room: this.toSummary(room),
        structures: room.structures,
        allowCheats: room.allowCheats,
        worldTime: room.worldTime,
        weather: room.weather,
        blockEdits: editsObj,
        players: Array.from(room.players.values()).filter((p) => p.userId !== user.id),
        chatHistory: room.chatHistory.slice(-25),
      },
    };
  }

  public applyBlockEdit(
    roomCode: string,
    x: number,
    y: number,
    z: number,
    blockId: number,
    editorUserId: number,
    excludeSocket?: Socket
  ): boolean {
    const room = this.rooms.get(roomCode);
    if (!room) return false;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    if (iy < 0 || iy >= 64) return false;

    const key = `${ix},${iy},${iz}`;
    room.blockEdits.set(key, blockId);

    if (this.client) {
      this.client
        .execute({
          sql: `INSERT OR REPLACE INTO kapscraft2_block_edits (room_code, coord_key, block_id, updated_at) VALUES (?, ?, ?, ?)`,
          args: [roomCode, key, blockId, Date.now()],
        })
        .catch(() => {});
    }

    const payload = { roomCode, x: ix, y: iy, z: iz, blockId, userId: editorUserId };
    if (excludeSocket) {
      excludeSocket.to(`kapscraft2:${roomCode}`).emit('kapscraft2:block_edit', payload);
    } else {
      this.io?.to(`kapscraft2:${roomCode}`).emit('kapscraft2:block_edit', payload);
    }
    return true;
  }

  public leaveCurrentRoom(socket: Socket) {
    const mapping = this.socketRoomMap.get(socket.id);
    if (!mapping) return;
    this.socketRoomMap.delete(socket.id);
    socket.leave(`kapscraft2:${mapping.roomCode}`);

    const room = this.rooms.get(mapping.roomCode);
    if (!room) return;
    const p = room.players.get(mapping.userId);
    if (p && p.socketId === socket.id) {
      room.players.delete(mapping.userId);
      this.io?.to(`kapscraft2:${mapping.roomCode}`).emit('kapscraft2:player_left', { userId: mapping.userId });
      const leaveMsg = {
        id: `leave_${Date.now()}_${mapping.userId}`,
        sender: 'Sistem',
        text: `${p.username} dünyadan ayrıldı.`,
        color: '#facc15',
        system: true,
        timestamp: Date.now(),
      };
      room.chatHistory.push(leaveMsg);
      this.io?.to(`kapscraft2:${mapping.roomCode}`).emit('kapscraft2:chat_message', leaveMsg);
      this.io?.emit('kapscraft2:rooms_updated', this.getRoomSummaries());
    }
  }

  public handleDisconnect(socket: Socket) {
    this.leaveCurrentRoom(socket);
  }

  public register(socket: Socket, user: { id: number; username: string; color?: string | null }) {
    socket.on('kapscraft2:list_rooms', (cb?: (res: any) => void) => {
      cb?.({ ok: true, rooms: this.getRoomSummaries() });
    });

    socket.on('kapscraft2:create_room', (opts: any, cb?: (res: any) => void) => {
      try {
        const room = this.createRoom(user, opts || {});
        const joined = this.joinRoom(socket, user, room.roomCode);
        cb?.(joined);
      } catch (err: any) {
        cb?.({ ok: false, error: err?.message || 'Dünya oluşturulamadı.' });
      }
    });

    socket.on('kapscraft2:join_room', (data: { roomCode: string }, cb?: (res: any) => void) => {
      const res = this.joinRoom(socket, user, data?.roomCode || '');
      cb?.(res);
    });

    socket.on('kapscraft2:leave_room', () => {
      this.leaveCurrentRoom(socket);
    });

    socket.on('kapscraft2:delete_room', async (data: { roomCode: string }, cb?: (res: any) => void) => {
      const code = String(data?.roomCode || '').trim().toUpperCase();
      const room = this.rooms.get(code);
      if (!room) return cb?.({ ok: false, error: 'Dünya bulunamadı.' });
      const isEmirgan = user.username.trim().toLowerCase() === 'emirgan';
      if (room.hostId !== user.id && !isEmirgan) {
        return cb?.({ ok: false, error: 'Sadece dünya sahibi silebilir.' });
      }
      this.rooms.delete(code);
      if (this.client) {
        await this.client.execute({ sql: `DELETE FROM kapscraft2_worlds WHERE room_code = ?`, args: [code] }).catch(() => {});
        await this.client.execute({ sql: `DELETE FROM kapscraft2_block_edits WHERE room_code = ?`, args: [code] }).catch(() => {});
      }
      this.io.to(`kapscraft2:${code}`).emit('kapscraft2:room_closed', { roomCode: code });
      this.io.emit('kapscraft2:rooms_updated', this.getRoomSummaries());
      cb?.({ ok: true });
    });

    socket.on('kapscraft2:player_move', (data: any) => {
      const mapping = this.socketRoomMap.get(socket.id);
      if (!mapping) return;
      const room = this.rooms.get(mapping.roomCode);
      if (!room) return;
      const p = room.players.get(user.id);
      if (!p) return;
      p.x = Number(data?.x) || p.x;
      p.y = Number(data?.y) || p.y;
      p.z = Number(data?.z) || p.z;
      p.yaw = Number(data?.yaw) || 0;
      p.pitch = Number(data?.pitch) || 0;
      p.heldItemId = Number(data?.heldItemId) || 0;
      p.swinging = Boolean(data?.swinging);
      p.sneaking = Boolean(data?.sneaking);
      p.health = Number(data?.health ?? 20);
      p.lastUpdate = Date.now();
      socket.to(`kapscraft2:${mapping.roomCode}`).emit('kapscraft2:player_moved', p);
    });

    socket.on('kapscraft2:block_edit', (data: { x: number; y: number; z: number; blockId: number }) => {
      const mapping = this.socketRoomMap.get(socket.id);
      if (!mapping) return;
      this.applyBlockEdit(mapping.roomCode, data.x, data.y, data.z, data.blockId, user.id, socket);
    });

    socket.on('kapscraft2:world_meta', (data: { worldTime?: number; weather?: WeatherType }) => {
      const mapping = this.socketRoomMap.get(socket.id);
      if (!mapping) return;
      const room = this.rooms.get(mapping.roomCode);
      if (!room) return;
      if (typeof data?.worldTime === 'number' && Number.isFinite(data.worldTime)) {
        room.worldTime = ((Math.floor(data.worldTime) % 24000) + 24000) % 24000;
      }
      if (data?.weather === 'clear' || data?.weather === 'rain' || data?.weather === 'thunder') {
        room.weather = data.weather;
      }
      if (this.client) {
        this.client
          .execute({
            sql: `UPDATE kapscraft2_worlds SET world_time = ?, weather = ? WHERE room_code = ?`,
            args: [room.worldTime, room.weather, room.roomCode],
          })
          .catch(() => {});
      }
      socket.to(`kapscraft2:${mapping.roomCode}`).emit('kapscraft2:world_meta', {
        worldTime: room.worldTime,
        weather: room.weather,
      });
    });

    socket.on('kapscraft2:chat', (data: { text: string }) => {
      const mapping = this.socketRoomMap.get(socket.id);
      if (!mapping) return;
      const room = this.rooms.get(mapping.roomCode);
      if (!room) return;
      const text = String(data?.text || '').trim().slice(0, 240);
      if (!text) return;
      const msg = {
        id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        sender: user.username,
        text,
        color: user.color || '#ffffff',
        timestamp: Date.now(),
      };
      room.chatHistory.push(msg);
      if (room.chatHistory.length > 60) room.chatHistory.shift();
      this.io.to(`kapscraft2:${mapping.roomCode}`).emit('kapscraft2:chat_message', msg);
    });
  }
}
