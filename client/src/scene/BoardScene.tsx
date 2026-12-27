import React, { useEffect, useMemo, useRef } from 'react';
import { Environment, Lightformer, OrbitControls } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { BOARD_COLS, BOARD_ROWS, COMPANY_IDS, tileIdToCoord } from '@shared/constants';
import type { CellState, CompanyId, CompanyState } from '@shared/types';
import { useGameStore } from '../store/useGameStore';
import { CityDistrict } from './CityDistrict';
import { HotelLot, PlotPreview } from './HotelLot';
import { useModelManifest } from './HotelModels';
import { Pedestrians } from './Pedestrians';

const DEFAULT_CAM_POS: [number, number, number] = [0, 15.6, 13.8];

/** 构造 ?preview=hq 样板间棋盘：展示全部 7 座写实旗舰总部 + 连片副楼 + 独立精品旅馆 + 街道行人进出 */
function createPreviewBoardAndCompanies(): {
  board: CellState[][];
  companies: Record<CompanyId, CompanyState>;
} {
  const board: CellState[][] = Array.from({ length: BOARD_ROWS }, () =>
    Array.from({ length: BOARD_COLS }, () => ({ type: 'empty' as const })),
  );

  const companies = {} as Record<CompanyId, CompanyState>;
  for (const id of COMPANY_IDS) {
    companies[id] = {
      id,
      active: false,
      size: 0,
      safe: false,
      sharesRemaining: 20,
      hqTileId: null,
    };
  }

  const clusters: { id: CompanyId; hq: string; branches: string[]; safe?: boolean }[] = [
    { id: 'continental', hq: '2C', branches: ['2D', '3C'], safe: true },
    { id: 'worldwide', hq: '5C', branches: ['5D', '6C'] },
    { id: 'american', hq: '8C', branches: ['8D', '9C'], safe: true },
    { id: 'imperial', hq: '11C', branches: ['11D', '10C'], safe: true },
    { id: 'luxor', hq: '3G', branches: ['4G', '3F'] },
    { id: 'tower', hq: '7G', branches: ['6G', '7F'] },
    { id: 'festival', hq: '10G', branches: ['9G', '10F'], safe: true },
  ];

  for (const cluster of clusters) {
    const allTiles = [cluster.hq, ...cluster.branches];
    for (const tid of allTiles) {
      const { col, row } = tileIdToCoord(tid);
      board[row][col] = { type: 'company', tileId: tid, companyId: cluster.id };
    }
    companies[cluster.id] = {
      id: cluster.id,
      active: true,
      size: cluster.safe ? 12 : allTiles.length + 2,
      safe: Boolean(cluster.safe),
      sharesRemaining: 18,
      hqTileId: cluster.hq,
    };
  }

  // 街角独立精品小旅馆示例
  for (const indTile of ['1F', '6E', '12F']) {
    const { col, row } = tileIdToCoord(indTile);
    board[row][col] = { type: 'independent', tileId: indTile };
  }

  return { board, companies };
}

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
      minDistance={5.5}
      maxDistance={32}
      maxPolarAngle={Math.PI * 0.85}
      minPolarAngle={0.14}
    />
  );
};

