import React, { useState } from 'react';
import { Bot, Check, Copy, Crown, Eye, EyeOff, LogOut, Play, Plus, Trash2, Users } from 'lucide-react';
import { MAX_PLAYERS, MIN_PLAYERS } from '@shared/constants';
import { useGameStore } from '../store/useGameStore';

export const Lobby: React.FC = () => {
  const connected = useGameStore((s) => s.connected);
  const room = useGameStore((s) => s.room);
  const savedName = useGameStore((s) => s.savedName);
  const createRoom = useGameStore((s) => s.createRoom);
  const joinRoom = useGameStore((s) => s.joinRoom);
  const leaveRoom = useGameStore((s) => s.leaveRoom);
  const addBot = useGameStore((s) => s.addBot);
  const removePlayer = useGameStore((s) => s.removePlayer);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const startGame = useGameStore((s) => s.startGame);

  const [name, setName] = useState(savedName || '老大');
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);

  // 未加入房间：入口卡片（背景透出 3D 悬浮空棋盘）
  if (!room) {
    return (
      <div className="fixed inset-0 z-20 flex items-center justify-center p-4 pointer-events-none">
        <div className="w-full max-w-md rounded-2xl bg-slate-900/85 backdrop-blur-xl border border-slate-700/70 shadow-2xl p-6 pointer-events-auto">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-semibold tracking-widest uppercase text-amber-400">
              ACQUIRE · 3D 联机版
            </span>
            <span
              className={`text-xs px-2 py-0.5 rounded-full flex items-center gap-1.5 ${
                connected
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-emerald-400' : 'bg-rose-400 animate-pulse'}`}
              />
              {connected ? '服务已连接' : '正在连接...'}
            </span>
          </div>

          <h1 className="text-2xl font-bold text-white tracking-tight">并购风云</h1>
          <p className="text-sm text-slate-400 mt-1 mb-5">
            经典商业并购桌游 · 悬空 3D 棋盘 · 2~6 人开黑（支持加电脑人试玩）
          </p>

          <label className="block text-xs font-medium text-slate-300 mb-1.5">你的昵称</label>
          <input
            type="text"
            value={name}
            maxLength={16}
            onChange={(e) => setName(e.target.value)}
            placeholder="输入昵称"
            className="w-full rounded-xl bg-slate-950/70 border border-slate-700 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 transition"
          />

          <button
            type="button"
            disabled={!connected}
            onClick={() => void createRoom(name)}
            className="mt-4 w-full rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-bold py-2.5 text-sm shadow-lg shadow-amber-500/20 transition flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            创建新房间
          </button>

          <div className="my-5 flex items-center gap-3 text-xs text-slate-500">
            <div className="flex-1 h-px bg-slate-800" />
            <span>或者输入房间号加入朋友的局</span>
            <div className="flex-1 h-px bg-slate-800" />
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={joinCode}
              maxLength={6}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="4 位房间号，如 AB3K"
              className="flex-1 rounded-xl bg-slate-950/70 border border-slate-700 px-3.5 py-2.5 text-sm uppercase tracking-widest text-white placeholder-slate-500 focus:outline-none focus:border-sky-400 transition"
            />
            <button
              type="button"
              disabled={!connected || joinCode.trim().length < 3}
              onClick={() => void joinRoom(joinCode, name)}
              className="rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 font-bold px-5 text-sm transition"
            >
              加入
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 已进房间，处于等待大厅
  const me = room.players.find((p) => p.id === room.myPlayerId);
  const isHost = Boolean(me?.isHost);
  const canStart = room.players.length >= MIN_PLAYERS;

  const copyRoomCode = async () => {
    try {
      await navigator.clipboard.writeText(room.roomCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center p-4 pointer-events-none">
      <div className="w-full max-w-lg rounded-2xl bg-slate-900/88 backdrop-blur-xl border border-slate-700/80 shadow-2xl p-6 pointer-events-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-xs text-slate-400">房间号（发给朋友即可加入）</div>
            <div className="flex items-center gap-2.5 mt-1">
              <span className="text-3xl font-black tracking-[0.22em] text-amber-400 font-mono">
                {room.roomCode}
              </span>
              <button
                type="button"
                onClick={() => void copyRoomCode()}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 px-2.5 py-1 text-xs text-slate-200 transition"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? '已复制' : '复制'}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void leaveRoom()}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-800/80 hover:bg-rose-500/20 hover:text-rose-300 border border-slate-700 px-3 py-1.5 text-xs text-slate-300 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            退出
          </button>
        </div>

        {/* 玩家名单 */}
        <div className="mt-5">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span className="inline-flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              房间成员（{room.players.length} / {MAX_PLAYERS}）
            </span>
            <span>支持 2~6 人开黑</span>
          </div>

          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {room.players.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-xl bg-slate-950/65 border border-slate-800 px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2.5">
                  {p.isBot ? (
                    <span className="w-7 h-7 rounded-lg bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-300">
                      <Bot className="w-4 h-4" />
                    </span>
                  ) : (
                    <span className="w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-400/30 flex items-center justify-center text-amber-300 font-bold text-xs">
                      {p.name.slice(0, 1)}
                    </span>
                  )}
                  <div>
                    <div className="text-sm font-semibold text-white flex items-center gap-1.5">
                      {p.name}
                      {p.id === room.myPlayerId && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300">
                          你
                        </span>
                      )}
                      {p.isHost && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                          <Crown className="w-3 h-3" /> 房主
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {p.isBot ? '自动电脑玩家' : p.connected ? '在线准备中' : '离线（可重连）'}
                    </div>
                  </div>
                </div>

                {isHost && p.id !== room.myPlayerId && (
                  <button
                    type="button"
                    onClick={() => void removePlayer(p.id)}
                    title="移出房间"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* 房间设置与开始按钮 */}
        <div className="mt-5 pt-4 border-t border-slate-800 space-y-3">
          <div className="flex items-center justify-between rounded-xl bg-slate-950/50 border border-slate-800/80 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              {room.settings.publicHoldings ? (
                <Eye className="w-4 h-4 text-emerald-400" />
              ) : (
                <EyeOff className="w-4 h-4 text-amber-400" />
              )}
              <div>
                <div className="font-medium text-slate-200">
                  {room.settings.publicHoldings ? '公开现金与持股' : '隐藏他人现金与持股'}
                </div>
                <div className="text-[11px] text-slate-400">
                  无论哪种模式，手牌永远只给自己看
                </div>
              </div>
            </div>
            {isHost && (
              <button
                type="button"
                onClick={() =>
                  void updateSettings({ publicHoldings: !room.settings.publicHoldings })
                }
                className="text-xs px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 transition"
              >
                切换
              </button>
            )}
          </div>

          {isHost ? (
            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={room.players.length >= MAX_PLAYERS}
                onClick={() => void addBot()}
                className="flex-1 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 disabled:opacity-40 border border-indigo-400/40 text-indigo-200 font-semibold py-2.5 text-sm transition flex items-center justify-center gap-1.5"
              >
                <Bot className="w-4 h-4" />
                + 添加电脑人
              </button>
              <button
                type="button"
                disabled={!canStart}
                onClick={() => void startGame()}
                className="flex-[1.3] rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-bold py-2.5 text-sm shadow-lg shadow-amber-500/20 transition flex items-center justify-center gap-1.5"
              >
                <Play className="w-4 h-4 fill-current" />
                {canStart ? '开始游戏' : '再加 1 人即可开局'}
              </button>
            </div>
          ) : (
            <div className="text-center text-xs text-slate-400 py-2">
              等待房主开始游戏...
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
