import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { COMPANIES } from '@shared/constants';
import type { CompanyId } from '@shared/types';
import { PLOT_SIZE } from './boardLayout';
import { getFacadeTextures } from './materials';

export type ModelManifest = Partial<Record<string, string>>;

let manifestPromise: Promise<ModelManifest> | null = null;
let cachedManifest: ModelManifest = {};

/** 读取 /models/manifest.json（若未配置外部 .glb 则返回空对象，零 404 噪音） */
export function useModelManifest(): ModelManifest {
  const [manifest, setManifest] = useState<ModelManifest>(cachedManifest);

  useEffect(() => {
    if (!manifestPromise) {
      manifestPromise = fetch('/models/manifest.json')
        .then((res) => (res.ok ? res.json() : {}))
        .then((data: ModelManifest) => {
          cachedManifest = data && typeof data === 'object' ? data : {};
          return cachedManifest;
        })
        .catch(() => ({}));
    }
    let mounted = true;
    manifestPromise.then((data) => {
      if (mounted) setManifest(data);
    });
    return () => {
      mounted = false;
    };
  }, []);

  return manifest;
}

/** 通用外部 .glb 模型加载器：自动按地皮尺寸归一化缩放并贴齐地面 */
const ExternalGlbModel: React.FC<{ url: string; maxWidth?: number; targetHeight?: number }> = ({
  url,
  maxWidth = PLOT_SIZE * 0.84,
  targetHeight,
}) => {
  const { scene } = useGLTF(url);

  const normalized = useMemo(() => {
    const clone = scene.clone(true);
    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });

    const box = new THREE.Box3().setFromObject(clone);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxHoriz = Math.max(size.x, size.z, 0.001);
    let scale = maxWidth / maxHoriz;
    if (targetHeight && size.y > 0.001) {
      scale = Math.min(scale, targetHeight / size.y);
    }

    clone.scale.setScalar(scale);
    clone.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    return clone;
  }, [scene, maxWidth, targetHeight]);

  return <primitive object={normalized} />;
};

/** 创建带玻璃幕墙反射与傍晚室内暖光的 PBR 建筑材质属性 */
function useFacadeMaterialProps(key: CompanyId | 'independent', repeatX = 1, repeatY = 1) {
  return useMemo(() => {
    const base = getFacadeTextures(key);
    if (repeatX === 1 && repeatY === 1) {
      return {
        map: base.map,
        roughnessMap: base.roughnessMap,
        emissiveMap: base.emissiveMap,
        emissive: new THREE.Color('#ffcb7d'),
        emissiveIntensity: 1.15,
        roughness: 1.0,
        metalness: 0.32,
      };
    }
    const map = base.map.clone();
    map.repeat.set(repeatX, repeatY);
    map.needsUpdate = true;

    const roughnessMap = base.roughnessMap.clone();
    roughnessMap.repeat.set(repeatX, repeatY);
    roughnessMap.needsUpdate = true;

    const emissiveMap = base.emissiveMap.clone();
    emissiveMap.repeat.set(repeatX, repeatY);
    emissiveMap.needsUpdate = true;

    return {
      map,
      roughnessMap,
      emissiveMap,
      emissive: new THREE.Color('#ffcb7d'),
      emissiveIntensity: 1.15,
      roughness: 1.0,
      metalness: 0.32,
    };
  }, [key, repeatX, repeatY]);
}

