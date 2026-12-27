import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { COMPANIES, tileIdToCoord } from '@shared/constants';
import type { CompanyId, CompanyState } from '@shared/types';
import { TILE_HEIGHT, colToX, rowToZ } from './boardLayout';

// 缓存纯 3D 铭牌贴图与自适应宽高（渲染在 Canvas 内部，绝不会压到任何 UI 界面或弹窗之上）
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

  // 紧贴文字自适应宽度：左侧留色点 + 内边距，右侧留紧凑内边距
  const width = Math.max(150, textWidth + 78);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, width, height);

  // 圆角胶囊深色半透明底
  ctx.fillStyle = 'rgba(10, 15, 26, 0.92)';
  ctx.beginPath();
  ctx.roundRect(4, 6, width - 8, height - 12, 30);
  ctx.fill();

  // 外框线（安全公司为金色）
  ctx.strokeStyle = safe ? '#fbbf24' : color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(4, 6, width - 8, height - 12, 30);
  ctx.stroke();

  // 左侧公司色点
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(32, height / 2, 10, 0, Math.PI * 2);
  ctx.fill();

  // 公司名 + 规模文字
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

/** 2023 新版同款方格纹理底座（Plinth Base） */
const BasePlinth: React.FC<{ color: string }> = ({ color }) => (
  <group>
    <mesh position={[0, 0.04, 0]} castShadow receiveShadow>
      <boxGeometry args={[0.8, 0.08, 0.8]} />
      <meshStandardMaterial color={color} roughness={0.36} metalness={0.08} />
    </mesh>
    {/* 底座外沿微台阶 */}
    <mesh position={[0, 0.09, 0]} castShadow receiveShadow>
      <boxGeometry args={[0.72, 0.025, 0.72]} />
      <meshStandardMaterial color={color} roughness={0.32} metalness={0.1} />
    </mesh>
  </group>
);

/** 2023 新版标志性的半透明亮橙红插片旗帜（Headquarters Banner） */
const HQBannerFlag: React.FC<{
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
}> = ({ position, rotation = [0, 0, 0], scale = [1, 1, 1] }) => (
  <group position={position} rotation={rotation} scale={scale}>
    <mesh castShadow>
      <boxGeometry args={[0.16, 0.12, 0.03]} />
      <meshStandardMaterial
        color="#ef3b1d"
        emissive="#b91c1c"
        emissiveIntensity={0.2}
        roughness={0.22}
        metalness={0.08}
        transparent
        opacity={0.9}
      />
    </mesh>
    {/* 旗尾斜角装饰 */}
    <mesh position={[0.09, 0, 0]} rotation={[0, 0, Math.PI / 4]} castShadow>
      <boxGeometry args={[0.06, 0.06, 0.028]} />
      <meshStandardMaterial
        color="#f94d26"
        roughness={0.22}
        metalness={0.08}
        transparent
        opacity={0.9}
      />
    </mesh>
  </group>
);

/**
 * 严格参照 2023 新版《Acquire》（Renegade Game Studios）官方 7 座实体塑料酒店模型建模：
 * - continental 大陆（青蓝）：高耸退台摩天大楼 + 底部垂直肋条墙裙 + 2 面橙红旗
 * - luxor       豪华（正红）：工业复古复合酒店（左瘦高烟囱塔 + 右粗圆柱塔 + 前阶梯裙房 + 1 面橙红旗）
 * - worldwide   世界（亮紫）：阶梯式几何圆窗堡垒 + 下层方格圆浮雕 + 右上 1 面橙红旗
 * - tower       大厦（明黄）：四层阶梯金字塔神殿 + 顶部标志性橙红东方飞檐翘角屋脊
 * - american    美国（宝蓝）：螺旋阶梯上升锥形摩天塔 + 3 面橙红飘旗
 * - festival    节庆（翠绿）：多峰斜切现代水晶摩天楼群 + 3 面橙红飘旗
 * - imperial    帝国（亮橙）：7 座中最高大霸气的 8 瓣纵棱圆柱擎天巨塔 + 底部圆顶裙楼群
 */
