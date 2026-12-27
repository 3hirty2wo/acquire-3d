import React, { useState } from 'react';
import {
  BookOpen,
  Bot,
  ChevronLeft,
  ChevronRight,
  LogOut,
  RotateCcw,
  ScrollText,
  Shield,
  Users,
  X,
} from 'lucide-react';
import {
  COMPANIES,
  COMPANY_IDS,
  PRICE_BRACKETS,
  formatMoney,
  getSharePrice,
  getSharePriceByTier,
} from '@shared/constants';
import type { GamePhase } from '@shared/types';
import { useGameStore } from '../store/useGameStore';

const PHASE_TEXT: Record<GamePhase, string> = {
  lobby: '大厅准备中',
  place_tile: '落子阶段',
  choose_new_chain: '选择创立新公司',
  choose_merger_survivor: '并购：选定收购方',
  choose_merger_defunct: '并购：选择优先结算公司',
  resolve_merger_stock: '并购：处理被吞并股票',
  buy_stocks: '买股 / 结束回合',
  game_over: '终局清算完成',
};

export const Hud: React.FC = () => {
  const room = useGameStore((s) => s.room);
  const triggerCameraReset = useGameStore((s) => s.triggerCameraReset);
  const leaveRoom = useGameStore((s) => s.leaveRoom);

  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(false);
  const [showPriceChart, setShowPriceChart] = useState(false);

  if (!room || room.phase === 'lobby') return null;

  const actingPlayer = room.players.find((p) => p.id === room.actingPlayerId);
  const isMyTurn = room.actingPlayerId === room.myPlayerId;

  return (
    <>
      {/* 顶部简洁信息栏 */}
      <div className="fixed top-3 left-3 right-3 z-20 flex items-center justify-between gap-2 pointer-events-none">
        {/* 左上：房间与回合 */}
        <div className="flex items-center gap-2 rounded-xl bg-slate-900/80 backdrop-blur-md border border-slate-700/70 px-3 py-1.5 text-xs pointer-events-auto shadow-lg">
          <span className="font-mono font-bold text-amber-400 tracking-wider">{room.roomCode}</span>
          <span className="text-slate-600">|</span>
          <span className="text-slate-300">第 {room.turnNumber} 轮</span>
          <span className="text-slate-600 hidden sm:inline">|</span>
          <span className="text-slate-400 hidden sm:inline">余牌 {room.tileBagCount}</span>
        </div>

        {/* 中央：当前行动状态提示胶囊 */}
        <div
          className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-xs sm:text-sm font-semibold backdrop-blur-md border shadow-lg pointer-events-auto transition ${
            isMyTurn
              ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
              : 'bg-slate-900/80 border-slate-700/70 text-slate-200'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${isMyTurn ? 'bg-amber-400 animate-ping' : 'bg-sky-400'}`}
          />
          {actingPlayer ? (
            <span>
              {isMyTurn ? '轮到你' : `轮到 ${actingPlayer.name}`} · {PHASE_TEXT[room.phase]}
            </span>
          ) : (
            <span>{PHASE_TEXT[room.phase]}</span>
          )}
        </div>

        {/* 右上：视角复位 / 股价表 / 战况日志 / 退出 */}
        <div className="flex items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            onClick={triggerCameraReset}
            title="复位 3D 视角"
            className="rounded-xl bg-slate-900/80 hover:bg-slate-800 backdrop-blur-md border border-slate-700/70 p-2 text-slate-200 transition shadow-lg"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowPriceChart(true)}
            title="原版股价与分红表"
            className="rounded-xl bg-slate-900/80 hover:bg-slate-800 backdrop-blur-md border border-slate-700/70 px-2.5 py-2 text-xs text-slate-200 transition shadow-lg flex items-center gap-1"
          >
            <BookOpen className="w-4 h-4 text-amber-400" />
            <span className="hidden md:inline">股价表</span>
          </button>
          <button
            type="button"
            onClick={() => setRightOpen((v) => !v)}
            title="战况记录"
            className={`rounded-xl backdrop-blur-md border px-2.5 py-2 text-xs transition shadow-lg flex items-center gap-1 ${
              rightOpen
                ? 'bg-sky-500/25 border-sky-400/50 text-sky-200'
                : 'bg-slate-900/80 hover:bg-slate-800 border-slate-700/70 text-slate-200'
            }`}
          >
            <ScrollText className="w-4 h-4" />
            <span className="hidden md:inline">战况</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm('确定离开当前房间吗？（对局中记住房间号仍可重连）')) {
                void leaveRoom();
              }
            }}
            title="离开房间"
            className="rounded-xl bg-slate-900/80 hover:bg-rose-500/20 hover:text-rose-300 backdrop-blur-md border border-slate-700/70 p-2 text-slate-300 transition shadow-lg"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 左侧可折叠面板：玩家资产 + 7 家公司实时行情 */}
      <div className="fixed top-16 left-3 bottom-28 z-10 flex items-start pointer-events-none">
        {leftOpen ? (
          <div className="w-64 max-h-full flex flex-col gap-2.5 pointer-events-auto">
            {/* 玩家卡片 */}
            <div className="rounded-2xl bg-slate-900/80 backdrop-blur-md border border-slate-700/70 shadow-xl overflow-hidden flex flex-col">
              <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800 text-xs font-semibold text-slate-300">
                <span className="flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-amber-400" />
                  玩家资产
                </span>
                <button
                  type="button"
                  onClick={() => setLeftOpen(false)}
                  className="text-slate-400 hover:text-white p-0.5"
                  title="收起侧栏"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
              <div className="divide-y divide-slate-800/80 max-h-60 overflow-y-auto">
                {room.players.map((p) => {
                  const isActing = p.id === room.actingPlayerId;
                  const isSelf = p.id === room.myPlayerId;
                  const heldList = COMPANY_IDS.filter((cid) => p.stocks[cid] > 0);
                  return (
                    <div
                      key={p.id}
                      className={`px-3 py-2 text-xs transition ${
                        isActing ? 'bg-amber-500/12 border-l-2 border-amber-400' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {p.isBot && <Bot className="w-3.5 h-3.5 text-indigo-300 shrink-0" />}
                          <span className="font-semibold text-white truncate">{p.name}</span>
                          {isSelf && (
                            <span className="text-[10px] px-1 rounded bg-sky-500/25 text-sky-300 shrink-0">
                              我
                            </span>
                          )}
                          {!p.connected && !p.isBot && (
                            <span className="text-[10px] text-rose-400 shrink-0">离线</span>
                          )}
                        </div>
                        <span className="font-mono font-bold text-emerald-300 shrink-0">
                          {p.cash >= 0 ? formatMoney(p.cash) : '保密'}
                        </span>
                      </div>

                      {heldList.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {heldList.map((cid) => (
                            <span
                              key={cid}
                              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold"
                              style={{
                                backgroundColor: `${COMPANIES[cid].color}28`,
                                border: `1px solid ${COMPANIES[cid].color}77`,
                                color: '#f8fafc',
                              }}
                            >
                              <span
                                className="w-1.5 h-1.5 rounded-full"
                                style={{ backgroundColor: COMPANIES[cid].color }}
                              />
                              {COMPANIES[cid].name}×{p.stocks[cid]}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 7 家公司实时行情 */}
            <div className="rounded-2xl bg-slate-900/80 backdrop-blur-md border border-slate-700/70 shadow-xl overflow-hidden flex-1 min-h-0 flex flex-col">
              <div className="px-3 py-2 border-b border-slate-800 text-xs font-semibold text-slate-300 flex items-center justify-between">
                <span>7 家连锁公司</span>
                <span className="text-[10px] text-slate-500">规模 / 股价 / 余股</span>
              </div>
              <div className="divide-y divide-slate-800/70 overflow-y-auto">
                {COMPANY_IDS.map((cid) => {
                  const meta = COMPANIES[cid];
                  const comp = room.companies[cid];
                  const price = comp.active ? getSharePrice(cid, comp.size) : 0;
                  return (
                    <div
                      key={cid}
                      className={`px-3 py-1.5 flex items-center justify-between text-xs ${
                        comp.active ? 'opacity-100' : 'opacity-45'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: meta.color }}
                        />
                        <span className="font-semibold text-slate-100">{meta.name}</span>
                        <span className="text-[10px] text-slate-400">{meta.tierLabel}</span>
                        {comp.safe && (
                          <span title="安全公司（不可被吞并）" className="text-amber-400">
                            <Shield className="w-3 h-3 fill-amber-400/30" />
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[11px] text-slate-300 flex items-center gap-2">
                        <span>{comp.active ? `${comp.size}格` : '未建'}</span>
                        <span className="text-emerald-300 w-10 text-right">
                          {comp.active ? `$${price}` : '-'}
                        </span>
                        <span className="text-slate-400 w-6 text-right">{comp.sharesRemaining}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setLeftOpen(true)}
            className="pointer-events-auto rounded-xl bg-slate-900/80 hover:bg-slate-800 backdrop-blur-md border border-slate-700/70 px-2.5 py-2 text-xs text-slate-200 shadow-lg flex items-center gap-1"
          >
            <ChevronRight className="w-4 h-4 text-amber-400" />
            <span>资产/股市</span>
          </button>
        )}
      </div>

      {/* 右侧可折叠战况日志 */}
      {rightOpen && (
        <div className="fixed top-16 right-3 bottom-28 z-10 w-72 rounded-2xl bg-slate-900/85 backdrop-blur-md border border-slate-700/70 shadow-xl flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-800 text-xs font-semibold text-slate-200">
            <span className="flex items-center gap-1.5">
              <ScrollText className="w-3.5 h-3.5 text-sky-400" />
              实时战况
            </span>
            <button
              type="button"
              onClick={() => setRightOpen(false)}
              className="text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs">
            {[...room.logs].reverse().map((entry) => {
              const colorMap = {
                info: 'text-slate-300 border-slate-800 bg-slate-950/50',
                company: 'text-sky-200 border-sky-500/30 bg-sky-500/10',
                merger: 'text-orange-200 border-orange-500/40 bg-orange-500/15',
                bonus: 'text-emerald-200 border-emerald-500/40 bg-emerald-500/12',
                gameover: 'text-amber-200 border-amber-400/50 bg-amber-500/15',
              };
              return (
                <div
                  key={entry.id}
                  className={`rounded-lg border px-2.5 py-1.5 leading-relaxed ${
                    colorMap[entry.highlight ?? 'info']
                  }`}
                >
                  {entry.text}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 原版股价与分红对照表弹窗 */}
      {showPriceChart && (
        <div className="fixed inset-0 z-40 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800">
              <div>
                <h3 className="text-base font-bold text-white">原版股价与大小股东分红表</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  低档：大厦 / 豪华 · 中档：美国 / 世界 / 节庆 · 高档：大陆 / 帝国
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPriceChart(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-x-auto">
              <table className="w-full text-xs text-center border-collapse">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-800">
                    <th className="py-2 px-2">低档规模</th>
                    <th className="py-2 px-2">中档规模</th>
                    <th className="py-2 px-2">高档规模</th>
                    <th className="py-2 px-2 text-emerald-300">每股价格</th>
                    <th className="py-2 px-2 text-amber-300">大股东奖金(×10)</th>
                    <th className="py-2 px-2 text-sky-300">小股东奖金(×5)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-mono">
                  {[200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200].map((price) => {
                    const low = PRICE_BRACKETS.find((b) => getSharePriceByTier(0, b.minSize) === price);
                    const mid = PRICE_BRACKETS.find((b) => getSharePriceByTier(1, b.minSize) === price);
                    const high = PRICE_BRACKETS.find((b) => getSharePriceByTier(2, b.minSize) === price);
                    return (
                      <tr key={price} className="hover:bg-slate-800/40">
                        <td className="py-1.5 text-slate-300">{low?.label ?? '—'}</td>
                        <td className="py-1.5 text-slate-300">{mid?.label ?? '—'}</td>
                        <td className="py-1.5 text-slate-300">{high?.label ?? '—'}</td>
                        <td className="py-1.5 font-bold text-emerald-300">${price}</td>
                        <td className="py-1.5 text-amber-300">{formatMoney(price * 10)}</td>
                        <td className="py-1.5 text-sky-300">{formatMoney(price * 5)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="mt-3 text-[11px] text-slate-400 space-y-1">
                <div>• 满 11 格成为安全公司，永不被吞并；连接 2 家安全公司的牌为永久死牌可免费替换。</div>
                <div>• 终局触发条件：任意一家公司 ≥ 41 格，或场上所有在场公司均为安全公司（均 ≥ 11 格）。</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
