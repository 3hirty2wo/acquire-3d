import React, { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { BOARD_COLS, BOARD_ROWS, ROW_LABELS } from '@shared/constants';
import {
  DISTRICT_BORDER,
  DISTRICT_TOP_DEPTH,
  DISTRICT_TOP_WIDTH,
  DISTRICT_TOTAL_DEPTH,
  DISTRICT_TOTAL_WIDTH,
  ROAD_WIDTH,
  ROAD_Y,
  SIDEWALK_Y,
  roadLineX,
  roadLineZ,
} from './boardLayout';
import {
  createEdgeMarkerTexture,
  getDistrictTextures,
  getWarmGlowTexture,
} from './materials';

/**
 * 傍晚黄金时刻悬空微缩城市“地界”（无桌面）
 * 包含：精工深岩浮岛基座 + 12×9 沥青街道/斑马线/人行道/规划地皮 + InstancedMesh 路灯与行道树
 */
export const CityDistrict: React.FC = () => {
  const districtTex = useMemo(() => getDistrictTextures(), []);
  const glowTex = useMemo(() => getWarmGlowTexture(), []);
  const colMarkerTex = useMemo(
    () =>
      createEdgeMarkerTexture(
        Array.from({ length: BOARD_COLS }, (_, i) => String(i + 1)),
        false,
      ),
    [],
  );
  const rowMarkerTex = useMemo(() => createEdgeMarkerTexture(ROW_LABELS, true), []);

  // 计算十字路口路灯位置（隔一放一避免过密挡视野，同时保留傍晚温暖街灯韵味）
  const lampPositions = useMemo<[number, number][]>(() => {
    const pts: [number, number][] = [];
    const offset = ROAD_WIDTH / 2 + 0.05;
    for (let c = 0; c <= BOARD_COLS; c += 2) {
      for (let r = 0; r <= BOARD_ROWS; r += 2) {
        const ix = roadLineX(c);
        const iz = roadLineZ(r);
        const dx = c === BOARD_COLS ? -offset : offset;
        const dz = r === BOARD_ROWS ? -offset : offset;
        pts.push([ix + dx, iz + dz]);
      }
    }
    return pts;
  }, []);

  // 外围环城人行道与部分街角点缀低模修剪行道树
  const treePositions = useMemo<[number, number, number][]>(() => {
    const pts: [number, number, number][] = [];
    const offset = ROAD_WIDTH / 2 + 0.06;
    for (let c = 1; c < BOARD_COLS; c += 2) {
      for (let r = 1; r < BOARD_ROWS; r += 2) {
        const ix = roadLineX(c);
        const iz = roadLineZ(r);
        const scale = 0.85 + ((c * 7 + r * 13) % 5) * 0.06;
        pts.push([ix + offset, iz + offset, scale]);
      }
    }
    return pts;
  }, []);

  const lampPoleRef = useRef<THREE.InstancedMesh>(null);
  const lampHeadRef = useRef<THREE.InstancedMesh>(null);
  const treeTrunkRef = useRef<THREE.InstancedMesh>(null);
  const treeCrownRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();

    if (lampPoleRef.current && lampHeadRef.current) {
      lampPositions.forEach(([x, z], idx) => {
        dummy.position.set(x, SIDEWALK_Y + 0.14, z);
        dummy.scale.set(1, 1, 1);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        lampPoleRef.current!.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(x, SIDEWALK_Y + 0.285, z);
        dummy.updateMatrix();
        lampHeadRef.current!.setMatrixAt(idx, dummy.matrix);
      });
      lampPoleRef.current.instanceMatrix.needsUpdate = true;
      lampHeadRef.current.instanceMatrix.needsUpdate = true;
    }

    if (treeTrunkRef.current && treeCrownRef.current) {
      treePositions.forEach(([x, z, s], idx) => {
        dummy.position.set(x, SIDEWALK_Y + 0.065 * s, z);
        dummy.scale.set(s, s, s);
        dummy.rotation.set(0, idx * 1.1, 0);
        dummy.updateMatrix();
        treeTrunkRef.current!.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(x, SIDEWALK_Y + 0.18 * s, z);
        dummy.updateMatrix();
        treeCrownRef.current!.setMatrixAt(idx, dummy.matrix);
      });
      treeTrunkRef.current.instanceMatrix.needsUpdate = true;
      treeCrownRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [lampPositions, treePositions]);

  const slabH = 0.64;

  return (
    <group name="floating-city-district">
      {/* 1. 悬空精工深岩浮岛主体（无桌面，360° 旋转切面扎实） */}
      <mesh position={[0, -slabH / 2 - 0.015, 0]} receiveShadow castShadow>
        <boxGeometry args={[DISTRICT_TOTAL_WIDTH, slabH, DISTRICT_TOTAL_DEPTH]} />
        <meshStandardMaterial color="#181c24" roughness={0.72} metalness={0.18} />
      </mesh>

      {/* 浮岛底部两层收敛建筑基座 */}
      <mesh position={[0, -slabH - 0.11, 0]}>
        <boxGeometry args={[DISTRICT_TOTAL_WIDTH - 0.65, 0.2, DISTRICT_TOTAL_DEPTH - 0.65]} />
        <meshStandardMaterial color="#11151d" roughness={0.78} metalness={0.22} />
      </mesh>
      <mesh position={[0, -slabH - 0.25, 0]}>
        <boxGeometry args={[DISTRICT_TOTAL_WIDTH - 1.5, 0.1, DISTRICT_TOTAL_DEPTH - 1.5]} />
        <meshStandardMaterial color="#0b0f16" roughness={0.82} metalness={0.25} />
      </mesh>

      {/* 环绕悬空地界的香槟金细腰线（增强高端建筑沙盘边框质感） */}
      <mesh position={[0, -0.025, 0]}>
        <boxGeometry args={[DISTRICT_TOTAL_WIDTH + 0.04, 0.032, DISTRICT_TOTAL_DEPTH + 0.04]} />
        <meshStandardMaterial color="#b89862" roughness={0.32} metalness={0.78} />
      </mesh>

      {/* 2. 12×9 沥青街道 + 斑马线 + 人行道 + 待开发地皮主平面 */}
      <mesh position={[0, ROAD_Y, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[DISTRICT_TOP_WIDTH, DISTRICT_TOP_DEPTH]} />
        <meshStandardMaterial
          map={districtTex.map}
          roughnessMap={districtTex.roughnessMap}
          bumpMap={districtTex.bumpMap}
          bumpScale={0.028}
          roughness={0.92}
          metalness={0.08}
        />
      </mesh>

      {/* 3. 四周微凸石材外缘与行列金属标牌（1..12 / A..I） */}
      {/* 北边 1..12 */}
      <mesh
        position={[0, 0.02, -(DISTRICT_TOP_DEPTH / 2 + DISTRICT_BORDER / 2)]}
        receiveShadow
      >
        <boxGeometry args={[DISTRICT_TOTAL_WIDTH, 0.05, DISTRICT_BORDER]} />
        <meshStandardMaterial color="#212733" roughness={0.58} metalness={0.25} />
      </mesh>
      <mesh
        position={[0, 0.048, -(DISTRICT_TOP_DEPTH / 2 + DISTRICT_BORDER / 2)]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[BOARD_COLS * 1.48, DISTRICT_BORDER * 0.72]} />
        <meshStandardMaterial map={colMarkerTex} roughness={0.5} metalness={0.25} />
      </mesh>

      {/* 南边 1..12 */}
      <mesh position={[0, 0.02, DISTRICT_TOP_DEPTH / 2 + DISTRICT_BORDER / 2]} receiveShadow>
        <boxGeometry args={[DISTRICT_TOTAL_WIDTH, 0.05, DISTRICT_BORDER]} />
        <meshStandardMaterial color="#212733" roughness={0.58} metalness={0.25} />
      </mesh>
      <mesh
        position={[0, 0.048, DISTRICT_TOP_DEPTH / 2 + DISTRICT_BORDER / 2]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[BOARD_COLS * 1.48, DISTRICT_BORDER * 0.72]} />
        <meshStandardMaterial map={colMarkerTex} roughness={0.5} metalness={0.25} />
      </mesh>

      {/* 西边 A..I */}
      <mesh
        position={[-(DISTRICT_TOP_WIDTH / 2 + DISTRICT_BORDER / 2), 0.02, 0]}
        receiveShadow
      >
        <boxGeometry args={[DISTRICT_BORDER, 0.05, DISTRICT_TOP_DEPTH]} />
        <meshStandardMaterial color="#212733" roughness={0.58} metalness={0.25} />
      </mesh>
      <mesh
        position={[-(DISTRICT_TOP_WIDTH / 2 + DISTRICT_BORDER / 2), 0.048, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[DISTRICT_BORDER * 0.72, BOARD_ROWS * 1.48]} />
        <meshStandardMaterial map={rowMarkerTex} roughness={0.5} metalness={0.25} />
      </mesh>

      {/* 东边 A..I */}
      <mesh position={[DISTRICT_TOP_WIDTH / 2 + DISTRICT_BORDER / 2, 0.02, 0]} receiveShadow>
        <boxGeometry args={[DISTRICT_BORDER, 0.05, DISTRICT_TOP_DEPTH]} />
        <meshStandardMaterial color="#212733" roughness={0.58} metalness={0.25} />
      </mesh>
      <mesh
        position={[DISTRICT_TOP_WIDTH / 2 + DISTRICT_BORDER / 2, 0.048, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[DISTRICT_BORDER * 0.72, BOARD_ROWS * 1.48]} />
        <meshStandardMaterial map={rowMarkerTex} roughness={0.5} metalness={0.25} />
      </mesh>

      {/* 4. 批量实例化暖光微缩路灯（仅 2 次 Draw Call） */}
      <instancedMesh
        ref={lampPoleRef}
        args={[undefined, undefined, lampPositions.length]}
        castShadow
      >
        <cylinderGeometry args={[0.011, 0.016, 0.28, 6]} />
        <meshStandardMaterial color="#2c3340" roughness={0.4} metalness={0.7} />
      </instancedMesh>
      <instancedMesh ref={lampHeadRef} args={[undefined, undefined, lampPositions.length]}>
        <sphereGeometry args={[0.026, 8, 8]} />
        <meshStandardMaterial
          color="#fff1cc"
          emissive="#ffb84d"
          emissiveIntensity={2.2}
          roughness={0.2}
        />
      </instancedMesh>

      {/* 路灯柔和暖光晕（极低开销 Additive Sprite） */}
      {lampPositions.map(([x, z], idx) => (
        <sprite key={idx} position={[x, SIDEWALK_Y + 0.285, z]} scale={[0.36, 0.36, 1]}>
          <spriteMaterial
            map={glowTex}
            transparent
            opacity={0.48}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </sprite>
      ))}

      {/* 5. 批量实例化街角微缩修剪行道树（仅 2 次 Draw Call） */}
      <instancedMesh
        ref={treeTrunkRef}
        args={[undefined, undefined, treePositions.length]}
        castShadow
      >
        <cylinderGeometry args={[0.016, 0.024, 0.13, 6]} />
        <meshStandardMaterial color="#4a3a2d" roughness={0.85} />
      </instancedMesh>
      <instancedMesh
        ref={treeCrownRef}
        args={[undefined, undefined, treePositions.length]}
        castShadow
        receiveShadow
      >
        <dodecahedronGeometry args={[0.095, 1]} />
        <meshStandardMaterial color="#2e4d3a" roughness={0.82} metalness={0.04} />
      </instancedMesh>
    </group>
  );
};
