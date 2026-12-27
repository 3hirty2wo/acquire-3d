import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { COMPANIES, tileIdToCoord } from '@shared/constants';
import type { CompanyId, TileId, TilePlayability } from '@shared/types';
import { TILE_HEIGHT, TILE_SIZE, colToX, rowToZ } from './boardLayout';

// 缓存棋子顶面贴图，避免重复生成 CanvasTexture
const tileTextureCache = new Map<string, THREE.CanvasTexture>();

function getTileTopTexture(tileId: TileId, companyId: CompanyId | null): THREE.CanvasTexture {
  const key = `${tileId}:${companyId ?? 'ind'}`;
  const cached = tileTextureCache.get(key);
  if (cached) return cached;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  if (!companyId) {
    // 原版经典黑色哑光塑料板块
    ctx.fillStyle = '#181a20';
    ctx.fillRect(0, 0, size, size);

    // 轻微内斜边框
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, size - 20, size - 20);

    // 经典清晰白字坐标
    ctx.fillStyle = '#f1f5f9';
    ctx.font = '800 84px "Segoe UI", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tileId, size / 2, size / 2 + 4);
  } else {
    const meta = COMPANIES[companyId];
    // 连锁公司板块：深色原版基座轮廓 + 醒目公司色彩顶面
    ctx.fillStyle = '#181b22';
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = meta.color;
    ctx.beginPath();
    ctx.roundRect(14, 14, size - 28, size - 28, 18);
    ctx.fill();

    // 柔和顶部内圈高光
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(22, 22, size - 44, size - 44, 14);
    ctx.stroke();

    // 坐标刻字
    ctx.fillStyle = meta.textColor;
    ctx.font = '800 78px "Segoe UI", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tileId, size / 2, size / 2 - 6);

    // 底部极小公司名印记
    ctx.font = '700 30px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.globalAlpha = 0.88;
    ctx.fillText(meta.name, size / 2, size - 48);
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tileTextureCache.set(key, tex);
  return tex;
}

interface TilePieceProps {
  tileId: TileId;
  companyId: CompanyId | null;
  isLastPlaced: boolean;
}

export const TilePiece: React.FC<TilePieceProps> = React.memo(
  ({ tileId, companyId, isLastPlaced }) => {
    const groupRef = useRef<THREE.Group>(null);
    const ringRef = useRef<THREE.Mesh>(null);
    const dropProgress = useRef(0);

    const { col, row } = useMemo(() => tileIdToCoord(tileId), [tileId]);
    const x = colToX(col);
    const z = rowToZ(row);
    const topTexture = useMemo(() => getTileTopTexture(tileId, companyId), [tileId, companyId]);

    const sideColor = companyId ? COMPANIES[companyId].color : '#1b1e26';

    useFrame((state, delta) => {
      if (groupRef.current && dropProgress.current < 1) {
        dropProgress.current = Math.min(1, dropProgress.current + delta * 4.2);
        const eased = 1 - Math.pow(1 - dropProgress.current, 3);
        groupRef.current.position.y = (1 - eased) * 0.9;
      }
      if (ringRef.current && isLastPlaced) {
        const pulse = 0.55 + Math.sin(state.clock.elapsedTime * 4) * 0.3;
        const mat = ringRef.current.material as THREE.MeshBasicMaterial;
        mat.opacity = pulse;
      }
    });

    return (
      <group position={[x, 0, z]}>
        <group ref={groupRef}>
          {/* 原版实体棋子方块主体 */}
          <mesh position={[0, TILE_HEIGHT / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[TILE_SIZE, TILE_HEIGHT, TILE_SIZE]} />
            <meshStandardMaterial color={sideColor} roughness={0.42} metalness={0.14} />
          </mesh>

          {/* 棋子顶面印刷面（略高于顶面防止 Z-fighting） */}
          <mesh position={[0, TILE_HEIGHT + 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[TILE_SIZE * 0.96, TILE_SIZE * 0.96]} />
            <meshStandardMaterial map={topTexture} roughness={0.38} metalness={0.08} />
          </mesh>
        </group>

        {/* 最新落子金色高亮边框 */}
        {isLastPlaced && (
          <mesh ref={ringRef} position={[0, TILE_HEIGHT + 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[TILE_SIZE * 0.52, TILE_SIZE * 0.6, 4]} />
            <meshBasicMaterial
              color="#fbbf24"
              transparent
              opacity={0.85}
              side={THREE.DoubleSide}
            />
          </mesh>
        )}
      </group>
    );
  },
);

interface PreviewTileProps {
  tileId: TileId;
  hint?: TilePlayability;
  canConfirm: boolean;
  onConfirm: (tileId: TileId) => void;
}

export const PreviewTile: React.FC<PreviewTileProps> = ({
  tileId,
  hint,
  canConfirm,
  onConfirm,
}) => {
  const meshRef = useRef<THREE.Group>(null);
  const { col, row } = useMemo(() => tileIdToCoord(tileId), [tileId]);
  const x = colToX(col);
  const z = rowToZ(row);

  let previewColor = '#38bdf8'; // 普通独立落子
  if (hint) {
    if (!hint.playable) {
      previewColor = '#ef4444';
    } else if (hint.action === 'found') {
      previewColor = '#fbbf24';
    } else if (hint.action === 'grow') {
      previewColor = COMPANIES[hint.companyId].color;
    } else if (hint.action === 'merge') {
      previewColor = '#f97316';
    }
  }

  useFrame((state) => {
    if (meshRef.current) {
      meshRef.current.position.y = 0.28 + Math.sin(state.clock.elapsedTime * 5) * 0.07;
    }
  });

  return (
    <group position={[x, 0, z]}>
      {/* 槽内底部光斑 */}
      <mesh
        position={[0, 0.018, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        onClick={(e) => {
          e.stopPropagation();
          if (canConfirm && hint?.playable) onConfirm(tileId);
        }}
      >
        <planeGeometry args={[TILE_SIZE, TILE_SIZE]} />
        <meshBasicMaterial color={previewColor} transparent opacity={0.35} />
      </mesh>

      {/* 半透明悬浮预览块 */}
      <group
        ref={meshRef}
        onClick={(e) => {
          e.stopPropagation();
          if (canConfirm && hint?.playable) onConfirm(tileId);
        }}
      >
        <mesh castShadow>
          <boxGeometry args={[TILE_SIZE * 0.94, TILE_HEIGHT, TILE_SIZE * 0.94]} />
          <meshStandardMaterial
            color={previewColor}
            emissive={previewColor}
            emissiveIntensity={0.45}
            transparent
            opacity={0.72}
            roughness={0.25}
          />
        </mesh>
      </group>
    </group>
  );
};
