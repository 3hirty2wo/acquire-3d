import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { COMPANIES, tileIdToCoord } from '@shared/constants';
import type { CompanyId, CompanyState, TileId, TilePlayability } from '@shared/types';
import { PLOT_BASE_Y, PLOT_SIZE, colToX, rowToZ } from './boardLayout';
import {
  BranchHotelModel,
  FlagshipHotelModel,
  IndependentInnModel,
  type ModelManifest,
} from './HotelModels';
import { getWarmGlowTexture } from './materials';

// 纯 3D 画布内自适应紧凑公司铭牌缓存（绝不盖住任何弹窗和 HUD）
const badgeCache = new Map<string, { texture: THREE.CanvasTexture; aspect: number }>();

function getBadgeAsset(
  name: string,
  size: number,
  color: string,
  safe: boolean,
): { texture: THREE.CanvasTexture; aspect: number } {
  const key = `${name}:${size}:${color}:${safe ? 1 : 0}`;
  const cached = badgeCache.get(key);
  if (cached) return cached;

  const height = 72;
  const label = safe ? `${name} ${size} ★` : `${name} ${size}`;

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d')!;
  mctx.font = '800 30px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif';
  const textWidth = Math.ceil(mctx.measureText(label).width);

  const width = Math.max(150, textWidth + 78);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, width, height);

  ctx.fillStyle = 'rgba(10, 15, 26, 0.9)';
  ctx.beginPath();
  ctx.roundRect(4, 6, width - 8, height - 12, 30);
  ctx.fill();

  ctx.strokeStyle = safe ? '#fbbf24' : color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(4, 6, width - 8, height - 12, 30);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(32, height / 2, 10, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 30px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 52, height / 2 + 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const asset = { texture, aspect: width / height };
  badgeCache.set(key, asset);
  return asset;
}

const FLAGSHIP_BADGE_Y: Record<CompanyId, number> = {
  continental: 2.38,
  imperial: 2.48,
  american: 2.18,
  festival: 1.98,
  worldwide: 1.72,
  tower: 1.68,
  luxor: 1.64,
};

interface HotelLotProps {
  tileId: TileId;
  companyId: CompanyId | null;
  company: CompanyState | null;
  isFlagshipHQ: boolean;
  isLastPlaced: boolean;
  manifest: ModelManifest;
}

