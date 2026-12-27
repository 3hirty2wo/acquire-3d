import React, { useEffect } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { ActionModals } from './components/ActionModals';
import { HandBar } from './components/HandBar';
import { Hud } from './components/Hud';
import { Lobby } from './components/Lobby';
import { BoardScene } from './scene/BoardScene';
import { useGameStore } from './store/useGameStore';

export const App: React.FC = () => {
  const connect = useGameStore((s) => s.connect);
  const room = useGameStore((s) => s.room);
  const errorMsg = useGameStore((s) => s.errorMsg);
  const toastMsg = useGameStore((s) => s.toastMsg);
  const clearError = useGameStore((s) => s.clearError);

  const isHqPreviewMode =
    typeof window !== 'undefined' && window.location.search.includes('preview=hq');

  useEffect(() => {
    connect();
  }, [connect]);

  return (
    <div className="w-screen h-screen relative overflow-hidden select-none">
      {/* 全屏 3D 悬浮棋盘（始终作为底层主视觉，无桌面） */}
      <BoardScene />

      {/* 未开局时显示建房 / 房间等待大厅（?preview=hq 检阅模式时隐藏大厅卡片方便 360° 查看 7 座模型） */}
      {!isHqPreviewMode && (!room || room.phase === 'lobby') && <Lobby />}

      {isHqPreviewMode && !room && (
        <div className="fixed top-4 left-4 z-30 flex items-center gap-2 rounded-xl bg-slate-900/85 backdrop-blur-md border border-slate-700 px-3.5 py-2 text-xs text-slate-200 shadow-xl">
          <span className="font-semibold text-amber-300">2023 新版 7 座酒店模型 360° 检阅</span>
          <a
            href="/"
            className="ml-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-2.5 py-1 transition"
          >
            返回大厅开黑
          </a>
        </div>
      )}

      {/* 对局中界面 */}
      <Hud />
      <HandBar />
      <ActionModals />

      {/* 全局错误提示条 */}
      {errorMsg && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-xl bg-rose-500/95 text-white px-4 py-2 text-xs sm:text-sm font-medium shadow-2xl">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
          <button type="button" onClick={clearError} className="ml-1 hover:opacity-80">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 轻量操作成功提示 */}
      {toastMsg && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 rounded-xl bg-emerald-500/95 text-slate-950 font-semibold px-4 py-2 text-xs sm:text-sm shadow-2xl">
          {toastMsg}
        </div>
      )}
    </div>
  );
};

export default App;