export const BoardScene: React.FC = () => {
  const room = useGameStore((s) => s.room);
  const selectedTileId = useGameStore((s) => s.selectedTileId);
  const hoveredTileId = useGameStore((s) => s.hoveredTileId);
  const placeTile = useGameStore((s) => s.placeTile);
  const manifest = useModelManifest();

  const isMobile = useMemo(
    () => typeof window !== 'undefined' && window.innerWidth < 768,
    [],
  );
  const isHqPreviewMode = useMemo(
    () => typeof window !== 'undefined' && window.location.search.includes('preview=hq'),
    [],
  );

  const previewSceneData = useMemo(() => createPreviewBoardAndCompanies(), []);
  const emptyBoard = useMemo<CellState[][]>(
    () =>
      Array.from({ length: BOARD_ROWS }, () =>
        Array.from({ length: BOARD_COLS }, () => ({ type: 'empty' as const })),
      ),
    [],
  );

  // 决定当前渲染哪一套棋盘数据（对局中用房间实时数据；?preview=hq 用样板间；大厅展示空地界+行人漫步）
  const activeBoard = room
    ? room.board
    : isHqPreviewMode
      ? previewSceneData.board
      : emptyBoard;

  const activeCompanies = room ? room.companies : previewSceneData.companies;

  const previewTileId = hoveredTileId || selectedTileId;
  const isMyPlaceTurn =
    room?.phase === 'place_tile' && room.actingPlayerId === room.myPlayerId;

  const shadowMapSize = isMobile ? 1024 : 2048;
  const pedestrianCount = isMobile ? 48 : 110;

  return (
    <div className="w-full h-full relative">
      <Canvas
        shadows
        dpr={isMobile ? [1, 1.5] : [1, 2]}
        camera={{ position: DEFAULT_CAM_POS, fov: 38, near: 0.1, far: 120 }}
        gl={{
          antialias: true,
          alpha: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
      >
        {/* 零外网依赖的傍晚黄金时刻 IBL 环境反射（让玻璃幕墙和金属边缘映出真实的暮色与夕阳余晖） */}
        <Environment resolution={256} frames={1}>
          {/* 顶部深蓝暮色天穹 */}
          <Lightformer
            form="rect"
            intensity={1.3}
            color="#3b5ea8"
            scale={[24, 24, 1]}
            position={[0, 14, 0]}
            rotation={[Math.PI / 2, 0, 0]}
          />
          {/* 右前低角度暖金落日主柔光箱 */}
          <Lightformer
            form="circle"
            intensity={4.2}
            color="#ffae5c"
            scale={[10, 10, 1]}
            position={[18, 7, 12]}
            target={[0, 0, 0]}
          />
          {/* 左侧冷蓝晚霞补光带 */}
          <Lightformer
            form="rect"
            intensity={1.6}
            color="#6690d6"
            scale={[18, 8, 1]}
            position={[-16, 6, -10]}
            target={[0, 0, 0]}
          />
          {/* 底部微暖城市反射 */}
          <Lightformer
            form="rect"
            intensity={0.5}
            color="#594330"
            scale={[20, 20, 1]}
            position={[0, -10, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
          />
        </Environment>

        {/* 傍晚黄金时刻主照明组合 */}
        <ambientLight intensity={0.28} color="#8ba3cf" />
        <hemisphereLight args={['#7f9ed6', '#2a221c', 0.42]} />

        {/* 低角度夕阳暖金主平行光：拉出立体修长的微缩建筑投影 */}
        <directionalLight
          position={[14, 13, 10]}
          intensity={2.05}
          color="#ffc485"
          castShadow
          shadow-mapSize-width={shadowMapSize}
          shadow-mapSize-height={shadowMapSize}
          shadow-camera-left={-13}
          shadow-camera-right={13}
          shadow-camera-top={11}
          shadow-camera-bottom={-11}
          shadow-camera-near={1}
          shadow-camera-far={48}
          shadow-bias={-0.00035}
          shadow-normalBias={0.02}
        />

        {/* 对角暮色冷蓝补光：勾勒建筑暗面层次，绝不死黑 */}
        <directionalLight position={[-14, 9, -11]} intensity={0.65} color="#6d92e0" />

        {/* 浮岛底部微弱托光：突出无桌面悬空地界的立体切面 */}
        <directionalLight position={[0, -12, 4]} intensity={0.25} color="#4e5d78" />

        {/* 1. 悬空微缩城市地界（12×9 沥青街道、斑马线、人行道、路灯、行道树） */}
        <CityDistrict />

        {/* 2. 所有已开发地皮与写实酒店建筑群（独立旅馆 / 品牌副楼 / 旗舰总部） */}
        {activeBoard.map((row, rIdx) =>
          row.map((cell, cIdx) => {
            if (cell.type === 'empty') return null;
            const companyId = cell.type === 'company' ? cell.companyId : null;
            const comp = companyId ? activeCompanies[companyId] : null;
            const isFlagshipHQ = Boolean(comp && comp.hqTileId === cell.tileId);
            return (
              <HotelLot
                key={`${rIdx}-${cIdx}-${cell.tileId}`}
                tileId={cell.tileId}
                companyId={companyId}
                company={comp}
                isFlagshipHQ={isFlagshipHQ}
                isLastPlaced={Boolean(room && room.lastPlacedTileId === cell.tileId)}
                manifest={manifest}
              />
            );
          }),
        )}

        {/* 3. 活体街道行人系统（沿人行道漫步、自动走进与走出已建成的酒店大门） */}
        <Pedestrians
          board={activeBoard}
          companies={activeCompanies}
          count={pedestrianCount}
        />

        {/* 4. 选牌/悬停时的柔和建筑规划框预览 */}
        {room && previewTileId && (
          <PlotPreview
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
