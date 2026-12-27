import React, { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  Building2,
  Check,
  Eye,
  Flag,
  Minus,
  Plus,
  ShoppingCart,
  Trophy,
} from 'lucide-react';
import {
  COMPANIES,
  COMPANY_IDS,
  MAX_STOCKS_PER_TURN,
  formatMoney,
  getSharePrice,
} from '@shared/constants';
import type { CompanyId } from '@shared/types';
import { useGameStore } from '../store/useGameStore';

/** 阶段弹窗统一容器：支持一键“先看棋盘”临时收起到角落，方便旋转 3D 棋盘看清局势 */
const CollapsibleModal: React.FC<{
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}> = ({ title, subtitle, children }) => {
  const [minimized, setMinimized] = useState(false);

  if (minimized) {
    return (
      <div className="fixed bottom-24 right-4 z-30">
        <button
          type="button"
          onClick={() => setMinimized(false)}
          className="rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-4 py-2.5 text-sm shadow-2xl flex items-center gap-2 animate-bounce"
        >
          <Eye className="w-4 h-4" />
          回到决策：{title}
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-30 bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-slate-900/95 border border-slate-700/90 shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 py-3.5 border-b border-slate-800">
          <div>
            <h3 className="text-base font-bold text-white">{title}</h3>
            {subtitle && <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={() => setMinimized(true)}
            className="shrink-0 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 px-2.5 py-1 text-xs text-slate-200 flex items-center gap-1 transition"
          >
            <Eye className="w-3.5 h-3.5 text-sky-400" />
            先看棋盘
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
};

export const ActionModals: React.FC = () => {
  const room = useGameStore((s) => s.room);
  const chooseNewChain = useGameStore((s) => s.chooseNewChain);
  const chooseMergerSurvivor = useGameStore((s) => s.chooseMergerSurvivor);
  const chooseMergerDefunct = useGameStore((s) => s.chooseMergerDefunct);
  const resolveMergerStock = useGameStore((s) => s.resolveMergerStock);
  const buyStocks = useGameStore((s) => s.buyStocks);
  const startGame = useGameStore((s) => s.startGame);

  // 买股购物车状态
  const [cart, setCart] = useState<Partial<Record<CompanyId, number>>>({});
  // 并购股票处理状态
  const [sellCount, setSellCount] = useState(0);
  const [tradeCount, setTradeCount] = useState(0);

  const isMyAct = Boolean(room && room.actingPlayerId === room.myPlayerId);
  const me = room?.players.find((p) => p.id === room.myPlayerId);

  // 切换阶段或被吞并公司时重置本地输入
  useEffect(() => {
    setCart({});
  }, [room?.phase, room?.turnNumber, room?.currentPlayerIndex]);

  useEffect(() => {
    if (
      room?.phase === 'resolve_merger_stock' &&
      room.merger?.currentDefunctId &&
      me
    ) {
      const owned = me.stocks[room.merger.currentDefunctId];
      setSellCount(owned);
      setTradeCount(0);
    }
  }, [room?.phase, room?.merger?.currentDefunctId, room?.actingPlayerId]);

  if (!room || room.phase === 'lobby') return null;

  // 1) 创立新公司
  if (room.phase === 'choose_new_chain' && isMyAct) {
    const available = COMPANY_IDS.filter((id) => !room.companies[id].active);
    return (
      <CollapsibleModal
        title="创立新连锁公司"
        subtitle="挑选一家尚未成立的公司，你将免费获赠 1 股创始股票"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {available.map((cid) => {
            const meta = COMPANIES[cid];
            const comp = room.companies[cid];
            const startPrice = getSharePrice(cid, 2);
            const myOldShares = me?.stocks[cid] ?? 0;
            return (
              <button
                key={cid}
                type="button"
                onClick={() => void chooseNewChain(cid)}
                className="flex items-center justify-between rounded-xl bg-slate-950/75 hover:bg-slate-800 border border-slate-700/80 hover:border-amber-400/70 px-3.5 py-3 text-left transition group"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-8 h-8 rounded-lg flex items-center justify-center shadow-inner"
                    style={{ backgroundColor: meta.color, color: meta.textColor }}
                  >
                    <Building2 className="w-4 h-4" />
                  </span>
                  <div>
                    <div className="text-sm font-bold text-white group-hover:text-amber-300">
                      {meta.name}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {meta.tierLabel} · 2格起价 ${startPrice}
                    </div>
                  </div>
                </div>
                <div className="text-right text-[11px]">
                  <div className="text-slate-400">余 {comp.sharesRemaining} 股</div>
                  {myOldShares > 0 && (
                    <div className="text-amber-300 font-semibold">已有 {myOldShares} 股</div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </CollapsibleModal>
    );
  }

  // 2) 并购：平手选择幸存公司
  if (room.phase === 'choose_merger_survivor' && isMyAct && room.merger) {
    return (
      <CollapsibleModal
        title="并购平手 · 选定收购方"
        subtitle="多家公司规模相同，由你决定哪一家吞并其余公司"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {room.merger.survivorCandidates.map((cid) => {
            const meta = COMPANIES[cid];
            const comp = room.companies[cid];
            return (
              <button
                key={cid}
                type="button"
                onClick={() => void chooseMergerSurvivor(cid)}
                className="rounded-xl bg-slate-950/80 hover:bg-slate-800 border-2 px-4 py-3 text-left transition"
                style={{ borderColor: meta.color }}
              >
                <div className="text-sm font-bold text-white flex items-center gap-2">
                  <span
                    className="w-3 h-3 rounded-full"
                    style={{ backgroundColor: meta.color }}
                  />
                  {meta.name}（{comp.size} 格）
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  你持有 {me?.stocks[cid] ?? 0} 股 · 银行余 {comp.sharesRemaining} 股
                </div>
              </button>
            );
          })}
        </div>
      </CollapsibleModal>
    );
  }

  // 3) 并购：平手选择先结算哪一家被吞并公司
  if (room.phase === 'choose_merger_defunct' && isMyAct && room.merger) {
    return (
      <CollapsibleModal
        title="选择优先结算的被吞并公司"
        subtitle="以下被吞并公司规模相同，请选择先处理哪一家"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {room.merger.defunctCandidates.map((cid) => {
            const meta = COMPANIES[cid];
            const comp = room.companies[cid];
            return (
              <button
                key={cid}
                type="button"
                onClick={() => void chooseMergerDefunct(cid)}
                className="rounded-xl bg-slate-950/80 hover:bg-slate-800 border border-slate-700 hover:border-amber-400 px-4 py-3 text-left transition"
              >
                <div className="text-sm font-bold text-white flex items-center gap-2">
                  <span
                    className="w-3 h-3 rounded-full"
                    style={{ backgroundColor: meta.color }}
                  />
                  {meta.name}（{comp.size} 格）
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  当前每股 ${getSharePrice(cid, comp.size)}
                </div>
              </button>
            );
          })}
        </div>
      </CollapsibleModal>
    );
  }

  // 4) 并购：持股玩家决定卖 / 2换1 / 保留
  if (
    room.phase === 'resolve_merger_stock' &&
    isMyAct &&
    room.merger &&
    room.merger.currentDefunctId &&
    room.merger.survivorId &&
    me
  ) {
    const defunctId = room.merger.currentDefunctId;
    const survivorId = room.merger.survivorId;
    const defunctMeta = COMPANIES[defunctId];
    const survivorMeta = COMPANIES[survivorId];
    const owned = me.stocks[defunctId];
    const survivorRemaining = room.companies[survivorId].sharesRemaining;
    const maxTradePairs = Math.min(Math.floor(owned / 2), survivorRemaining);
    const maxTradeShares = maxTradePairs * 2;
    const holdCount = Math.max(0, owned - sellCount - tradeCount);
    const cashGain = sellCount * room.merger.currentDefunctPrice;
    const latestBonus = room.merger.recentBonuses[room.merger.recentBonuses.length - 1];

    const adjustTrade = (deltaPairs: number) => {
      const nextTrade = Math.max(0, Math.min(maxTradeShares, tradeCount + deltaPairs * 2));
      setTradeCount(nextTrade);
      if (sellCount + nextTrade > owned) {
        setSellCount(owned - nextTrade);
      }
    };

    const adjustSell = (delta: number) => {
      const maxSell = owned - tradeCount;
      setSellCount(Math.max(0, Math.min(maxSell, sellCount + delta)));
    };

    return (
      <CollapsibleModal
        title={`并购股票处理 · ${defunctMeta.name} → ${survivorMeta.name}`}
        subtitle={`你持有 ${owned} 股【${defunctMeta.name}】，收购价每股 $${room.merger.currentDefunctPrice}`}
      >
        <div className="space-y-4">
          {/* 展示刚才发放的大/小股东奖金 */}
          {latestBonus && latestBonus.companyId === defunctId && latestBonus.payouts.length > 0 && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs">
              <div className="font-semibold text-emerald-300 mb-1">
                【{defunctMeta.name}】大小股东分红已发放：
              </div>
              <div className="flex flex-wrap gap-2 text-emerald-100">
                {latestBonus.payouts.map((item, idx) => (
                  <span
                    key={idx}
                    className="rounded bg-emerald-500/20 px-2 py-0.5 font-medium"
                  >
                    {item.playerName} +{formatMoney(item.amount)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* 快捷按钮 */}
          <div className="flex gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                setTradeCount(0);
                setSellCount(owned);
              }}
              className="flex-1 rounded-lg bg-slate-800 hover:bg-slate-700 py-1.5 text-slate-200 border border-slate-700"
            >
              全部卖出
            </button>
            <button
              type="button"
              disabled={maxTradePairs === 0}
              onClick={() => {
                setTradeCount(maxTradeShares);
                setSellCount(owned - maxTradeShares);
              }}
              className="flex-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 py-1.5 text-slate-200 border border-slate-700"
            >
              尽量 2 换 1
            </button>
            <button
              type="button"
              onClick={() => {
                setTradeCount(0);
                setSellCount(0);
              }}
              className="flex-1 rounded-lg bg-slate-800 hover:bg-slate-700 py-1.5 text-slate-200 border border-slate-700"
            >
              全部保留
            </button>
          </div>

          {/* 2 换 1 调整 */}
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold text-white flex items-center gap-1.5">
                <ArrowRightLeft className="w-4 h-4 text-sky-400" />2 换 1 换成【{survivorMeta.name}】
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                银行余 {survivorRemaining} 股 · 换出 {tradeCount} 股 → 得 {tradeCount / 2} 股
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={tradeCount <= 0}
                onClick={() => adjustTrade(-1)}
                className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 flex items-center justify-center"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-8 text-center font-mono font-bold text-sky-300">
                {tradeCount}
              </span>
              <button
                type="button"
                disabled={tradeCount >= maxTradeShares}
                onClick={() => adjustTrade(1)}
                className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 flex items-center justify-center"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* 卖出套现调整 */}
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold text-white">
                卖出套现（+${room.merger.currentDefunctPrice}/股）
              </div>
              <div className="text-[11px] text-emerald-400 mt-0.5">
                可获得现金 {formatMoney(cashGain)}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={sellCount <= 0}
                onClick={() => adjustSell(-1)}
                className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 flex items-center justify-center"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-8 text-center font-mono font-bold text-emerald-300">
                {sellCount}
              </span>
              <button
                type="button"
                disabled={sellCount >= owned - tradeCount}
                onClick={() => adjustSell(1)}
                className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 flex items-center justify-center"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* 剩余保留提示 */}
          <div className="flex items-center justify-between text-xs text-slate-300 px-1">
            <span>保留等待重建：</span>
            <span className="font-mono font-bold text-amber-300">{holdCount} 股</span>
          </div>

          <button
            type="button"
            onClick={() =>
              void resolveMergerStock({
                sell: sellCount,
                trade: tradeCount,
                hold: holdCount,
              })
            }
            className="w-full rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2.5 text-sm transition flex items-center justify-center gap-1.5"
          >
            <Check className="w-4 h-4" />
            确认处理方案
          </button>
        </div>
      </CollapsibleModal>
    );
  }

  // 5) 买股阶段（支持买 0~3 股，或满足条件时宣布结束游戏）
  if (room.phase === 'buy_stocks' && isMyAct && me) {
    const activeIds = COMPANY_IDS.filter((cid) => room.companies[cid].active);
    const totalSelected = COMPANY_IDS.reduce((sum, cid) => sum + (cart[cid] ?? 0), 0);
    const totalCost = COMPANY_IDS.reduce((sum, cid) => {
      const qty = cart[cid] ?? 0;
      if (qty === 0) return sum;
      return sum + qty * getSharePrice(cid, room.companies[cid].size);
    }, 0);

    const adjustCart = (cid: CompanyId, delta: number) => {
      const current = cart[cid] ?? 0;
      const next = current + delta;
      if (next < 0) return;
      if (delta > 0) {
        if (totalSelected >= MAX_STOCKS_PER_TURN) return;
        if (next > room.companies[cid].sharesRemaining) return;
        const unitPrice = getSharePrice(cid, room.companies[cid].size);
        if (totalCost + unitPrice > me.cash) return;
      }
      setCart((prev) => ({ ...prev, [cid]: next }));
    };

    return (
      <CollapsibleModal
        title="购买股票（最多 3 股）"
        subtitle={`当前现金 ${formatMoney(me.cash)} · 已选 ${totalSelected} / ${MAX_STOCKS_PER_TURN} 股`}
      >
        <div className="space-y-3">
          {activeIds.length === 0 ? (
            <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-4 text-center text-xs text-slate-400">
              棋盘上暂时还没有已成立的连锁公司，直接结束回合即可。
            </div>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {activeIds.map((cid) => {
                const meta = COMPANIES[cid];
                const comp = room.companies[cid];
                const price = getSharePrice(cid, comp.size);
                const qty = cart[cid] ?? 0;
                const canAdd =
                  totalSelected < MAX_STOCKS_PER_TURN &&
                  qty < comp.sharesRemaining &&
                  totalCost + price <= me.cash;

                return (
                  <div
                    key={cid}
                    className="flex items-center justify-between rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-3 h-8 rounded-full"
                        style={{ backgroundColor: meta.color }}
                      />
                      <div>
                        <div className="text-sm font-bold text-white flex items-center gap-1.5">
                          {meta.name}
                          <span className="text-[11px] font-normal text-slate-400">
                            {comp.size}格
                          </span>
                          {comp.safe && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                              安全
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          股价 <span className="text-emerald-300 font-mono font-semibold">${price}</span> · 银行余 {comp.sharesRemaining} 股 · 你有 {me.stocks[cid]} 股
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={qty <= 0}
                        onClick={() => adjustCart(cid, -1)}
                        className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 flex items-center justify-center"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-6 text-center font-mono font-bold text-amber-300">
                        {qty}
                      </span>
                      <button
                        type="button"
                        disabled={!canAdd}
                        onClick={() => adjustCart(cid, 1)}
                        className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 flex items-center justify-center"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 合计与按钮 */}
          <div className="pt-3 border-t border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">本回合购股花费：</span>
              <span className="font-mono text-sm font-bold text-emerald-300">
                {formatMoney(totalCost)}（余 {formatMoney(me.cash - totalCost)}）
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => void buyStocks(cart, false)}
                className="flex-1 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2.5 text-sm transition flex items-center justify-center gap-1.5"
              >
                <ShoppingCart className="w-4 h-4" />
                {totalSelected > 0 ? `购入 ${totalSelected} 股并结束回合` : '不买股，结束回合'}
              </button>

              {room.canDeclareGameOver && (
                <button
                  type="button"
                  onClick={() => void buyStocks(cart, true)}
                  className="rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-bold px-4 py-2.5 text-sm transition flex items-center justify-center gap-1.5 shadow-lg shadow-rose-500/20"
                >
                  <Flag className="w-4 h-4" />
                  宣布结束游戏
                </button>
              )}
            </div>
          </div>
        </div>
      </CollapsibleModal>
    );
  }

  // 6) 终局大清算排行榜
  if (room.phase === 'game_over' && room.finalStandings) {
    const isHost = Boolean(me?.isHost);
    return (
      <CollapsibleModal
        title="终局大清算 · 最终排行"
        subtitle="所有在场公司已完成大小股东分红与股票折现"
      >
        <div className="space-y-4">
          <div className="space-y-2">
            {room.finalStandings.map((item) => (
              <div
                key={item.playerId}
                className={`rounded-xl px-4 py-3 border flex items-center justify-between ${
                  item.rank === 1
                    ? 'bg-amber-500/15 border-amber-400/60'
                    : 'bg-slate-950/70 border-slate-800'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center font-black text-xs ${
                      item.rank === 1
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {item.rank === 1 ? <Trophy className="w-4 h-4" /> : item.rank}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white">{item.playerName}</div>
                    <div className="text-[11px] text-slate-400">
                      原现金 {formatMoney(item.cashBeforeLiquidation)} · 终局分红 +{formatMoney(item.bonusEarned)} · 股票折现 +{formatMoney(item.stockValue)}
                    </div>
                  </div>
                </div>
                <div className="font-mono text-base font-black text-emerald-300">
                  {formatMoney(item.totalCash)}
                </div>
              </div>
            ))}
          </div>

          {isHost ? (
            <button
              type="button"
              onClick={() => void startGame()}
              className="w-full rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2.5 text-sm transition"
            >
              再来一局
            </button>
          ) : (
            <div className="text-center text-xs text-slate-400">等待房主决定是否再来一局...</div>
          )}
        </div>
      </CollapsibleModal>
    );
  }

  return null;
};
