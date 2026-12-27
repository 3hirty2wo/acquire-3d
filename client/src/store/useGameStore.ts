import { io, type Socket } from 'socket.io-client';
import { create } from 'zustand';
import type {
  CompanyId,
  GameSettings,
  MergerStockDecisionPayload,
  RoomViewState,
  TileId,
} from '@shared/types';

const STORAGE_TOKEN_KEY = 'acquire3d_player_token';
const STORAGE_ROOM_KEY = 'acquire3d_room_code';
const STORAGE_NAME_KEY = 'acquire3d_player_name';

function getOrCreateToken(): string {
  const existing = localStorage.getItem(STORAGE_TOKEN_KEY);
  if (existing) return existing;
  const fresh =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  localStorage.setItem(STORAGE_TOKEN_KEY, fresh);
  return fresh;
}

interface AckResponse {
  ok: boolean;
  error?: string;
  roomCode?: string;
  playerId?: string;
  token?: string;
}

interface GameStore {
  connected: boolean;
  room: RoomViewState | null;
  selectedTileId: TileId | null;
  hoveredTileId: TileId | null;
  errorMsg: string | null;
  toastMsg: string | null;
  savedName: string;
  savedRoomCode: string;
  cameraResetTick: number;

  connect: () => void;
  setSelectedTile: (tileId: TileId | null) => void;
  setHoveredTile: (tileId: TileId | null) => void;
  clearError: () => void;
  triggerCameraReset: () => void;

  createRoom: (playerName: string) => Promise<void>;
  joinRoom: (roomCode: string, playerName: string) => Promise<void>;
  leaveRoom: () => Promise<void>;
  addBot: () => Promise<void>;
  removePlayer: (targetPlayerId: string) => Promise<void>;
  updateSettings: (patch: Partial<GameSettings>) => Promise<void>;
  startGame: () => Promise<void>;

  placeTile: (tileId: TileId) => Promise<void>;
  replaceDeadTiles: () => Promise<void>;
  skipPlaceTile: () => Promise<void>;
  chooseNewChain: (companyId: CompanyId) => Promise<void>;
  chooseMergerSurvivor: (companyId: CompanyId) => Promise<void>;
  chooseMergerDefunct: (companyId: CompanyId) => Promise<void>;
  resolveMergerStock: (payload: MergerStockDecisionPayload) => Promise<void>;
  buyStocks: (
    purchases: Partial<Record<CompanyId, number>>,
    declareGameOver?: boolean,
  ) => Promise<void>;
}

let socket: Socket | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;

function emitWithAck(event: string, payload?: unknown): Promise<AckResponse> {
  return new Promise((resolve, reject) => {
    if (!socket || !socket.connected) {
      reject(new Error('与服务器断开连接，请稍候重试'));
      return;
    }
    socket.emit(event, payload ?? {}, (res: AckResponse) => {
      if (!res || !res.ok) {
        reject(new Error(res?.error || '操作未能完成'));
      } else {
        resolve(res);
      }
    });
  });
}

