import React, { useEffect, useMemo, useRef } from 'react';
import { OrbitControls } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { COMPANY_IDS } from '@shared/constants';
import type { CompanyId, CompanyState } from '@shared/types';
import { useGameStore } from '../store/useGameStore';
import { BoardBase } from './BoardBase';
import { CompanyHQ } from './CompanyHQ';
import { PreviewTile, TilePiece } from './TilePiece';

const PREVIEW_HQ_SLOTS: { id: CompanyId; tileId: string }[] = [
  { id: 'continental', tileId: '2D' },
  { id: 'luxor', tileId: '4F' },
  { id: 'worldwide', tileId: '5D' },
  { id: 'tower', tileId: '7F' },
  { id: 'american', tileId: '8D' },
  { id: 'festival', tileId: '10F' },
  { id: 'imperial', tileId: '11D' },
];

const DEFAULT_CAM_POS: [number, number, number] = [0, 12.6, 10.2];

const CameraRig: React.FC = () => {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const { camera } = useThree();
  const cameraResetTick = useGameStore((s) => s.cameraResetTick);

  useEffect(() => {
    if (cameraResetTick === 0) return;
    camera.position.set(...DEFAULT_CAM_POS);
    if (controlsRef.current) {
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  }, [cameraResetTick, camera]);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={6}
      maxDistance={26}
      maxPolarAngle={Math.PI * 0.85}
      minPolarAngle={0.12}
    />
  );
};

export const BoardScene: React.FC = () => {
  const room = useGameStore((s) => s.room);
  const selectedTileId = useGameStore((s) => s.selectedTileId);
  const hoveredTileId = useGameStore((s) => s.hoveredTileId);
  const placeTile = useGameStore((s) => s.placeTile);

  const previewTileId = hoveredTileId || selectedTileId;
  const isMyPlaceTurn =
    room?.phase === 'place_tile' && room.actingPlayerId === room.myPlayerId;
  const isHqPreviewMode = useMemo(
    () => typeof window !== 'undefined' && window.location.search.includes('preview=hq'),
    [],
  );

  const previewCompanies = useMemo<CompanyState[]>(
    () =>
      PREVIEW_HQ_SLOTS.map((slot, idx) => ({
        id: slot.id,
        active: true,
        size: idx % 2 === 0 ? 12 : 5,
        safe: idx % 2 === 0,
        sharesRemaining: 20,
        hqTileId: slot.tileId,
      })),
    [],
  );

  return (
    <div className="w-full h-full relative">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: DEFAULT_CAM_POS, fov: 38, near: 0.1, far: 100 }}
        gl={{ antialias: true, alpha: true }}
      >
        {/* 纯净空间三点布光（无桌面、让悬浮棋盘轮廓与模型层次分明） */}
        <ambientLight intensity={0.62} />
        <hemisphereLight args={['#dce8ff', '#1e293b', 0.45]} />

        {/* 主光：右前上方暖白光，投射棋子与总部的自然软阴影 */}
        <directionalLight
          position={[9, 16, 10]}
          intensity={1.35}
          color="#fff7ed"
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-camera-left={-9}
          shadow-camera-right={9}
          shadow-camera-top={7}
          shadow-camera-bottom={-7}
          shadow-camera-near={1}
          shadow-camera-far={40}
          shadow-bias={-0.0004}
        />

        {/* 辅助冷色侧光 */}
        <directionalLight position={[-11, 8, -8]} intensity={0.55} color="#93c5fd" />

        {/* 底部微弱托光：强化棋盘悬空立体感 */}
        <directionalLight position={[0, -10, 4]} intensity={0.28} color="#64748b" />

        {/* 12×9 原版立体悬浮棋盘 */}
        <BoardBase />

        {/* 已落下的所有棋子 */}
        {room &&
          room.board.map((row, rIdx) =>
            row.map((cell, cIdx) => {
              if (cell.type === 'empty') return null;
              return (
                <TilePiece
                  key={`${rIdx}-${cIdx}-${cell.tileId}`}
                  tileId={cell.tileId}
                  companyId={cell.type === 'company' ? cell.companyId : null}
                  isLastPlaced={room.lastPlacedTileId === cell.tileId}
                />
              );
            }),
          )}

        {/* 7 家公司的 2023 新版实体还原总部建筑模型 */}
        {room &&
          COMPANY_IDS.map((id) => (
            <CompanyHQ key={id} company={room.companies[id]} />
          ))}

        {/* ?preview=hq 模式下，在悬浮棋盘正中一字排开展示全部 7 座新版总部模型供 360° 检阅 */}
        {!room &&
          isHqPreviewMode &&
          previewCompanies.map((comp) => (
            <React.Fragment key={comp.id}>
              <TilePiece
                tileId={comp.hqTileId!}
                companyId={comp.id}
                isLastPlaced={false}
              />
              <CompanyHQ company={comp} />
            </React.Fragment>
          ))}

        {/* 手牌悬停/选中时的 3D 落点预览 */}
        {room && previewTileId && (
          <PreviewTile
            tileId={previewTileId}
            hint={room.handHints[previewTileId]}
            canConfirm={Boolean(isMyPlaceTurn)}
            onConfirm={(tid) => void placeTile(tid)}
          />
        )}

        <CameraRig />
      </Canvas>
    </div>
  );
};