/** 面向南侧街道（+Z）的精致玻璃大堂门厅 + 金属雨棚 + 迎宾暖光 */
const HotelEntranceCanopy: React.FC<{ zPos: number; accentColor: string; width?: number }> = ({
  zPos,
  accentColor,
  width = 0.28,
}) => (
  <group position={[0, 0, zPos]}>
    {/* 挑高暖光玻璃大门 */}
    <mesh position={[0, 0.095, 0.008]}>
      <boxGeometry args={[width * 0.72, 0.16, 0.025]} />
      <meshStandardMaterial
        color="#fff2d6"
        emissive="#ffbd59"
        emissiveIntensity={1.65}
        roughness={0.15}
        metalness={0.2}
      />
    </mesh>
    {/* 大门两侧金属门柱 */}
    <mesh position={[-width * 0.4, 0.095, 0.015]} castShadow>
      <boxGeometry args={[0.022, 0.17, 0.03]} />
      <meshStandardMaterial color="#383f4d" roughness={0.35} metalness={0.75} />
    </mesh>
    <mesh position={[width * 0.4, 0.095, 0.015]} castShadow>
      <boxGeometry args={[0.022, 0.17, 0.03]} />
      <meshStandardMaterial color="#383f4d" roughness={0.35} metalness={0.75} />
    </mesh>
    {/* 挑出式金属大堂雨棚 */}
    <mesh position={[0, 0.185, 0.06]} castShadow>
      <boxGeometry args={[width + 0.06, 0.022, 0.12]} />
      <meshStandardMaterial color="#2a303c" roughness={0.35} metalness={0.72} />
    </mesh>
    {/* 雨棚前缘极细品牌发光灯条 */}
    <mesh position={[0, 0.185, 0.122]}>
      <boxGeometry args={[width + 0.04, 0.012, 0.01]} />
      <meshStandardMaterial
        color={accentColor}
        emissive={accentColor}
        emissiveIntensity={1.4}
        roughness={0.25}
      />
    </mesh>
    {/* 门口浅色大理石迎宾步道垫 */}
    <mesh position={[0, 0.008, 0.085]} receiveShadow>
      <boxGeometry args={[width * 0.9, 0.016, 0.17]} />
      <meshStandardMaterial color="#6e6b64" roughness={0.62} metalness={0.08} />
    </mesh>
  </group>
);

/** 1. 独立落子：街角两层暖石材精品小旅馆 */
export const IndependentInnModel: React.FC<{ manifest: ModelManifest }> = ({ manifest }) => {
  const facadeMat = useFacadeMaterialProps('independent', 1, 0.65);

  if (manifest.independent) {
    return (
      <Suspense fallback={null}>
        <ExternalGlbModel url={manifest.independent} maxWidth={PLOT_SIZE * 0.78} targetHeight={0.55} />
      </Suspense>
    );
  }

  return (
    <group>
      {/* 主体两层暖石小楼 */}
      <mesh position={[0, 0.18, -0.02]} castShadow receiveShadow>
        <boxGeometry args={[0.58, 0.36, 0.54]} />
        <meshStandardMaterial {...facadeMat} />
      </mesh>
      {/* 屋顶女儿墙压顶与挑檐 */}
      <mesh position={[0, 0.37, -0.02]} castShadow>
        <boxGeometry args={[0.62, 0.032, 0.58]} />
        <meshStandardMaterial color="#4b4740" roughness={0.65} metalness={0.2} />
      </mesh>
      {/* 屋顶小天台阁楼与绿植花箱 */}
      <mesh position={[-0.1, 0.43, -0.08]} castShadow>
        <boxGeometry args={[0.24, 0.1, 0.22]} />
        <meshStandardMaterial color="#70685e" roughness={0.72} />
      </mesh>
      <mesh position={[0.14, 0.41, 0.08]} castShadow>
        <boxGeometry args={[0.18, 0.05, 0.14]} />
        <meshStandardMaterial color="#365942" roughness={0.85} />
      </mesh>
      {/* 面向南侧人行道的精品门廊 */}
      <HotelEntranceCanopy zPos={0.25} accentColor="#f5c678" width={0.24} />
    </group>
  );
};