export const useGameStore = create<GameStore>((set, get) => {
  const showToast = (msg: string) => {
    set({ toastMsg: msg });
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => set({ toastMsg: null }), 3200);
  };

  return {
    connected: false,
    room: null,
    selectedTileId: null,
    hoveredTileId: null,
    errorMsg: null,
    toastMsg: null,
    savedName: localStorage.getItem(STORAGE_NAME_KEY) || '',
    savedRoomCode: localStorage.getItem(STORAGE_ROOM_KEY) || '',
    cameraResetTick: 0,

    connect: () => {
      if (socket) return;
      socket = io({
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1000,
      });

      socket.on('connect', () => {
        set({ connected: true, errorMsg: null });
        // 如果本地记录有上次房间号，自动尝试断线重连
        const lastRoom = localStorage.getItem(STORAGE_ROOM_KEY);
        const lastName = localStorage.getItem(STORAGE_NAME_KEY) || '玩家';
        if (lastRoom) {
          const token = getOrCreateToken();
          socket?.emit(
            'room:join',
            { roomCode: lastRoom, playerName: lastName, token },
            (res: AckResponse) => {
              if (!res?.ok) {
                localStorage.removeItem(STORAGE_ROOM_KEY);
                set({ savedRoomCode: '' });
              }
            },
          );
        }
      });

      socket.on('disconnect', () => {
        set({ connected: false });
      });

      socket.on('room:state', (view: RoomViewState) => {
        const prevSelected = get().selectedTileId;
        const me = view.players.find((p) => p.id === view.myPlayerId);
        const stillHasSelected = prevSelected && me?.hand?.includes(prevSelected);
        set({
          room: view,
          selectedTileId: stillHasSelected ? prevSelected : null,
        });
      });

      socket.on('room:kicked', (data: { message?: string }) => {
        localStorage.removeItem(STORAGE_ROOM_KEY);
        set({ room: null, savedRoomCode: '', errorMsg: data.message || '已被移出房间' });
      });
    },

    setSelectedTile: (tileId) => set({ selectedTileId: tileId }),
    setHoveredTile: (tileId) => set({ hoveredTileId: tileId }),
    clearError: () => set({ errorMsg: null }),
    triggerCameraReset: () => set((s) => ({ cameraResetTick: s.cameraResetTick + 1 })),

    createRoom: async (playerName) => {
      try {
        const clean = playerName.trim() || '房主';
        localStorage.setItem(STORAGE_NAME_KEY, clean);
        const token = getOrCreateToken();
        const res = await emitWithAck('room:create', { playerName: clean, token });
        if (res.roomCode) {
          localStorage.setItem(STORAGE_ROOM_KEY, res.roomCode);
          set({ savedName: clean, savedRoomCode: res.roomCode, errorMsg: null });
        }
      } catch (err) {
        set({ errorMsg: err instanceof Error ? err.message : '创建房间失败' });
      }
    },

    joinRoom: async (roomCode, playerName) => {
      try {
        const cleanName = playerName.trim() || '玩家';
        const cleanCode = roomCode.trim().toUpperCase();
        localStorage.setItem(STORAGE_NAME_KEY, cleanName);
        const token = getOrCreateToken();
        const res = await emitWithAck('room:join', {
          roomCode: cleanCode,
          playerName: cleanName,
          token,
        });
        if (res.roomCode) {
          localStorage.setItem(STORAGE_ROOM_KEY, res.roomCode);
          set({ savedName: cleanName, savedRoomCode: res.roomCode, errorMsg: null });
        }
      } catch (err) {
        set({ errorMsg: err instanceof Error ? err.message : '加入房间失败' });
      }
    },

    leaveRoom: async () => {
      try {
        await emitWithAck('room:leave');
      } catch {
        // ignore
      }
      localStorage.removeItem(STORAGE_ROOM_KEY);
      set({ room: null, selectedTileId: null, hoveredTileId: null, savedRoomCode: '' });
    },

    addBot: async () => {
      try {
        await emitWithAck('room:add_bot');
      } catch (err) {
        set({ errorMsg: err instanceof Error ? err.message : '添加电脑人失败' });
      }
    },

    removePlayer: async (targetPlayerId) => {
      try {
        await emitWithAck('room:remove_player', { targetPlayerId });
      } catch (err) {
        set({ errorMsg: err instanceof Error ? err.message : '移除玩家失败' });
      }
    },

    updateSettings: async (patch) => {
      try {
        await emitWithAck('room:settings', patch);
      } catch (err) {
        set({ errorMsg: err instanceof Error ? err.message : '更新设置失败' });
      }
    },

    startGame: async () => {
      try {
        await emitWithAck('game:start');
      } catch (err) {
        set({ errorMsg: err instanceof Error ? err.message : '开始游戏失败' });
      }
    },

    placeTile: async (tileId) => {
      try {
        await emitWithAck('game:place_tile', { tileId });
        set({ selectedTileId: null, hoveredTileId: null, errorMsg: null });
      } catch (err) {
        set({ errorMsg: err instanceof Error ? err.message : '落子失败' });
      }
    },

    replaceDeadTiles: async () => {
      try {
        await emitWithAck('game:replace_dead_tiles');
        showToast('已弃置死牌并自动补牌');
      } catch (err) {
        set({ errorMsg: err instanceof Error ? err.message : '换牌失败' });
      }
    },

    skipPlaceTile: async () => {
      try {
        await emitWithAck('game:skip_place_tile');
      } catch (err) {
        set({ errorMsg: err instanceof Error ? err.message : '跳过失败' });
      }
    },

    chooseNewChain: async (companyId) => {
      try {
        await emitWithAck('game:choose_new_chain', { companyId });
      } catch (err) {
        set({ errorMsg: err instanceof Error ? err.message : '选择公司失败' });
      }
    },

    chooseMergerSurvivor: async (companyId) => {
      try {
        await emitWithAck('game:choose_merger_survivor', { companyId });
      } catch (err) {
        set({ errorMsg: err instanceof Error ? err.message : '选择收购方失败' });
      }
    },

    chooseMergerDefunct: async (companyId) => {
      try {
        await emitWithAck('game:choose_merger_defunct', { companyId });
      } catch (err) {
        set({ errorMsg: err instanceof Error ? err.message : '选择结算顺序失败' });
      }
    },

    resolveMergerStock: async (payload) => {
      try {
        await emitWithAck('game:resolve_merger_stock', payload);
      } catch (err) {
        set({ errorMsg: err instanceof Error ? err.message : '处理股票失败' });
      }
    },

    buyStocks: async (purchases, declareGameOver = false) => {
      try {
        await emitWithAck('game:buy_stocks', { purchases, declareGameOver });
      } catch (err) {
        set({ errorMsg: err instanceof Error ? err.message : '购股失败' });
      }
    },
  };
});