const BuildingSculpt: React.FC<{ companyId: CompanyId; color: string }> = ({
  companyId,
  color,
}) => {
  const matProps = { color, roughness: 0.34, metalness: 0.08 };

  switch (companyId) {
    case 'continental':
      // 大陆（青蓝）：高耸多层不对称退台摩天大楼，底部竖向百叶肋条 + 2 面橙红旗
      return (
        <group>
          <BasePlinth color={color} />
          {/* 底部主裙楼 */}
          <mesh position={[0, 0.34, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.58, 0.52, 0.54]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 底部前侧垂直建筑肋条细节 */}
          {[-0.2, -0.1, 0, 0.1, 0.2].map((rx, i) => (
            <mesh key={i} position={[rx, 0.24, 0.28]} castShadow>
              <boxGeometry args={[0.045, 0.32, 0.04]} />
              <meshStandardMaterial {...matProps} />
            </mesh>
          ))}
          {/* 中段主塔（阶梯退台） */}
          <mesh position={[-0.03, 0.78, -0.02]} castShadow receiveShadow>
            <boxGeometry args={[0.46, 0.48, 0.44]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 右侧偏低副翼斜顶 */}
          <mesh position={[0.2, 0.68, 0.05]} castShadow>
            <boxGeometry args={[0.16, 0.44, 0.32]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 上段纤细高塔 */}
          <mesh position={[-0.05, 1.24, -0.04]} castShadow receiveShadow>
            <boxGeometry args={[0.34, 0.52, 0.34]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 顶层阶梯冠部（带双边护墙凹槽） */}
          <mesh position={[-0.06, 1.62, -0.05]} castShadow>
            <boxGeometry args={[0.26, 0.28, 0.26]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          <mesh position={[-0.01, 1.79, -0.05]} castShadow>
            <boxGeometry args={[0.16, 0.1, 0.22]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 顶部左侧与中段右侧 2 面橙红旗 */}
          <HQBannerFlag position={[-0.2, 1.7, 0.06]} rotation={[0, 0.5, 0.2]} scale={[0.9, 1.1, 1]} />
          <HQBannerFlag position={[0.26, 0.94, 0.1]} rotation={[0, -0.2, 0]} scale={[0.9, 1.2, 1]} />
        </group>
      );

    case 'luxor':
      // 豪华（正红，对齐新版 Sackson 造型）：矮宽工业复古复合楼（左瘦高烟囱塔 + 右粗圆柱大塔 + 前阶梯厂房）
      return (
        <group>
          <BasePlinth color={color} />
          {/* 底部主屋体 */}
          <mesh position={[0, 0.22, 0.02]} castShadow receiveShadow>
            <boxGeometry args={[0.62, 0.26, 0.58]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 前阶梯斜坡屋顶块 */}
          <mesh position={[-0.06, 0.39, 0.08]} castShadow>
            <boxGeometry args={[0.44, 0.14, 0.34]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 右后标志性粗壮圆柱塔 */}
          <mesh position={[0.18, 0.44, -0.1]} castShadow receiveShadow>
            <cylinderGeometry args={[0.14, 0.15, 0.56, 20]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 圆柱塔顶小帽盖 */}
          <mesh position={[0.18, 0.74, -0.1]} castShadow>
            <cylinderGeometry args={[0.11, 0.14, 0.06, 20]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 左后标志性瘦高锥形烟囱塔 */}
          <mesh position={[-0.19, 0.49, -0.12]} castShadow>
            <cylinderGeometry args={[0.055, 0.09, 0.62, 14]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 前右低矮附属体块 */}
          <mesh position={[0.18, 0.26, 0.18]} castShadow>
            <boxGeometry args={[0.22, 0.22, 0.2]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 烟囱塔顶 1 面橙红竖旗 */}
          <HQBannerFlag position={[-0.15, 0.7, -0.02]} rotation={[0, 0.4, 0]} scale={[0.85, 1.3, 1]} />
        </group>
      );

    case 'worldwide':
      // 世界（亮紫）：粗犷阶梯状几何圆窗未来堡垒 + 下层标志性圆孔方格浮雕 + 右上侧旗
      return (
        <group>
          <BasePlinth color={color} />
          {/* 下层宽大阶梯基座 */}
          <mesh position={[0, 0.24, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.66, 0.3, 0.66]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 下层四周标志性的圆形舷窗浮雕装饰 */}
          {[-0.2, 0, 0.2].map((offset, idx) => (
            <React.Fragment key={idx}>
              <mesh position={[offset, 0.24, 0.34]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.065, 0.065, 0.03, 14]} />
                <meshStandardMaterial color="#7c3aed" roughness={0.3} metalness={0.15} />
              </mesh>
              <mesh position={[0.34, 0.24, offset]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.065, 0.065, 0.03, 14]} />
                <meshStandardMaterial color="#7c3aed" roughness={0.3} metalness={0.15} />
              </mesh>
            </React.Fragment>
          ))}
          {/* 中层收窄厚重主楼 */}
          <mesh position={[-0.02, 0.52, -0.02]} castShadow receiveShadow>
            <boxGeometry args={[0.5, 0.28, 0.5]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 上层偏心高台 */}
          <mesh position={[-0.04, 0.77, -0.04]} castShadow receiveShadow>
            <boxGeometry args={[0.36, 0.26, 0.36]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 顶层圆弧顶冠 */}
          <mesh position={[-0.04, 0.96, -0.04]} castShadow>
            <cylinderGeometry args={[0.16, 0.19, 0.16, 8]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 右上侧 1 面醒目橙红横旗 */}
          <HQBannerFlag position={[0.25, 0.68, 0.1]} rotation={[0, -0.3, 0]} scale={[1.15, 1.35, 1]} />
        </group>
      );

    case 'tower':
      // 大厦（明黄）：四层规整阶梯金字塔神殿 + 顶上标志性弯曲翘角橙红飞檐屋脊
      return (
        <group>
          <BasePlinth color={color} />
          {/* 第 1 层基座 */}
          <mesh position={[0, 0.2, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.66, 0.22, 0.66]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 第 2 层阶梯 */}
          <mesh position={[0, 0.39, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.54, 0.18, 0.54]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 第 3 层阶梯 */}
          <mesh position={[0, 0.56, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.42, 0.16, 0.42]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 第 4 层顶台 */}
          <mesh position={[0, 0.7, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.28, 0.13, 0.28]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 顶部标志性橙红弧形飞檐翘角装饰（复刻官图顶饰） */}
          <group position={[0, 0.84, 0]} rotation={[0, Math.PI / 4, 0]}>
            <mesh castShadow>
              <boxGeometry args={[0.24, 0.08, 0.08]} />
              <meshStandardMaterial color="#ef3b1d" roughness={0.22} transparent opacity={0.92} />
            </mesh>
            <mesh position={[-0.14, 0.04, 0]} rotation={[0, 0, 0.55]} castShadow>
              <boxGeometry args={[0.12, 0.055, 0.075]} />
              <meshStandardMaterial color="#f94d26" roughness={0.22} transparent opacity={0.92} />
            </mesh>
            <mesh position={[0.14, 0.04, 0]} rotation={[0, 0, -0.55]} castShadow>
              <boxGeometry args={[0.12, 0.055, 0.075]} />
              <meshStandardMaterial color="#f94d26" roughness={0.22} transparent opacity={0.92} />
            </mesh>
          </group>
        </group>
      );

    case 'american':
      // 美国（宝蓝）：流线型螺旋阶梯上升锥形摩天塔 + 3 面橙红飘旗
      return (
        <group>
          <BasePlinth color={color} />
          {/* 5 层逐级收窄并微微螺旋旋转的圆弧阶梯锥体 */}
          {[
            { y: 0.22, rTop: 0.28, rBot: 0.34, h: 0.26, rot: 0 },
            { y: 0.46, rTop: 0.23, rBot: 0.29, h: 0.26, rot: 0.45 },
            { y: 0.7, rTop: 0.19, rBot: 0.24, h: 0.26, rot: 0.9 },
            { y: 0.94, rTop: 0.14, rBot: 0.19, h: 0.26, rot: 1.35 },
            { y: 1.18, rTop: 0.09, rBot: 0.14, h: 0.26, rot: 1.8 },
          ].map((lvl, idx) => (
            <group key={idx} position={[0, lvl.y, 0]} rotation={[0, lvl.rot, 0]}>
              <mesh castShadow receiveShadow>
                <cylinderGeometry args={[lvl.rTop, lvl.rBot, lvl.h, 12]} />
                <meshStandardMaterial {...matProps} />
              </mesh>
              {/* 螺旋突出的肋阶 */}
              <mesh position={[lvl.rTop * 0.85, 0, 0]} castShadow>
                <boxGeometry args={[0.09, lvl.h * 0.92, 0.14]} />
                <meshStandardMaterial {...matProps} />
              </mesh>
            </group>
          ))}
          {/* 顶层双脊尖塔 */}
          <mesh position={[0, 1.42, 0]} castShadow>
            <boxGeometry args={[0.12, 0.26, 0.16]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 3 面半透明橙红旗（顶右、前中、右下横向伸出） */}
          <HQBannerFlag position={[0.14, 1.24, 0.08]} rotation={[0, -0.3, 0]} scale={[0.85, 1.1, 1]} />
          <HQBannerFlag position={[0.06, 0.62, 0.25]} rotation={[0, 0.2, 0]} scale={[0.85, 1.2, 1]} />
          <HQBannerFlag position={[0.36, 0.48, 0.06]} rotation={[0, -0.1, 0]} scale={[1.2, 1.0, 1]} />
        </group>
      );

    case 'festival':
      // 节庆（翠绿）：高低错落、顶部斜切的现代棱柱水晶摩天楼群 + 3 面橙红飘旗
      return (
        <group>
          <BasePlinth color={color} />
          {/* 中央最高主峰 + 顶部标志性小圆顶 */}
          <mesh position={[0.02, 0.72, -0.02]} castShadow receiveShadow>
            <boxGeometry args={[0.24, 1.24, 0.24]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          <mesh position={[0.02, 1.4, -0.02]} castShadow>
            <cylinderGeometry args={[0.065, 0.075, 0.14, 14]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 左前中高层棱柱 */}
          <mesh position={[-0.18, 0.56, 0.12]} castShadow receiveShadow>
            <boxGeometry args={[0.2, 0.92, 0.22]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 左后次高棱柱 */}
          <mesh position={[-0.16, 0.66, -0.14]} castShadow>
            <boxGeometry args={[0.18, 1.1, 0.18]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 右后高棱柱 */}
          <mesh position={[0.2, 0.58, -0.1]} castShadow>
            <boxGeometry args={[0.18, 0.96, 0.2]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 前右矮阶梯附楼 */}
          <mesh position={[0.18, 0.34, 0.18]} castShadow>
            <boxGeometry args={[0.2, 0.48, 0.2]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 前中斜棱体 */}
          <mesh position={[0, 0.38, 0.22]} castShadow>
            <boxGeometry args={[0.16, 0.56, 0.14]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 3 面半透明橙红飘旗 */}
          <HQBannerFlag position={[-0.22, 0.92, 0.18]} rotation={[0, 0.4, 0]} scale={[0.85, 1.15, 1]} />
          <HQBannerFlag position={[0.3, 0.74, -0.02]} rotation={[0, -0.3, -0.15]} scale={[1.05, 0.9, 1]} />
          <HQBannerFlag position={[0.26, 0.44, 0.22]} rotation={[0, -0.2, -0.2]} scale={[1.0, 0.9, 1]} />
        </group>
      );

    case 'imperial':
      // 帝国（亮橙）：7 座中最高大霸气的 8 瓣纵棱圆柱擎天巨塔 + 底部流线裙楼群（官图无红旗）
      return (
        <group>
          <BasePlinth color={color} />
          {/* 中央超高核心圆柱 */}
          <mesh position={[0, 0.98, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.19, 0.23, 1.76, 20]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 8 根环绕主塔的标志性纵棱竖肋（形成顶部齿轮辐射冠） */}
          {Array.from({ length: 8 }).map((_, idx) => {
            const angle = (idx / 8) * Math.PI * 2;
            const radius = 0.19;
            return (
              <mesh
                key={idx}
                position={[Math.cos(angle) * radius, 0.98, Math.sin(angle) * radius]}
                rotation={[0, -angle, 0]}
                castShadow
              >
                <boxGeometry args={[0.11, 1.78, 0.075]} />
                <meshStandardMaterial {...matProps} />
              </mesh>
            );
          })}
          {/* 顶部收口平台 */}
          <mesh position={[0, 1.88, 0]} castShadow>
            <cylinderGeometry args={[0.16, 0.2, 0.05, 16]} />
            <meshStandardMaterial {...matProps} />
          </mesh>
          {/* 底部四周簇拥的流线型圆顶裙楼与小穹顶 */}
          {[
            { x: 0.26, z: 0.2, h: 0.36, r: 0.1 },
            { x: -0.25, z: 0.22, h: 0.42, r: 0.1 },
            { x: -0.26, z: -0.2, h: 0.34, r: 0.095 },
            { x: 0.26, z: -0.2, h: 0.4, r: 0.1 },
            { x: 0, z: 0.29, h: 0.3, r: 0.11 },
            { x: 0.3, z: 0, h: 0.28, r: 0.09 },
            { x: -0.3, z: 0, h: 0.3, r: 0.09 },
          ].map((pod, idx) => (
            <group key={idx} position={[pod.x, 0.09, pod.z]}>
              <mesh position={[0, pod.h / 2, 0]} castShadow>
                <cylinderGeometry args={[pod.r * 0.85, pod.r, pod.h, 12]} />
                <meshStandardMaterial {...matProps} />
              </mesh>
              <mesh position={[0, pod.h, 0]} castShadow>
                <sphereGeometry args={[pod.r * 0.84, 12, 10]} />
                <meshStandardMaterial {...matProps} />
              </mesh>
            </group>
          ))}
        </group>
      );
  }
};

