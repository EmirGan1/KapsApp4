import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { KapsCraftEngine } from '../../../games/kapscraft/engine';
import {
  buildNewSavedWorld,
  createStarterInventory,
  deleteWorldFromLocal,
  listSavedWorlds,
  loadSettings,
  loadWorldFromLocal,
  saveSettings,
  saveWorldToLocal,
  type CreateWorldOptions,
} from '../../../games/kapscraft/storage';
import { findSafeSpawn, hashSeedString } from '../../../games/kapscraft/worldGen';
import type {
  ActiveModal,
  ChatMessage,
  HudSnapshot,
  KapsCraftSettings,
  MultiplayerRoomSummary,
  SavedWorldData,
  WorldConfig,
} from '../../../games/kapscraft/types';
import { KapsCraftHud } from './KapsCraftHud';
import { KapsCraftMenus, type MenuScreen } from './KapsCraftMenus';
import { KapsCraftModals } from './KapsCraftModals';

interface KapsCraftGameProps {
  socket: Socket | null;
  currentUserId: number;
  username: string;
  color?: string | null;
  targetRoomCode?: string | null;
  onBack: () => void;
}

const INITIAL_HUD: HudSnapshot = {
  health: 20,
  maxHealth: 20,
  armorPoints: 0,
  hunger: 20,
  oxygen: 20,
  xp: 0,
  level: 0,
  selectedSlot: 0,
  hotbar: new Array(9).fill(null),
  gameMode: 'survival',
  difficulty: 'normal',
  biome: 'plains',
  x: 0,
  y: 22,
  z: 0,
  facing: 'Kuzey (-Z)',
  worldTime: 1800,
  dayCount: 1,
  weather: 'clear',
  fps: 60,
  chunksLoaded: 0,
  targetBlockName: null,
  miningProgress: 0,
  underwater: false,
  inLava: false,
  flying: false,
  sneaking: false,
  sprinting: false,
  pointerLocked: false,
  cameraMode: 'first',
  playerCount: 1,
  heldItemName: '',
  seed: '',
};