/** 单个已开发地皮：精工石材广场基座 + 品牌色微光路缘石 + 写实酒店模型 + 门口迎宾暖光 */
export const HotelLot: React.FC<HotelLotProps> = React.memo(
  ({ tileId, companyId, company, isFlagshipHQ, isLastPlaced, manifest }) => {
    const riseRef = useRef<THREE.Group>(null);
    const pulseRef = useRef<THREE.Mesh>(null);
    const riseProgress = useRef(0);

    const { col, row } = useMemo(() => tileIdToCoord(tileId), [tileId]);
    const x = colToX(col);
    const z = rowToZ(row);
    const glowTex = useMemo(() => getWarmGlowTexture(), []);
    const seed = col * 13 + row * 7;

    const meta = companyId ? COMPANIES[companyId] : null;

    const badge = useMemo(() => {
      if (!isFlagshipHQ || !meta || !company) return null;
      return getBadgeAsset(meta.name, company.size, meta.color, company.safe);
    }, [isFlagshipHQ, meta, company]);

    useFrame((state, delta) => {
      // 建筑从地基柔和升起的建造动画
      if (riseRef.current && riseProgress.current < 1) {
        riseProgress.current = Math.min(1, riseProgress.current + delta * 3.4);
        const eased = 1 - Math.pow(1 - riseProgress.current, 3);
        riseRef.current.scale.set(1, Math.max(0.05, eased), 1);
      }
      if (pulseRef.current && isLastPlaced) {
        const mat = pulseRef.current.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = 0.8 + Math.sin(state.clock.elapsedTime * 4) * 0.5;
      }
    });

    const spriteH = 0.34;
    const spriteW = badge ? spriteH * badge.aspect : 0;

    return (
      <group position={[x, 0, z]}>
        {/* 地皮石材铺装迎宾广场台基（居中稳稳露出真实深灰花岗岩广场） */}
        <mesh position={[0, PLOT_BASE_Y / 2 + 0.004, 0]} receiveShadow castShadow>
          <boxGeometry args={[PLOT_SIZE - 0.04, PLOT_BASE_Y + 0.008, PLOT_SIZE - 0.04]} />
          <meshStandardMaterial color="#353c48" roughness={0.76} metalness={0.14} />
        </mesh>

        {/* 归属公司时：仅在地皮最外沿露出一圈精致克制的品牌色微光路缘石 */}
        {meta && (
          <mesh position={[0, PLOT_BASE_Y / 2, 0]} receiveShadow>
            <boxGeometry args={[PLOT_SIZE + 0.035, PLOT_BASE_Y - 0.002, PLOT_SIZE + 0.035]} />
            <meshStandardMaterial
              color={meta.color}
              emissive={meta.color}
              emissiveIntensity={isFlagshipHQ ? 0.9 : 0.55}
              roughness={0.35}
              metalness={0.25}
            />
          </mesh>
        )}

        {/* 安全公司旗舰总部额外叠加精致流金保护外框（仅露最外细边） */}
        {isFlagshipHQ && company?.safe && (
          <mesh position={[0, PLOT_BASE_Y / 2 - 0.006, 0]}>
            <boxGeometry args={[PLOT_SIZE + 0.095, PLOT_BASE_Y - 0.012, PLOT_SIZE + 0.095]} />
            <meshStandardMaterial
              color="#fbbf24"
              emissive="#f59e0b"
              emissiveIntensity={0.85}
              roughness={0.25}
              metalness={0.6}
            />
          </mesh>
        )}

        {/* 最新落子暖金呼吸边框 */}
        {isLastPlaced && (
          <mesh ref={pulseRef} position={[0, PLOT_BASE_Y + 0.025, 0]}>
            <boxGeometry args={[PLOT_SIZE + 0.11, 0.014, PLOT_SIZE + 0.11]} />
            <meshStandardMaterial
              color="#fcd34d"
              emissive="#fbbf24"
              emissiveIntensity={1.2}
              transparent
              opacity={0.9}
            />
          </mesh>
        )}

        {/* 建筑本体（带升起动画） */}
        <group ref={riseRef} position={[0, PLOT_BASE_Y + 0.014, 0]}>
          {!companyId ? (
            <IndependentInnModel manifest={manifest} />
          ) : isFlagshipHQ ? (
            <FlagshipHotelModel companyId={companyId} manifest={manifest} />
          ) : (
            <BranchHotelModel companyId={companyId} seed={seed} manifest={manifest} />
          )}
        </group>

        {/* 酒店大堂南侧门口柔和迎宾暖光晕 */}
        <sprite position={[0, PLOT_BASE_Y + 0.16, PLOT_SIZE / 2 - 0.02]} scale={[0.45, 0.35, 1]}>
          <spriteMaterial
            map={glowTex}
            transparent
            opacity={isFlagshipHQ ? 0.62 : 0.4}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </sprite>

        {/* 旗舰总部上方纯 3D 画布内 Sprite 铭牌（永不遮挡 UI 与弹窗） */}
        {isFlagshipHQ && companyId && badge && (
          <sprite
            position={[0, PLOT_BASE_Y + FLAGSHIP_BADGE_Y[companyId], 0]}
            scale={[spriteW, spriteH, 1]}
            renderOrder={10}
          >
            <spriteMaterial
              map={badge.texture}
              transparent
              depthTest={false}
              depthWrite={false}
            />
          </sprite>
        )}
      </group>
    );
  },
);

interface PlotPreviewProps {
  tileId: TileId;
  hint?: TilePlayability;
  canConfirm: boolean;
  onConfirm: (tileId: TileId) => void;
}

/** 选牌/悬停时的柔和建筑用地规划框预览（点击即可落子建酒店） */
export const PlotPreview: React.FC<PlotPreviewProps> = ({
  tileId,
  hint,
  canConfirm,
  onConfirm,
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const { col, row } = useMemo(() => tileIdToCoord(tileId), [tileId]);
  const x = colToX(col);
  const z = rowToZ(row);

  let color = '#60a5fa';
  if (hint) {
    if (!hint.playable) color = '#ef4444';
    else if (hint.action === 'found') color = '#fbbf24';
    else if (hint.action === 'grow') color = COMPANIES[hint.companyId].color;
    else if (hint.action === 'merge') color = '#fb923c';
  }

  useFrame((state) => {
    if (groupRef.current) {
      groupRef.current.position.y = PLOT_BASE_Y + 0.16 + Math.sin(state.clock.elapsedTime * 4.5) * 0.05;
    }
  });

  const handleClick = (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    if (canConfirm && hint?.playable) onConfirm(tileId);
  };

  return (
    <group position={[x, 0, z]}>
      {/* 地皮高亮发光底垫 */}
      <mesh position={[0, 0.022, 0]} rotation={[-Math.PI / 2, 0, 0]} onClick={handleClick}>
        <planeGeometry args={[PLOT_SIZE + 0.04, PLOT_SIZE + 0.04]} />
        <meshBasicMaterial color={color} transparent opacity={0.42} />
      </mesh>

      {/* 悬浮半透明建筑线框体块 */}
      <group ref={groupRef} onClick={handleClick}>
        <mesh>
          <boxGeometry args={[PLOT_SIZE * 0.78, 0.34, PLOT_SIZE * 0.78]} />
          <meshStandardMaterial
            color={color}
            emissive={color}
            emissiveIntensity={0.75}
            transparent
            opacity={0.42}
            roughness={0.2}
          />
        </mesh>
      </group>
    </group>
  );
};
