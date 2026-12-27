import crypto from 'crypto';
import type { Server, Socket } from 'socket.io';
import type {
  BuyStocksPayload,
  ChooseCompanyPayload,
  CreateRoomPayload,
  GameSettings,
  JoinRoomPayload,
  MergerStockDecisionPayload,
  PlaceTilePayload,
} from '../shared/types';
import { pickBotName, runBotStep } from './bot';
import { GameEngine } from './game/engine';

interface RoomRecord {
  engine: GameEngine;
  socketByPlayerId: Map<string, string>;
  botTimer: NodeJS.Timeout | null;
  lastActiveAt: number;
}

interface SocketSession {
  roomCode: string;
  playerId: string;
}

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class RoomManager {
  private readonly io: Server;
  private readonly rooms = new Map<string, RoomRecord>();
  private readonly sessions = new Map<string, SocketSession>();
  private readonly cleanupInterval: NodeJS.Timeout;

  constructor(io: Server) {
    this.io = io;
    // 每 15 分钟清理超过 2 小时无人活跃的旧房间，省内存
    this.cleanupInterval = setInterval(() => {
      const now = Date.now();
      for (const [code, room] of this.rooms.entries()) {
        const hasConnectedHuman = room.engine.players.some((p) => !p.isBot && p.connected);
        if (!hasConnectedHuman && now - room.lastActiveAt > 2 * 60 * 60 * 1000) {
          if (room.botTimer) clearTimeout(room.botTimer);
          this.rooms.delete(code);
        }
      }
    }, 15 * 60 * 1000);
  }

  public dispose(): void {
    clearInterval(this.cleanupInterval);
    for (const room of this.rooms.values()) {
      if (room.botTimer) clearTimeout(room.botTimer);
    }
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return crypto.randomBytes(2).toString('hex').toUpperCase();
  }

  public registerSocket(socket: Socket): void {
    socket.on('room:create', (payload: CreateRoomPayload, cb?: (res: unknown) => void) => {
      this.handleSafely(socket, cb, () => {
        const code = this.generateRoomCode();
        const engine = new GameEngine(code);
        const room: RoomRecord = {
          engine,
          socketByPlayerId: new Map(),
          botTimer: null,
          lastActiveAt: Date.now(),
        };
        this.rooms.set(code, room);

        const playerId = crypto.randomUUID();
        const token = payload.token || crypto.randomUUID();
        engine.addPlayer({ id: playerId, token, name: payload.playerName });
        this.bindSocketToPlayer(socket, room, playerId);
        this.broadcastRoom(room);

        return { ok: true, roomCode: code, playerId, token };
      });
    });

    socket.on('room:join', (payload: JoinRoomPayload, cb?: (res: unknown) => void) => {
      this.handleSafely(socket, cb, () => {
        const code = (payload.roomCode || '').trim().toUpperCase();
        const room = this.rooms.get(code);
        if (!room) {
          throw new Error(`找不到房间 ${code}，请核对房间号`);
        }

        const token = payload.token || crypto.randomUUID();
        // 支持凭证断线重连
        const existing = room.engine.getPlayerByToken(token);
        if (existing) {
          existing.connected = true;
          this.bindSocketToPlayer(socket, room, existing.id);
          room.engine.addLog(`${existing.name} 重新连回房间`);
          this.broadcastRoom(room);
          return { ok: true, roomCode: code, playerId: existing.id, token, reconnected: true };
        }

        const playerId = crypto.randomUUID();
        room.engine.addPlayer({ id: playerId, token, name: payload.playerName });
        this.bindSocketToPlayer(socket, room, playerId);
        this.broadcastRoom(room);

        return { ok: true, roomCode: code, playerId, token, reconnected: false };
      });
    });

    socket.on('room:leave', (_payload: unknown, cb?: (res: unknown) => void) => {
      this.handleSafely(socket, cb, () => {
        const session = this.sessions.get(socket.id);
        if (!session) return { ok: true };
        const room = this.rooms.get(session.roomCode);
        this.sessions.delete(socket.id);
        socket.leave(session.roomCode);
        if (room) {
          room.socketByPlayerId.delete(session.playerId);
          if (room.engine.phase === 'lobby') {
            room.engine.removePlayerInLobby(session.playerId);
          } else {
            const p = room.engine.getPlayerById(session.playerId);
            if (p) p.connected = false;
          }
          if (room.engine.players.every((p) => p.isBot)) {
            if (room.botTimer) clearTimeout(room.botTimer);
            this.rooms.delete(session.roomCode);
          } else {
            this.broadcastRoom(room);
          }
        }
        return { ok: true };
      });
    });

    socket.on('room:add_bot', (_payload: unknown, cb?: (res: unknown) => void) => {
      this.handleSafely(socket, cb, () => {
        const { room, playerId } = this.requireSession(socket);
        const me = room.engine.getPlayerById(playerId);
        if (!me?.isHost) throw new Error('只有房主可以添加电脑人');
        const botName = pickBotName(room.engine.players.map((p) => p.name));
        room.engine.addPlayer({
          id: `bot-${crypto.randomUUID().slice(0, 8)}`,
          token: `bot-${crypto.randomUUID()}`,
          name: botName,
          isBot: true,
        });
        this.broadcastRoom(room);
        return { ok: true };
      });
    });

    socket.on('room:remove_player', (payload: { targetPlayerId: string }, cb?: (res: unknown) => void) => {
      this.handleSafely(socket, cb, () => {
        const { room, playerId } = this.requireSession(socket);
        const me = room.engine.getPlayerById(playerId);
        if (!me?.isHost) throw new Error('只有房主可以移除玩家');
        if (payload.targetPlayerId === playerId) throw new Error('不能移除自己');
        const targetSocketId = room.socketByPlayerId.get(payload.targetPlayerId);
        room.engine.removePlayerInLobby(payload.targetPlayerId);
        room.socketByPlayerId.delete(payload.targetPlayerId);
        if (targetSocketId) {
          this.sessions.delete(targetSocketId);
          this.io.to(targetSocketId).emit('room:kicked', { message: '你已被房主移出房间' });
        }
        this.broadcastRoom(room);
        return { ok: true };
      });
    });

    socket.on('room:settings', (payload: Partial<GameSettings>, cb?: (res: unknown) => void) => {
      this.handleSafely(socket, cb, () => {
        const { room, playerId } = this.requireSession(socket);
        room.engine.updateSettings(playerId, payload);
        this.broadcastRoom(room);
        return { ok: true };
      });
    });

    socket.on('game:start', (_payload: unknown, cb?: (res: unknown) => void) => {
      this.handleSafely(socket, cb, () => {
        const { room, playerId } = this.requireSession(socket);
        room.engine.startGame(playerId);
        this.broadcastRoom(room);
        this.scheduleBotIfNeeded(room);
        return { ok: true };
      });
    });

    socket.on('game:place_tile', (payload: PlaceTilePayload, cb?: (res: unknown) => void) => {
      this.handleSafely(socket, cb, () => {
        const { room, playerId } = this.requireSession(socket);
        room.engine.placeTile(playerId, payload.tileId);
        this.broadcastRoom(room);
        this.scheduleBotIfNeeded(room);
        return { ok: true };
      });
    });

    socket.on('game:replace_dead_tiles', (_payload: unknown, cb?: (res: unknown) => void) => {
      this.handleSafely(socket, cb, () => {
        const { room, playerId } = this.requireSession(socket);
        const discarded = room.engine.replaceDeadTiles(playerId);
        this.broadcastRoom(room);
        return { ok: true, discarded };
      });
    });

    socket.on('game:skip_place_tile', (_payload: unknown, cb?: (res: unknown) => void) => {
      this.handleSafely(socket, cb, () => {
        const { room, playerId } = this.requireSession(socket);
        room.engine.skipPlaceTile(playerId);
        this.broadcastRoom(room);
        this.scheduleBotIfNeeded(room);
        return { ok: true };
      });
    });

    socket.on('game:choose_new_chain', (payload: ChooseCompanyPayload, cb?: (res: unknown) => void) => {
      this.handleSafely(socket, cb, () => {
        const { room, playerId } = this.requireSession(socket);
        room.engine.chooseNewChain(playerId, payload.companyId);
        this.broadcastRoom(room);
        this.scheduleBotIfNeeded(room);
        return { ok: true };
      });
    });

    socket.on('game:choose_merger_survivor', (payload: ChooseCompanyPayload, cb?: (res: unknown) => void) => {
      this.handleSafely(socket, cb, () => {
        const { room, playerId } = this.requireSession(socket);
        room.engine.chooseMergerSurvivor(playerId, payload.companyId);
        this.broadcastRoom(room);
        this.scheduleBotIfNeeded(room);
        return { ok: true };
      });
    });

    socket.on('game:choose_merger_defunct', (payload: ChooseCompanyPayload, cb?: (res: unknown) => void) => {
      this.handleSafely(socket, cb, () => {
        const { room, playerId } = this.requireSession(socket);
        room.engine.chooseMergerDefunct(playerId, payload.companyId);
        this.broadcastRoom(room);
        this.scheduleBotIfNeeded(room);
        return { ok: true };
      });
    });

    socket.on('game:resolve_merger_stock', (payload: MergerStockDecisionPayload, cb?: (res: unknown) => void) => {
      this.handleSafely(socket, cb, () => {
        const { room, playerId } = this.requireSession(socket);
        room.engine.resolveMergerStock(playerId, payload);
        this.broadcastRoom(room);
        this.scheduleBotIfNeeded(room);
        return { ok: true };
      });
    });

    socket.on('game:buy_stocks', (payload: BuyStocksPayload, cb?: (res: unknown) => void) => {
      this.handleSafely(socket, cb, () => {
        const { room, playerId } = this.requireSession(socket);
        room.engine.buyStocks(playerId, payload.purchases ?? {}, Boolean(payload.declareGameOver));
        this.broadcastRoom(room);
        this.scheduleBotIfNeeded(room);
        return { ok: true };
      });
    });

    socket.on('disconnect', () => {
      const session = this.sessions.get(socket.id);
      if (!session) return;
      this.sessions.delete(socket.id);
      const room = this.rooms.get(session.roomCode);
      if (!room) return;

      // 仅当此 socket 仍是该玩家当前绑定的连接时才标为离线
      if (room.socketByPlayerId.get(session.playerId) === socket.id) {
        room.socketByPlayerId.delete(session.playerId);
        const p = room.engine.getPlayerById(session.playerId);
        if (p) {
          p.connected = false;
          this.broadcastRoom(room);
        }
      }
    });
  }

  private bindSocketToPlayer(socket: Socket, room: RoomRecord, playerId: string): void {
    // 清理该 socket 之前的会话
    const prev = this.sessions.get(socket.id);
    if (prev && prev.roomCode !== room.engine.roomCode) {
      socket.leave(prev.roomCode);
    }
    room.socketByPlayerId.set(playerId, socket.id);
    this.sessions.set(socket.id, { roomCode: room.engine.roomCode, playerId });
    socket.join(room.engine.roomCode);
    room.lastActiveAt = Date.now();
  }

  private requireSession(socket: Socket): { room: RoomRecord; playerId: string } {
    const session = this.sessions.get(socket.id);
    if (!session) throw new Error('尚未加入任何房间');
    const room = this.rooms.get(session.roomCode);
    if (!room) throw new Error('房间已关闭');
    room.lastActiveAt = Date.now();
    return { room, playerId: session.playerId };
  }

  private broadcastRoom(room: RoomRecord): void {
    room.lastActiveAt = Date.now();
    for (const [playerId, socketId] of room.socketByPlayerId.entries()) {
      const view = room.engine.getViewForPlayer(playerId);
      this.io.to(socketId).emit('room:state', view);
    }
  }

  private scheduleBotIfNeeded(room: RoomRecord): void {
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
    const actingId = room.engine.actingPlayerId;
    if (!actingId) return;
    const acting = room.engine.getPlayerById(actingId);
    if (!acting?.isBot) return;

    room.botTimer = setTimeout(() => {
      room.botTimer = null;
      try {
        const acted = runBotStep(room.engine);
        if (acted) {
          this.broadcastRoom(room);
          this.scheduleBotIfNeeded(room);
        }
      } catch (err) {
        console.error('[Bot Error]', err);
      }
    }, 750);
  }

  private handleSafely(
    _socket: Socket,
    cb: ((res: unknown) => void) | undefined,
    fn: () => unknown,
  ): void {
    try {
      const result = fn();
      if (typeof cb === 'function') cb(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : '操作失败';
      if (typeof cb === 'function') {
        cb({ ok: false, error: message });
      }
    }
  }
}
