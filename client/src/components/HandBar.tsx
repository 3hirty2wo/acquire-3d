import React from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, SkipForward } from 'lucide-react';
import { COMPANIES } from '@shared/constants';
import type { TilePlayability } from '@shared/types';
import { useGameStore } from '../store/useGameStore';

function describeHint(hint?: TilePlayability): { label: string; dotColor: string } {
  if (!hint) return { label: '预览落点', dotColor: '#64748b' };
  if (!hint.playable) {
    return hint.reason === 'dead_safe_merge'
      ? { label: '永久死牌（可换牌）', dotColor: '#ef4444' }
      : { label: '7家已满，暂不可落', dotColor: '#f59e0b' };
  }
  switch (hint.action) {
    case 'independent':
      return { label: '独立落子', dotColor: '#38bdf8' };
    case 'found':
      return { label: '创立新公司！', dotColor: '#fbbf24' };
    case 'grow':
      return {
        label: `扩建【${COMPANIES[hint.companyId].name}】`,
        dotColor: COMPANIES[hint.companyId].color,
      };
    case 'merge':
      return {
        label: `触发并购（${hint.companies.map((c) => COMPANIES[c].name).join('+')}）`,
        dotColor: '#f97316',
      };
  }
}

export const HandBar: React.FC = () => {
  const room = useGameStore((s) => s.room);
  const selectedTileId = useGameStore((s) => s.selectedTileId);
  const hoveredTileId = useGameStore((s) => s.hoveredTileId);
  const setSelectedTile = useGameStore((s) => s.setSelectedTile);
  const setHoveredTile = useGameStore((s) => s.setHoveredTile);
  const placeTile = useGameStore((s) => s.placeTile);
  const replaceDeadTiles = useGameStore((s) => s.replaceDeadTiles);
  const skipPlaceTile = useGameStore((s) => s.skipPlaceTile);

  if (!room || room.phase === 'lobby' || room.phase === 'game_over') return null;

  const me = room.players.find((p) => p.id === room.myPlayerId);
  const hand = me?.hand ?? [];
  const isMyPlaceTurn = room.phase === 'place_tile' && room.actingPlayerId === room.myPlayerId;

  const hasDeadTile = hand.some((tid) => {
    const h = room.handHints[tid];
    return h && !h.playable && h.reason === 'dead_safe_merge';
  });

  const hasAnyPlayable = hand.some((tid) => room.handHints[tid]?.playable);

  const activePreviewId = hoveredTileId || selectedTileId;
  const activeHint = activePreviewId ? room.handHints[activePreviewId] : undefined;
  const activeDesc = activePreviewId ? describeHint(activeHint) : null;

  return (
    <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2 max-w-[96vw]">
      {/* 落子操作提示条 */}
      {(activeDesc || (isMyPlaceTurn && (hasDeadTile || !hasAnyPlayable))) && (
        <div className="flex flex-wrap items-center justify-center gap-2 rounded-full bg-slate-900/90 backdrop-blur-md border border-slate-700/80 px-4 py-1.5 text-xs shadow-xl">
          {activePreviewId && activeDesc && (
            <span className="flex items-center gap-1.5 text-slate-200">
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: activeDesc.dotColor }}
              />
              <span className="font-mono font-bold text-white">{activePreviewId}</span>
              <span>· {activeDesc.label}</span>
            </span>
          )}

          {isMyPlaceTurn && selectedTileId && room.handHints[selectedTileId]?.playable && (
            <button
              type="button"
              onClick={() => void placeTile(selectedTileId)}
              className="ml-1 inline-flex items-center gap-1 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-3 py-1 transition"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              确认落子 {selectedTileId}
            </button>
          )}

          {isMyPlaceTurn && hasDeadTile && (
            <button
              type="button"
              onClick={() => void replaceDeadTiles()}
              className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/50 text-rose-200 font-semibold px-3 py-1 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              一键换掉死牌
            </button>
          )}

          {isMyPlaceTurn && !hasAnyPlayable && !hasDeadTile && (
            <button
              type="button"
              onClick={() => void skipPlaceTile()}
              className="inline-flex items-center gap-1 rounded-full bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold px-3 py-1 transition"
            >
              <SkipForward className="w-3.5 h-3.5" />
              无合法牌可落，直接买股
            </button>
          )}
        </div>
      )}

      {/* 底部原版黑色板块手牌架 */}
      <div className="flex items-center gap-2 rounded-2xl bg-slate-900/85 backdrop-blur-xl border border-slate-700/80 px-3 py-2.5 shadow-2xl">
        <div className="hidden sm:flex flex-col pr-2 border-r border-slate-700/80 text-right">
          <span className="text-[11px] font-semibold text-slate-300">我的手牌</span>
          <span className="text-[10px] text-slate-500">
            {isMyPlaceTurn ? '点选落子' : '悬停预览'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {hand.length === 0 ? (
            <span className="text-xs text-slate-500 px-4">暂无手牌</span>
          ) : (
            hand.map((tileId) => {
              const hint = room.handHints[tileId];
              const { dotColor } = describeHint(hint);
              const isSelected = selectedTileId === tileId;
              const isDisabled = Boolean(hint && !hint.playable);

              return (
                <button
                  key={tileId}
                  type="button"
                  onMouseEnter={() => setHoveredTile(tileId)}
                  onMouseLeave={() => setHoveredTile(null)}
                  onClick={() => {
                    if (isSelected && isMyPlaceTurn && hint?.playable) {
                      void placeTile(tileId);
                    } else {
                      setSelectedTile(isSelected ? null : tileId);
                    }
                  }}
                  className={`relative w-12 h-14 sm:w-14 sm:h-16 rounded-xl font-mono font-extrabold text-sm sm:text-base transition-all flex flex-col items-center justify-center border-2 select-none ${
                    isSelected
                      ? 'bg-slate-800 border-amber-400 text-amber-300 -translate-y-2 shadow-lg shadow-amber-500/25'
                      : isDisabled
                        ? 'bg-slate-950/70 border-rose-500/40 text-slate-500'
                        : 'bg-[#171b24] hover:bg-slate-800 border-slate-700 hover:border-slate-500 text-slate-100 hover:-translate-y-1 shadow-md'
                  }`}
                >
                  {/* 右上角动作类型色点 */}
                  <span
                    className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full"
                    style={{ backgroundColor: dotColor }}
                  />
                  <span>{tileId}</span>
                  {isDisabled && (
                    <AlertTriangle className="w-3 h-3 text-rose-400 mt-0.5" />
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