const BADGE_HEIGHT_BY_COMPANY: Record<CompanyId, number> = {
  continental: 2.28,
  imperial: 2.34,
  american: 1.98,
  festival: 1.92,
  worldwide: 1.5,
  tower: 1.38,
  luxor: 1.32,
};

interface CompanyHQProps {
  company: CompanyState;
}

export const CompanyHQ: React.FC<CompanyHQProps> = ({ company }) => {
  const safeRingRef = useRef<THREE.Mesh>(null);
  const meta = COMPANIES[company.id];

  const coords = useMemo(() => {
    if (!company.hqTileId) return null;
    return tileIdToCoord(company.hqTileId);
  }, [company.hqTileId]);

  const badge = useMemo(
    () => getBadgeAsset(meta.name, company.size, meta.color, company.safe),
    [meta.name, company.size, meta.color, company.safe],
  );

  useFrame((state) => {
    if (safeRingRef.current && company.safe) {
      const mat = safeRingRef.current.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.45 + Math.sin(state.clock.elapsedTime * 3) * 0.25;
    }
  });

  if (!company.active || !coords) return null;

  const x = colToX(coords.col);
  const z = rowToZ(coords.row);
  const baseY = TILE_HEIGHT;
  const spriteH = 0.31;
  const spriteW = spriteH * badge.aspect;

  return (
    <group position={[x, baseY, z]}>
      {/* 安全公司（>=11格）贴合方底座的金色护盾镶边 */}
      {company.safe && (
        <mesh ref={safeRingRef} position={[0, 0.025, 0]}>
          <boxGeometry args={[0.88, 0.035, 0.88]} />
          <meshStandardMaterial
            color="#fbbf24"
            emissive="#f59e0b"
            emissiveIntensity={0.55}
            roughness={0.25}
            metalness={0.5}
          />
        </mesh>
      )}

      {/* 2023 新版实体还原 3D 总部建筑模型 */}
      <BuildingSculpt companyId={company.id} color={meta.color} />

      {/* 纯 3D 画布内 Sprite 铭牌：始终在 WebGL 内部渲染，绝不会盖住任何弹窗和 HUD */}
      <sprite
        position={[0, BADGE_HEIGHT_BY_COMPANY[company.id], 0]}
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
    </group>
  );
};