/** 2. 连锁公司非总部地皮：同品牌风格、略矮一截的精致分店副楼/裙楼 */
export const BranchHotelModel: React.FC<{
  companyId: CompanyId;
  seed: number;
  manifest: ModelManifest;
}> = ({ companyId, seed, manifest }) => {
  const meta = COMPANIES[companyId];
  const branchUrl = manifest[`${companyId}_branch`];

  // 根据坐标微调副楼高度与宽窄，形成自然错落的城市街区天际线（始终低于旗舰主楼）
  const height = 0.48 + (seed % 4) * 0.09; // 0.48 ~ 0.75
  const width = 0.62 + (seed % 3) * 0.04;
  const depth = 0.58 + ((seed + 1) % 3) * 0.04;
  const facadeMat = useFacadeMaterialProps(companyId, 1, Math.max(0.6, height * 1.1));

  if (branchUrl) {
    return (
      <Suspense fallback={null}>
        <ExternalGlbModel url={branchUrl} maxWidth={PLOT_SIZE * 0.82} targetHeight={0.78} />
      </Suspense>
    );
  }

  return (
    <group>
      {/* 底层石材裙房 */}
      <mesh position={[0, 0.11, 0]} castShadow receiveShadow>
        <boxGeometry args={[width + 0.06, 0.22, depth + 0.04]} />
        <meshStandardMaterial color="#343a46" roughness={0.62} metalness={0.28} />
      </mesh>
      {/* 副楼玻璃幕墙塔体 */}
      <mesh position={[0, 0.22 + (height - 0.22) / 2, -0.02]} castShadow receiveShadow>
        <boxGeometry args={[width, height - 0.22, depth - 0.04]} />
        <meshStandardMaterial {...facadeMat} />
      </mesh>
      {/* 屋顶金属压顶（真实深色屋面，不铺纯色块） */}
      <mesh position={[0, height + 0.015, -0.02]} castShadow receiveShadow>
        <boxGeometry args={[width + 0.03, 0.03, depth - 0.01]} />
        <meshStandardMaterial color="#252b36" roughness={0.58} metalness={0.38} />
      </mesh>
      {/* 四周极细品牌色发光檐口边线（空心四边，勾勒高级轮廓） */}
      {[
        { pos: [0, height + 0.032, -0.02 + (depth - 0.01) / 2] as [number, number, number], size: [width + 0.04, 0.014, 0.018] as [number, number, number] },
        { pos: [0, height + 0.032, -0.02 - (depth - 0.01) / 2] as [number, number, number], size: [width + 0.04, 0.014, 0.018] as [number, number, number] },
        { pos: [(width + 0.03) / 2, height + 0.032, -0.02] as [number, number, number], size: [0.018, 0.014, depth] as [number, number, number] },
        { pos: [-(width + 0.03) / 2, height + 0.032, -0.02] as [number, number, number], size: [0.018, 0.014, depth] as [number, number, number] },
      ].map((edge, idx) => (
        <mesh key={idx} position={edge.pos}>
          <boxGeometry args={edge.size} />
          <meshStandardMaterial
            color={meta.color}
            emissive={meta.color}
            emissiveIntensity={1.2}
            roughness={0.28}
          />
        </mesh>
      ))}
      {/* 屋顶微缩设备间与绿地屋顶 */}
      <mesh position={[-0.12, height + 0.072, -0.08]} castShadow>
        <boxGeometry args={[0.18, 0.08, 0.16]} />
        <meshStandardMaterial color="#3c4454" roughness={0.62} metalness={0.35} />
      </mesh>
      <mesh position={[0.14, height + 0.048, 0.06]} receiveShadow>
        <boxGeometry args={[0.18, 0.03, 0.14]} />
        <meshStandardMaterial color="#2f573e" roughness={0.85} />
      </mesh>
      {/* 南侧大堂入口与雨棚 */}
      <HotelEntranceCanopy zPos={(depth + 0.04) / 2} accentColor={meta.color} width={0.26} />
    </group>
  );
};

/**
 * 3. 7 家公司各自独立的偏真实地标级超高旗舰主楼（总部）
 * 告别纯色塑料：深色反射玻璃幕墙 + 拉丝金属/石材建筑骨架 + 室内错落暖光 + 品牌色优雅建筑灯带
 */