export default function KapsCraftGame({
  socket,
  currentUserId,
  username,
  color,
  targetRoomCode,
  onBack,
}: KapsCraftGameProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<KapsCraftEngine | null>(null);
  const socketRef = useRef<Socket | null>(socket);
  socketRef.current = socket;

  const [inWorld, setInWorld] = useState(false);
  const [menuScreen, setMenuScreen] = useState<MenuScreen>('title');
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [activeBlockKey, setActiveBlockKey] = useState<string>('');
  const [settings, setSettings] = useState<KapsCraftSettings>(() => loadSettings());
  const [savedWorlds, setSavedWorlds] = useState<WorldConfig[]>(() => listSavedWorlds());
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [deathReason, setDeathReason] = useState('');
  const [activeRoomCode, setActiveRoomCode] = useState<string | undefined>(undefined);
  const activeRoomRef = useRef<string | undefined>(undefined);
  activeRoomRef.current = activeRoomCode;

  const [mpRooms, setMpRooms] = useState<MultiplayerRoomSummary[]>([]);
  const [mpLoading, setMpLoading] = useState(false);
  const [mpError, setMpError] = useState<string | null>(null);
  const [showF3, setShowF3] = useState(false);
  const [, setInvRevision] = useState(0);

  // Mirror game state to document.body.dataset.state
  useEffect(() => {
    if (!inWorld) {
      document.body.dataset.state = 'title';
    } else if (activeModal === 'death') {
      document.body.dataset.state = 'gameover';
    } else if (activeModal && activeModal !== 'chat') {
      document.body.dataset.state = 'paused';
    } else {
      document.body.dataset.state = 'playing';
    }
    return () => {
      delete document.body.dataset.state;
    };
  }, [inWorld, activeModal]);

  const enterSavedWorld = useCallback((world: SavedWorldData, roomCode?: string) => {
    setActiveRoomCode(roomCode);
    setActiveModal(null);
    setChatMessages([
      {
        id: `welcome_${Date.now()}`,
        sender: 'Sistem',
        text: `"${world.config.name}" dünyasına hoş geldin! (/help ile komutları görebilirsin)`,
        color: '#86efac',
        system: true,
        timestamp: Date.now(),
      },
    ]);
    setInWorld(true);
    engineRef.current?.loadWorld(world);
    (document.activeElement as HTMLElement | null)?.blur?.();
  }, []);

  const handleQuickStart = useCallback(() => {
    const existing = listSavedWorlds();
    if (existing.length > 0) {
      const loaded = loadWorldFromLocal(existing[0].id);
      if (loaded) {
        enterSavedWorld(loaded);
        return;
      }
    }
    const fresh = buildNewSavedWorld({
      name: 'KapsCraft Dünyam',
      seed: 'kapscraft2026',
      worldType: 'default',
      gameMode: 'survival',
      difficulty: 'normal',
      structures: true,
      bonusChest: true,
      allowCheats: true,
    });
    saveWorldToLocal(fresh);
    setSavedWorlds(listSavedWorlds());
    enterSavedWorld(fresh);
  }, [enterSavedWorld]);

  // Mount Three.js engine once (isolated sibling container)
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new KapsCraftEngine(el, loadSettings(), {
      onHudUpdate: (nextHud) => setHud(nextHud),
      onOpenBlockUi: (kind, key) => {
        setActiveBlockKey(key);
        setActiveModal(kind);
        engine.setMode('paused');
      },
      onChatMessage: (msg) => {
        setChatMessages((prev) => [...prev.slice(-40), msg]);
      },
      onPlayerDeath: (reason) => {
        setDeathReason(reason);
        setActiveModal('death');
      },
      onPointerLockChange: () => {},
      onLocalBlockEdit: (x, y, z, blockId) => {
        if (activeRoomRef.current && socketRef.current?.connected) {
          socketRef.current.emit('kapscraft:block_edit', { x, y, z, blockId });
        }
      },
      onLocalPlayerMove: (st) => {
        if (activeRoomRef.current && socketRef.current?.connected) {
          socketRef.current.emit('kapscraft:player_move', st);
        }
      },
      onRequestSave: (snap) => {
        saveWorldToLocal(snap);
        setSavedWorlds(listSavedWorlds());
      },
    });
    engineRef.current = engine;

    // Support ?autostart=1 to boot straight into active gameplay
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      const fresh = buildNewSavedWorld({
        name: 'KapsCraft Demo',
        seed: 'kapscraft2026',
        worldType: 'default',
        gameMode: 'survival',
        difficulty: 'normal',
        structures: true,
        bonusChest: true,
        allowCheats: true,
      });
      enterSavedWorld(fresh);
    }

    return () => {
      if (activeRoomRef.current && socketRef.current?.connected) {
        socketRef.current.emit('kapscraft:leave_room');
      }
      engine.dispose();
      engineRef.current = null;
    };
  }, [enterSavedWorld]);

  // Socket.IO Multiplayer Listeners
  const refreshMpRooms = useCallback(() => {
    const s = socketRef.current;
    if (!s || !s.connected) {
      setMpError('Çok oyunculu sunucu bağlantısı bekleniyor...');
      return;
    }
    setMpLoading(true);
    setMpError(null);
    s.emit('kapscraft:list_rooms', (res: any) => {
      setMpLoading(false);
      if (res?.ok && Array.isArray(res.rooms)) {
        setMpRooms(res.rooms);
      } else {
        setMpError(res?.error || 'Sunucu listesi alınamadı.');
      }
    });
  }, []);

  const enterMultiplayerSnapshot = useCallback(
    (snapshot: any) => {
      const r = snapshot.room as MultiplayerRoomSummary;
      const seedNum = hashSeedString(r.seed);
      const spawn = findSafeSpawn(seedNum, r.worldType);
      const world: SavedWorldData = {
        config: {
          id: `mp_${r.roomCode}`,
          name: r.name,
          seed: r.seed,
          seedNum,
          worldType: r.worldType,
          gameMode: r.gameMode,
          difficulty: r.difficulty,
          structures: snapshot.structures !== false,
          bonusChest: false,
          allowCheats: snapshot.allowCheats !== false,
          createdAt: r.createdAt,
          lastPlayedAt: Date.now(),
          isMultiplayer: true,
          roomCode: r.roomCode,
        },
        player: {
          x: spawn.x,
          y: spawn.y,
          z: spawn.z,
          yaw: spawn.yaw,
          pitch: -0.04,
          health: 20,
          maxHealth: 20,
          hunger: 20,
          saturation: 5,
          oxygen: 20,
          xp: 0,
          level: 0,
          spawnX: spawn.x,
          spawnY: spawn.y,
          spawnZ: spawn.z,
          selectedSlot: 0,
          inventory: createStarterInventory(r.gameMode),
          armor: [null, null, null, null],
          flying: r.gameMode === 'creative',
        },
        worldTime: snapshot.worldTime ?? 1800,
        dayCount: 1,
        weather: snapshot.weather ?? 'clear',
        blockEdits: snapshot.blockEdits || {},
        chests: {},
        furnaces: {},
      };

      enterSavedWorld(world, r.roomCode);
      if (Array.isArray(snapshot.chatHistory)) {
        setChatMessages(snapshot.chatHistory);
      }
      if (Array.isArray(snapshot.players)) {
        for (const p of snapshot.players) {
          engineRef.current?.updateRemotePlayer(p);
        }
      }
    },
    [enterSavedWorld]
  );

  const handleJoinMpRoom = useCallback(
    (roomCode: string) => {
      const s = socketRef.current;
      if (!s || !s.connected) {
        setMpError('Sunucuya bağlı değilsin.');
        return;
      }
      setMpError(null);
      s.emit('kapscraft:join_room', { roomCode }, (res: any) => {
        if (res?.ok && res.snapshot) {
          enterMultiplayerSnapshot(res.snapshot);
        } else {
          setMpError(res?.error || 'Dünyaya katılınamadı.');
        }
      });
    },
    [enterMultiplayerSnapshot]
  );

  useEffect(() => {
    if (targetRoomCode && socket?.connected && !inWorld) {
      handleJoinMpRoom(targetRoomCode);
    }
  }, [targetRoomCode, socket, inWorld, handleJoinMpRoom]);

  useEffect(() => {
    if (!socket) return;
    const onRoomsUpdated = (rooms: MultiplayerRoomSummary[]) => {
      if (Array.isArray(rooms)) setMpRooms(rooms);
    };
    const onPlayerJoined = (p: any) => engineRef.current?.updateRemotePlayer(p);
    const onPlayerMoved = (p: any) => engineRef.current?.updateRemotePlayer(p);
    const onPlayerLeft = (d: { userId: number }) => engineRef.current?.removeRemotePlayer(d.userId);
    const onBlockEdit = (d: { x: number; y: number; z: number; blockId: number }) => {
      engineRef.current?.applyRemoteBlockEdit(d.x, d.y, d.z, d.blockId);
    };
    const onWorldMeta = (d: { worldTime?: number; weather?: any }) => {
      if (typeof d.worldTime === 'number') {
        engineRef.current?.setWorldTimeAndWeather(d.worldTime, d.weather);
      }
    };
    const onChat = (msg: ChatMessage) => {
      setChatMessages((prev) => [...prev.slice(-40), msg]);
    };
    const onClosed = () => {
      setActiveRoomCode(undefined);
      setInWorld(false);
      setActiveModal(null);
      setMenuScreen('multiplayer');
      engineRef.current?.setMode('panorama');
      setMpError('Sunucu dünyası kurucu tarafından kapatıldı.');
    };

    socket.on('kapscraft:rooms_updated', onRoomsUpdated);
    socket.on('kapscraft:player_joined', onPlayerJoined);
    socket.on('kapscraft:player_moved', onPlayerMoved);
    socket.on('kapscraft:player_left', onPlayerLeft);
    socket.on('kapscraft:block_edit', onBlockEdit);
    socket.on('kapscraft:world_meta', onWorldMeta);
    socket.on('kapscraft:chat_message', onChat);
    socket.on('kapscraft:room_closed', onClosed);

    return () => {
      socket.off('kapscraft:rooms_updated', onRoomsUpdated);
      socket.off('kapscraft:player_joined', onPlayerJoined);
      socket.off('kapscraft:player_moved', onPlayerMoved);
      socket.off('kapscraft:player_left', onPlayerLeft);
      socket.off('kapscraft:block_edit', onBlockEdit);
      socket.off('kapscraft:world_meta', onWorldMeta);
      socket.off('kapscraft:chat_message', onChat);
      socket.off('kapscraft:room_closed', onClosed);
    };
  }, [socket]);

  // Global Game Key Shortcuts (E, T, /, Esc, F3, Enter/Space on Title)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (!inWorld) {
        if (menuScreen === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
          e.preventDefault();
          handleQuickStart();
        }
        return;
      }

      if (e.code === 'F3') {
        e.preventDefault();
        setShowF3((v) => !v);
        return;
      }

      if (e.code === 'Escape') {
        e.preventDefault();
        if (activeModal === 'death') return;
        if (activeModal) {
          setActiveModal(null);
          engineRef.current?.setMode('playing');
        } else {
          setActiveModal('pause');
          engineRef.current?.setMode('paused');
        }
        return;
      }

      if (e.code === 'KeyE') {
        e.preventDefault();
        if (activeModal === 'inventory' || activeModal === 'creative' || activeModal === 'crafting_table' || activeModal === 'furnace' || activeModal === 'chest') {
          setActiveModal(null);
          engineRef.current?.setMode('playing');
        } else if (!activeModal) {
          setActiveModal(hud.gameMode === 'creative' ? 'creative' : 'inventory');
          engineRef.current?.setMode('paused');
        }
        return;
      }

      if ((e.code === 'KeyT' || e.key === '/') && !activeModal) {
        e.preventDefault();
        setChatDraft(e.key === '/' ? '/' : '');
        setActiveModal('chat');
        engineRef.current?.exitPointerLock();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inWorld, menuScreen, activeModal, hud.gameMode, handleQuickStart]);

  const handleSaveAndQuit = () => {
    const eng = engineRef.current;
    if (eng && !activeRoomCode) {
      const snap = eng.getWorldSnapshot();
      if (snap) {
        saveWorldToLocal(snap);
        setSavedWorlds(listSavedWorlds());
      }
    }
    if (activeRoomCode && socket?.connected) {
      socket.emit('kapscraft:leave_room');
    }
    setActiveRoomCode(undefined);
    setActiveModal(null);
    setInWorld(false);
    setMenuScreen('title');
    eng?.setMode('panorama');
  };

  const handleSubmitChat = () => {
    const text = chatDraft.trim();
    setChatDraft('');
    setActiveModal(null);
    if (!text) return;

    if (text.startsWith('/')) {
      const ok = engineRef.current?.executeCommand(text);
      if (ok && activeRoomCode && socket?.connected && (text.startsWith('/time') || text.startsWith('/weather'))) {
        const snap = engineRef.current?.getWorldSnapshot();
        if (snap) {
          socket.emit('kapscraft:world_meta', {
            worldTime: snap.worldTime,
            weather: snap.weather,
          });
        }
      }
      return;
    }

    if (activeRoomCode && socket?.connected) {
      socket.emit('kapscraft:chat', { text });
    } else {
      setChatMessages((prev) => [
        ...prev.slice(-40),
        {
          id: `local_${Date.now()}`,
          sender: username || 'Oyuncu',
          text,
          color: color || '#ffffff',
          timestamp: Date.now(),
        },
      ]);
    }
  };

  const handleUpdateSettings = (next: KapsCraftSettings) => {
    setSettings(next);
    saveSettings(next);
    engineRef.current?.applySettings(next);
  };

  return (
    <section
      className="fixed inset-0 z-50 bg-[#0d1522] overflow-hidden"
      aria-label="KapsCraft 3D Voxel Oyunu"
      data-testid="kapscraft-root"
    >
      {/* Isolated WebGL Canvas Container (never unmounted on HUD state updates) */}
      <div
        ref={mountRef}
        className="w-full h-full"
        data-testid="kapscraft-canvas-mount"
      />

      {/* Title / Singleplayer / Create World / Multiplayer / Options Screens */}
      {!inWorld && (
        <KapsCraftMenus
          screen={menuScreen}
          savedWorlds={savedWorlds}
          mpRooms={mpRooms}
          mpLoading={mpLoading}
          mpError={mpError}
          settings={settings}
          currentUserId={currentUserId}
          username={username}
          onNavigate={setMenuScreen}
          onQuickStart={handleQuickStart}
          onPlaySavedWorld={(id) => {
            const loaded = loadWorldFromLocal(id);
            if (loaded) enterSavedWorld(loaded);
          }}
          onDeleteSavedWorld={(id) => {
            deleteWorldFromLocal(id);
            setSavedWorlds(listSavedWorlds());
          }}
          onCreateSingleplayerWorld={(opts: CreateWorldOptions) => {
            const fresh = buildNewSavedWorld(opts);
            saveWorldToLocal(fresh);
            setSavedWorlds(listSavedWorlds());
            enterSavedWorld(fresh);
          }}
          onRefreshMpRooms={refreshMpRooms}
          onCreateMpRoom={(opts) => {
            if (!socket || !socket.connected) {
              setMpError('Sunucuya bağlı değilsin.');
              return;
            }
            setMpError(null);
            socket.emit('kapscraft:create_room', opts, (res: any) => {
              if (res?.ok && res.snapshot) {
                enterMultiplayerSnapshot(res.snapshot);
              } else {
                setMpError(res?.error || 'Dünya kurulamadı.');
              }
            });
          }}
          onJoinMpRoom={handleJoinMpRoom}
          onDeleteMpRoom={(code) => {
            socket?.emit('kapscraft:delete_room', { roomCode: code }, () => refreshMpRooms());
          }}
          onUpdateSettings={handleUpdateSettings}
          onBackToGamesHub={onBack}
        />
      )}

      {/* Active Gameplay HUD */}
      {inWorld && (
        <KapsCraftHud
          hud={hud}
          atlasCanvas={engineRef.current?.atlasBundle.atlasCanvas ?? null}
          showF3={showF3}
          chatMessages={chatMessages}
          chatOpen={activeModal === 'chat'}
          chatDraft={chatDraft}
          onChatDraftChange={setChatDraft}
          onSubmitChat={handleSubmitChat}
          onCloseChat={() => setActiveModal(null)}
          onSelectSlot={(idx) => engineRef.current?.selectHotbarSlot(idx)}
          onOpenInventory={() => {
            setActiveModal(hud.gameMode === 'creative' ? 'creative' : 'inventory');
            engineRef.current?.setMode('paused');
          }}
          onOpenPause={() => {
            setActiveModal('pause');
            engineRef.current?.setMode('paused');
          }}
          onOpenChat={() => {
            setChatDraft('');
            setActiveModal('chat');
            engineRef.current?.exitPointerLock();
          }}
          onRequestLock={() => engineRef.current?.requestPointerLock()}
          roomCode={activeRoomCode}
        />
      )}

      {/* In-Game Modals (Inventory, Crafting Table, Furnace, Chest, Creative, Pause, Death) */}
      {inWorld && activeModal && activeModal !== 'chat' && activeModal !== 'settings' && engineRef.current && (
        <KapsCraftModals
          modal={activeModal}
          gameMode={hud.gameMode}
          inventory={engineRef.current.inventory}
          armor={engineRef.current.armor}
          chestSlots={activeModal === 'chest' ? engineRef.current.getChest(activeBlockKey) : null}
          furnace={activeModal === 'furnace' ? engineRef.current.getFurnace(activeBlockKey) : null}
          atlasCanvas={engineRef.current.atlasBundle.atlasCanvas}
          deathReason={deathReason}
          roomCode={activeRoomCode}
          onSyncInventory={() => {
            engineRef.current?.syncInventoryChanged();
            setInvRevision((r) => r + 1);
          }}
          onCloseModal={() => {
            setActiveModal(null);
            engineRef.current?.setMode('playing');
          }}
          onOpenSettings={() => setActiveModal('settings')}
          onSaveAndQuit={handleSaveAndQuit}
          onRespawn={() => {
            setActiveModal(null);
            engineRef.current?.respawnPlayer();
          }}
        />
      )}

      {/* In-Game Settings Overlay */}
      {inWorld && activeModal === 'settings' && (
        <KapsCraftMenus
          screen="options"
          inGameOptions
          savedWorlds={savedWorlds}
          mpRooms={mpRooms}
          mpLoading={mpLoading}
          mpError={mpError}
          settings={settings}
          currentUserId={currentUserId}
          username={username}
          onNavigate={() => {}}
          onQuickStart={handleQuickStart}
          onPlaySavedWorld={() => {}}
          onDeleteSavedWorld={() => {}}
          onCreateSingleplayerWorld={() => {}}
          onRefreshMpRooms={refreshMpRooms}
          onCreateMpRoom={() => {}}
          onJoinMpRoom={handleJoinMpRoom}
          onDeleteMpRoom={() => {}}
          onUpdateSettings={handleUpdateSettings}
          onBackToGamesHub={onBack}
          onCloseInGameOptions={() => setActiveModal('pause')}
        />
      )}
    </section>
  );
}