export const FlagshipHotelModel: React.FC<{
  companyId: CompanyId;
  manifest: ModelManifest;
}> = ({ companyId, manifest }) => {
  const meta = COMPANIES[companyId];
  const externalUrl = manifest[companyId];
  const facadeMat = useFacadeMaterialProps(companyId, 1, 1.35);
  const tallFacadeMat = useFacadeMaterialProps(companyId, 1, 1.85);

  if (externalUrl) {
    return (
      <Suspense fallback={null}>
        <ExternalGlbModel url={externalUrl} maxWidth={PLOT_SIZE * 0.88} targetHeight={2.0} />
      </Suspense>
    );
  }

  const metalTrim = { color: '#2b3240', roughness: 0.34, metalness: 0.72 };
  const brandGlow = {
    color: meta.color,
    emissive: meta.color,
    emissiveIntensity: 1.45,
    roughness: 0.25,
    metalness: 0.2,
  };

  switch (companyId) {
    case 'continental':
      // 大陆（青蓝灯带）：多层退台现代玻璃幕墙商务摩天楼
      return (
        <group>
          {/* 石材大堂裙楼 */}
          <mesh position={[0, 0.16, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.74, 0.32, 0.68]} />
            <meshStandardMaterial color="#2c3644" roughness={0.55} metalness={0.35} />
          </mesh>
          {/* 下段主楼 */}
          <mesh position={[-0.02, 0.56, -0.02]} castShadow receiveShadow>
            <boxGeometry args={[0.62, 0.52, 0.56]} />
            <meshStandardMaterial {...facadeMat} />
          </mesh>
          {/* 退台中段塔楼 */}
          <mesh position={[-0.05, 1.06, -0.04]} castShadow receiveShadow>
            <boxGeometry args={[0.46, 0.52, 0.44]} />
            <meshStandardMaterial {...facadeMat} />
          </mesh>
          {/* 顶部纤细高塔 */}
          <mesh position={[-0.07, 1.54, -0.05]} castShadow receiveShadow>
            <boxGeometry args={[0.32, 0.48, 0.32]} />
            <meshStandardMaterial {...facadeMat} />
          </mesh>
          {/* 建筑转角垂直金属肋柱与青蓝冠顶光带 */}
          <mesh position={[-0.07, 1.795, -0.05]}>
            <boxGeometry args={[0.35, 0.026, 0.35]} />
            <meshStandardMaterial {...brandGlow} />
          </mesh>
          <mesh position={[-0.05, 1.33, -0.04]}>
            <boxGeometry args={[0.48, 0.018, 0.46]} />
            <meshStandardMaterial {...brandGlow} />
          </mesh>
          {/* 顶层停机坪/观景天台与双天线 */}
          <mesh position={[-0.07, 1.84, -0.05]} castShadow>
            <boxGeometry args={[0.24, 0.06, 0.24]} />
            <meshStandardMaterial {...metalTrim} />
          </mesh>
          <mesh position={[-0.12, 2.0, -0.1]}>
            <cylinderGeometry args={[0.008, 0.014, 0.28, 6]} />
            <meshStandardMaterial {...metalTrim} />
          </mesh>
          <HotelEntranceCanopy zPos={0.34} accentColor={meta.color} width={0.32} />
        </group>
      );

    case 'luxor':
      // 豪华（绯红灯带）：复古红砖暖铜双塔度假大酒店 + 圆形玻璃穹顶宴会厅
      return (
        <group>
          {/* 宽大古典石材基座裙楼 */}
          <mesh position={[0, 0.22, 0.02]} castShadow receiveShadow>
            <boxGeometry args={[0.76, 0.44, 0.66]} />
            <meshStandardMaterial {...facadeMat} />
          </mesh>
          {/* 右后标志性圆柱玻璃穹顶宴会厅塔 */}
          <mesh position={[0.19, 0.56, -0.1]} castShadow receiveShadow>
            <cylinderGeometry args={[0.18, 0.19, 0.58, 24]} />
            <meshStandardMaterial {...facadeMat} />
          </mesh>
          <mesh position={[0.19, 0.86, -0.1]}>
            <cylinderGeometry args={[0.195, 0.195, 0.024, 24]} />
            <meshStandardMaterial {...brandGlow} />
          </mesh>
          <mesh position={[0.19, 0.89, -0.1]} castShadow>
            <sphereGeometry args={[0.16, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color="#3b4859" roughness={0.16} metalness={0.65} />
          </mesh>
          {/* 左后经典纤细钟楼尖塔 */}
          <mesh position={[-0.2, 0.66, -0.1]} castShadow receiveShadow>
            <boxGeometry args={[0.24, 0.78, 0.24]} />
            <meshStandardMaterial {...facadeMat} />
          </mesh>
          <mesh position={[-0.2, 1.07, -0.1]}>
            <boxGeometry args={[0.26, 0.022, 0.26]} />
            <meshStandardMaterial {...brandGlow} />
          </mesh>
          <mesh position={[-0.2, 1.18, -0.1]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <coneGeometry args={[0.16, 0.22, 4]} />
            <meshStandardMaterial color="#593230" roughness={0.45} metalness={0.55} />
          </mesh>
          {/* 裙楼前檐装饰线 */}
          <mesh position={[0, 0.445, 0.02]}>
            <boxGeometry args={[0.78, 0.02, 0.68]} />
            <meshStandardMaterial {...metalTrim} />
          </mesh>
          <HotelEntranceCanopy zPos={0.35} accentColor={meta.color} width={0.32} />
        </group>
      );

    case 'worldwide':
      // 世界（紫晶灯带）：未来感阶梯国际会议中心 + 环形玻璃空中酒廊
      return (
        <group>
          {/* 宽阔底层会议裙楼 */}
          <mesh position={[0, 0.2, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.76, 0.4, 0.7]} />
            <meshStandardMaterial {...facadeMat} />
          </mesh>
          {/* 中层收分玻璃主楼 */}
          <mesh position={[0, 0.6, -0.02]} castShadow receiveShadow>
            <boxGeometry args={[0.58, 0.44, 0.56]} />
            <meshStandardMaterial {...facadeMat} />
          </mesh>
          {/* 紫晶中腰环绕光带 */}
          <mesh position={[0, 0.83, -0.02]}>
            <boxGeometry args={[0.61, 0.024, 0.59]} />
            <meshStandardMaterial {...brandGlow} />
          </mesh>
          {/* 顶层圆筒形玻璃空中酒廊 */}
          <mesh position={[0, 1.04, -0.02]} castShadow receiveShadow>
            <cylinderGeometry args={[0.22, 0.24, 0.4, 24]} />
            <meshStandardMaterial {...facadeMat} />
          </mesh>
          {/* 环形顶冠光环 */}
          <mesh position={[0, 1.25, -0.02]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.23, 0.018, 10, 28]} />
            <meshStandardMaterial {...brandGlow} />
          </mesh>
          <mesh position={[0, 1.26, -0.02]} castShadow>
            <cylinderGeometry args={[0.19, 0.21, 0.05, 20]} />
            <meshStandardMaterial {...metalTrim} />
          </mesh>
          <HotelEntranceCanopy zPos={0.35} accentColor={meta.color} width={0.32} />
        </group>
      );

    case 'tower':
      // 大厦（鎏金灯带）：新古典暖金石材阶梯地标酒店 + 暖光飞檐顶层空中会所
      return (
        <group>
          {/* 四层规整阶梯建筑（写实玻璃与香槟石材立面） */}
          <mesh position={[0, 0.18, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.76, 0.36, 0.7]} />
            <meshStandardMaterial {...facadeMat} />
          </mesh>
          <mesh position={[0, 0.49, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.6, 0.28, 0.56]} />
            <meshStandardMaterial {...facadeMat} />
          </mesh>
          <mesh position={[0, 0.76, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.46, 0.26, 0.44]} />
            <meshStandardMaterial {...facadeMat} />
          </mesh>
          <mesh position={[0, 1.0, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.32, 0.24, 0.32]} />
            <meshStandardMaterial {...facadeMat} />
          </mesh>
          {/* 各层退台香槟金檐口线 */}
          <mesh position={[0, 0.365, 0]}>
            <boxGeometry args={[0.78, 0.018, 0.72]} />
            <meshStandardMaterial {...brandGlow} />
          </mesh>
          <mesh position={[0, 0.9, 0]}>
            <boxGeometry args={[0.48, 0.02, 0.46]} />
            <meshStandardMaterial {...brandGlow} />
          </mesh>
          {/* 顶层新东方挑檐屋顶会所 */}
          <mesh position={[0, 1.15, 0]} castShadow>
            <boxGeometry args={[0.42, 0.04, 0.36]} />
            <meshStandardMaterial color="#4a3f2f" roughness={0.38} metalness={0.62} />
          </mesh>
          <mesh position={[0, 1.19, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <coneGeometry args={[0.24, 0.14, 4]} />
            <meshStandardMaterial color="#6e5a3b" roughness={0.35} metalness={0.65} />
          </mesh>
          <HotelEntranceCanopy zPos={0.35} accentColor={meta.color} width={0.32} />
        </group>
      );

    case 'american':
      // 美国（蔚蓝灯带）：螺旋收分现代金融地标玻璃塔楼
      return (
        <group>
          {/* 底层石材与玻璃大堂基座 */}
          <mesh position={[0, 0.16, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.72, 0.32, 0.68]} />
            <meshStandardMaterial color="#252f42" roughness={0.5} metalness={0.42} />
          </mesh>
          {/* 5 层逐级旋转收分的现代玻璃幕墙扭转塔体 */}
          {[
            { y: 0.44, rTop: 0.29, rBot: 0.33, h: 0.28, rot: 0 },
            { y: 0.71, rTop: 0.25, rBot: 0.29, h: 0.28, rot: 0.35 },
            { y: 0.98, rTop: 0.21, rBot: 0.25, h: 0.28, rot: 0.7 },
            { y: 1.25, rTop: 0.17, rBot: 0.21, h: 0.28, rot: 1.05 },
            { y: 1.5, rTop: 0.12, rBot: 0.17, h: 0.24, rot: 1.4 },
          ].map((lvl, idx) => (
            <group key={idx} position={[0, lvl.y, -0.02]} rotation={[0, lvl.rot, 0]}>
              <mesh castShadow receiveShadow>
                <cylinderGeometry args={[lvl.rTop, lvl.rBot, lvl.h, 8]} />
                <meshStandardMaterial {...facadeMat} />
              </mesh>
              {/* 每层细蔚蓝光圈 */}
              <mesh position={[0, lvl.h / 2, 0]}>
                <cylinderGeometry args={[lvl.rTop + 0.008, lvl.rTop + 0.008, 0.016, 8]} />
                <meshStandardMaterial {...brandGlow} />
              </mesh>
            </group>
          ))}
          {/* 顶冠金属尖塔 */}
          <mesh position={[0, 1.76, -0.02]} castShadow>
            <cylinderGeometry args={[0.015, 0.05, 0.3, 8]} />
            <meshStandardMaterial {...metalTrim} />
          </mesh>
          <HotelEntranceCanopy zPos={0.34} accentColor={meta.color} width={0.32} />
        </group>
      );

    case 'festival':
      // 节庆（翡翠灯带）：多峰高低错落的空中花园现代度假塔群
      return (
        <group>
          {/* 底层连通度假大堂 */}
          <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.74, 0.28, 0.68]} />
            <meshStandardMaterial color="#273634" roughness={0.58} metalness={0.32} />
          </mesh>
          {/* 中央最高玻璃主塔 */}
          <mesh position={[0.02, 0.88, -0.06]} castShadow receiveShadow>
            <boxGeometry args={[0.3, 1.24, 0.3]} />
            <meshStandardMaterial {...tallFacadeMat} />
          </mesh>
          <mesh position={[0.02, 1.515, -0.06]}>
            <boxGeometry args={[0.32, 0.024, 0.32]} />
            <meshStandardMaterial {...brandGlow} />
          </mesh>
          {/* 左侧次高景观塔 + 空中花园露台 */}
          <mesh position={[-0.2, 0.68, 0.06]} castShadow receiveShadow>
            <boxGeometry args={[0.24, 0.86, 0.28]} />
            <meshStandardMaterial {...facadeMat} />
          </mesh>
          <mesh position={[-0.2, 1.125, 0.06]}>
            <boxGeometry args={[0.21, 0.035, 0.24]} />
            <meshStandardMaterial color="#2f6644" roughness={0.85} />
          </mesh>
          {/* 右侧退台观景塔 + 空中绿地 */}
          <mesh position={[0.22, 0.6, 0.04]} castShadow receiveShadow>
            <boxGeometry args={[0.24, 0.7, 0.28]} />
            <meshStandardMaterial {...facadeMat} />
          </mesh>
          <mesh position={[0.22, 0.965, 0.04]}>
            <boxGeometry args={[0.26, 0.02, 0.3]} />
            <meshStandardMaterial {...brandGlow} />
          </mesh>
          <mesh position={[0.22, 0.99, 0.04]}>
            <boxGeometry args={[0.2, 0.03, 0.22]} />
            <meshStandardMaterial color="#2f6644" roughness={0.85} />
          </mesh>
          <HotelEntranceCanopy zPos={0.34} accentColor={meta.color} width={0.32} />
        </group>
      );

    case 'imperial':
      // 帝国（琥珀橙灯带）：超高 8 瓣纵棱幕墙擎天旗舰塔 + 环绕圆顶大堂裙楼
      return (
        <group>
          {/* 奢华底层迎宾基座 */}
          <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.76, 0.28, 0.7]} />
            <meshStandardMaterial color="#362c28" roughness={0.52} metalness={0.42} />
          </mesh>
          {/* 中央超高幕墙核心圆柱主塔 */}
          <mesh position={[0, 1.06, -0.02]} castShadow receiveShadow>
            <cylinderGeometry args={[0.22, 0.26, 1.72, 24]} />
            <meshStandardMaterial {...tallFacadeMat} />
          </mesh>
          {/* 8 根标志性古铜金属纵棱竖肋直冲云霄 */}
          {Array.from({ length: 8 }).map((_, idx) => {
            const angle = (idx / 8) * Math.PI * 2;
            const r = 0.235;
            return (
              <mesh
                key={idx}
                position={[Math.cos(angle) * r, 1.08, -0.02 + Math.sin(angle) * r]}
                rotation={[0, -angle, 0]}
                castShadow
              >
                <boxGeometry args={[0.06, 1.78, 0.045]} />
                <meshStandardMaterial color="#7d5942" roughness={0.32} metalness={0.78} />
              </mesh>
            );
          })}
          {/* 顶部琥珀橙皇冠光环与收口穹顶 */}
          <mesh position={[0, 1.94, -0.02]}>
            <cylinderGeometry args={[0.24, 0.24, 0.032, 16]} />
            <meshStandardMaterial {...brandGlow} />
          </mesh>
          <mesh position={[0, 2.0, -0.02]} castShadow>
            <cylinderGeometry args={[0.16, 0.22, 0.09, 16]} />
            <meshStandardMaterial {...metalTrim} />
          </mesh>
          {/* 四角优雅小圆顶裙楼 */}
          {[
            [-0.25, -0.22],
            [0.25, -0.22],
            [-0.25, 0.2],
            [0.25, 0.2],
          ].map(([px, pz], idx) => (
            <group key={idx} position={[px, 0.28, pz]}>
              <mesh position={[0, 0.11, 0]} castShadow>
                <cylinderGeometry args={[0.09, 0.1, 0.22, 14]} />
                <meshStandardMaterial color="#594438" roughness={0.48} metalness={0.48} />
              </mesh>
              <mesh position={[0, 0.22, 0]} castShadow>
                <sphereGeometry args={[0.088, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
                <meshStandardMaterial color="#9e6b47" roughness={0.3} metalness={0.7} />
              </mesh>
            </group>
          ))}
          <HotelEntranceCanopy zPos={0.35} accentColor={meta.color} width={0.34} />
        </group>
      );
  }
};
