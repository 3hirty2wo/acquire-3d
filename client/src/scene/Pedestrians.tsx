import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BOARD_COLS, BOARD_ROWS } from '@shared/constants';
import type { CellState, CompanyId, CompanyState } from '@shared/types';
import {
  CELL_STEP,
  PED_SIDEWALK_OFFSET,
  SIDEWALK_Y,
  getLotEntranceCoords,
  roadLineX,
  roadLineZ,
} from './boardLayout';

interface ActiveHotelTarget {
  col: number;
  row: number;
  sidewalkX: number;
  sidewalkZ: number;
  doorX: number;
  doorZ: number;
  weight: number;
}

type PedState = 'walking' | 'entering' | 'inside' | 'exiting';

interface PedestrianAgent {
  state: PedState;
  x: number;
  z: number;
  /** 街道网格坐标：当前位于哪条路、沿哪个方向走 */
  axis: 'x' | 'z'; // 'x' 沿横向人行道走, 'z' 沿纵向人行道走
  dir: 1 | -1;
  laneIndex: number; // 横向道路 0..9 或纵向道路 0..12
  laneSide: 1 | -1; // 人行道位于道路哪一侧
  speed: number;
  phase: number;
  heading: number;
  targetHotel: ActiveHotelTarget | null;
  waitTimer: number;
  cooldown: number;
  scale: number;
}

const CLOTHING_PALETTE = [
  '#cbd5e1', // 浅米灰风衣
  '#475569', // 炭灰西装
  '#92745b', // 驼色大衣
  '#334155', // 藏青外套
  '#7c4d4d', // 暗酒红大衣
  '#3f594c', // 墨绿风衣
  '#b5a693', // 暖沙色外套
  '#64748b', // 石板蓝灰
];

function pickWeightedHotel(hotels: ActiveHotelTarget[]): ActiveHotelTarget | null {
  if (hotels.length === 0) return null;
  const total = hotels.reduce((sum, h) => sum + h.weight, 0);
  let r = Math.random() * total;
  for (const h of hotels) {
    r -= h.weight;
    if (r <= 0) return h;
  }
  return hotels[hotels.length - 1];
}

function createInitialAgent(index: number): PedestrianAgent {
  const axis: 'x' | 'z' = index % 2 === 0 ? 'x' : 'z';
  const dir: 1 | -1 = Math.random() > 0.5 ? 1 : -1;
  const laneSide: 1 | -1 = Math.random() > 0.5 ? 1 : -1;

  if (axis === 'x') {
    const laneIndex = Math.floor(Math.random() * (BOARD_ROWS + 1));
    const minX = roadLineX(0);
    const maxX = roadLineX(BOARD_COLS);
    return {
      state: 'walking',
      x: minX + Math.random() * (maxX - minX),
      z: roadLineZ(laneIndex) + laneSide * PED_SIDEWALK_OFFSET,
      axis,
      dir,
      laneIndex,
      laneSide,
      speed: 0.28 + Math.random() * 0.16,
      phase: Math.random() * Math.PI * 2,
      heading: dir > 0 ? Math.PI / 2 : -Math.PI / 2,
      targetHotel: null,
      waitTimer: 0,
      cooldown: 1 + Math.random() * 4,
      scale: 1,
    };
  } else {
    const laneIndex = Math.floor(Math.random() * (BOARD_COLS + 1));
    const minZ = roadLineZ(0);
    const maxZ = roadLineZ(BOARD_ROWS);
    return {
      state: 'walking',
      x: roadLineX(laneIndex) + laneSide * PED_SIDEWALK_OFFSET,
      z: minZ + Math.random() * (maxZ - minZ),
      axis,
      dir,
      laneIndex,
      laneSide,
      speed: 0.28 + Math.random() * 0.16,
      phase: Math.random() * Math.PI * 2,
      heading: dir > 0 ? 0 : Math.PI,
      targetHotel: null,
      waitTimer: 0,
      cooldown: 1 + Math.random() * 4,
      scale: 1,
    };
  }
}

interface PedestriansProps {
  board: CellState[][];
  companies: Record<CompanyId, CompanyState>;
  count: number;
}

/**
 * 活体街道行人系统（仅 3 次 InstancedMesh Draw Call，电脑/手机 60fps 流畅）
 * - 平时沿 12×9 人行道漫步、过十字路口
 * - 建起酒店或旅馆后，附近行人自动拐进大门口办理入住，并有住客陆续走出汇入街流
 * - 酒店规模越大、旗舰总部客流越旺
 */
export const Pedestrians: React.FC<PedestriansProps> = ({ board, companies, count }) => {
  const headRef = useRef<THREE.InstancedMesh>(null);
  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const legRef = useRef<THREE.InstancedMesh>(null);

  // 收集棋盘上所有已建成旅馆/酒店的南侧入口与客流权重
  const activeHotels = useMemo<ActiveHotelTarget[]>(() => {
    const list: ActiveHotelTarget[] = [];
    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const cell = board[r]?.[c];
        if (!cell || cell.type === 'empty') continue;
        const entrance = getLotEntranceCoords(c, r);
        let weight = 1.2; // 独立旅馆
        if (cell.type === 'company') {
          const comp = companies[cell.companyId];
          const isHQ = comp?.hqTileId === cell.tileId;
          weight = isHQ ? 5.5 + (comp?.size ?? 2) * 0.35 : 2.2;
        }
        list.push({ col: c, row: r, ...entrance, weight });
      }
    }
    return list;
  }, [board, companies]);

  const hotelsRef = useRef<ActiveHotelTarget[]>(activeHotels);
  hotelsRef.current = activeHotels;

  const agentsRef = useRef<PedestrianAgent[]>([]);
  if (agentsRef.current.length !== count) {
    agentsRef.current = Array.from({ length: count }, (_, i) => createInitialAgent(i));
  }

  // 初始化每个行人的日常服饰颜色
  useEffect(() => {
    if (!bodyRef.current || !headRef.current || !legRef.current) return;
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) {
      color.set(CLOTHING_PALETTE[i % CLOTHING_PALETTE.length]);
      bodyRef.current.setColorAt(i, color);
      color.set('#e6c2a3');
      headRef.current.setColorAt(i, color);
      color.set('#1e2430');
      legRef.current.setColorAt(i, color);
    }
    if (bodyRef.current.instanceColor) bodyRef.current.instanceColor.needsUpdate = true;
    if (headRef.current.instanceColor) headRef.current.instanceColor.needsUpdate = true;
    if (legRef.current.instanceColor) legRef.current.instanceColor.needsUpdate = true;
  }, [count]);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const minX = roadLineX(0) - PED_SIDEWALK_OFFSET;
  const maxX = roadLineX(BOARD_COLS) + PED_SIDEWALK_OFFSET;
  const minZ = roadLineZ(0) - PED_SIDEWALK_OFFSET;
  const maxZ = roadLineZ(BOARD_ROWS) + PED_SIDEWALK_OFFSET;

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const hotels = hotelsRef.current;
    const agents = agentsRef.current;

    if (!headRef.current || !bodyRef.current || !legRef.current) return;

    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      a.cooldown = Math.max(0, a.cooldown - dt);

      if (a.state === 'inside') {
        a.waitTimer -= dt;
        a.scale = 0;
        if (a.waitTimer <= 0) {
          const exitHotel = pickWeightedHotel(hotels);
          if (exitHotel) {
            a.state = 'exiting';
            a.targetHotel = exitHotel;
            a.x = exitHotel.doorX + (Math.random() - 0.5) * 0.05;
            a.z = exitHotel.doorZ;
            a.heading = 0; // 朝南走出大堂
            a.scale = 0.2;
          } else {
            // 如果棋盘上暂时没酒店了，重新回到街上走
            a.state = 'walking';
            a.scale = 1;
          }
        }
      } else if (a.state === 'entering' && a.targetHotel) {
        const dx = a.targetHotel.doorX - a.x;
        const dz = a.targetHotel.doorZ - a.z;
        const dist = Math.hypot(dx, dz);
        a.phase += dt * 11;
        a.heading = Math.atan2(dx, dz);

        if (dist < 0.03) {
          // 走进酒店大门，办理入住消失片刻
          a.state = 'inside';
          a.waitTimer = 1.8 + Math.random() * 3.8;
          a.scale = 0;
        } else {
          const step = Math.min(dist, a.speed * dt * 0.9);
          a.x += (dx / dist) * step;
          a.z += (dz / dist) * step;
          a.scale = Math.min(1, Math.max(0.25, dist / 0.14));
        }
      } else if (a.state === 'exiting' && a.targetHotel) {
        const dx = a.targetHotel.sidewalkX - a.x;
        const dz = a.targetHotel.sidewalkZ - a.z;
        const dist = Math.hypot(dx, dz);
        a.phase += dt * 11;
        a.heading = Math.atan2(dx, dz);

        if (dist < 0.03) {
          // 走到南侧人行道，汇入街流左转或右转
          a.state = 'walking';
          a.axis = 'x';
          a.laneIndex = a.targetHotel.row + 1;
          a.laneSide = -1; // 贴近该地块南侧人行道
          a.dir = Math.random() > 0.5 ? 1 : -1;
          a.z = a.targetHotel.sidewalkZ;
          a.x = a.targetHotel.sidewalkX;
          a.targetHotel = null;
          a.cooldown = 4 + Math.random() * 5;
          a.scale = 1;
        } else {
          const step = Math.min(dist, a.speed * dt * 0.9);
          a.x += (dx / dist) * step;
          a.z += (dz / dist) * step;
          a.scale = Math.min(1, Math.max(0.25, 1 - dist / 0.24));
        }
      } else {
        // walking：沿人行道平滑行走
        a.scale = 1;
        a.phase += dt * 10.5;
        const move = a.speed * dt;

        if (a.axis === 'x') {
          const prevX = a.x;
          a.x += a.dir * move;
          a.heading = a.dir > 0 ? Math.PI / 2 : -Math.PI / 2;

          // 到地界边缘掉头
          if (a.x < minX) {
            a.x = minX;
            a.dir = 1;
          } else if (a.x > maxX) {
            a.x = maxX;
            a.dir = -1;
          }

          // 检查是否经过某个酒店正门南侧人行道，被吸引走进酒店！
          if (a.cooldown <= 0 && hotels.length > 0) {
            for (let hIdx = 0; hIdx < hotels.length; hIdx++) {
              const h = hotels[hIdx];
              if (Math.abs(a.z - h.sidewalkZ) < 0.09) {
                const crossedDoor =
                  (prevX - h.sidewalkX) * (a.x - h.sidewalkX) <= 0 &&
                  Math.abs(a.x - h.sidewalkX) < 0.12;
                if (crossedDoor) {
                  const enterProb = Math.min(0.75, 0.22 + h.weight * 0.07);
                  if (Math.random() < enterProb) {
                    a.state = 'entering';
                    a.targetHotel = h;
                    break;
                  } else {
                    a.cooldown = 2.0;
                  }
                }
              }
            }
          }

          // 路过十字路口时随机拐进纵向街道
          if (a.state === 'walking') {
            const nearestColRoad = Math.round((a.x / CELL_STEP) + BOARD_COLS / 2);
            if (nearestColRoad >= 0 && nearestColRoad <= BOARD_COLS) {
              const turnX = roadLineX(nearestColRoad) + (a.dir > 0 ? -1 : 1) * PED_SIDEWALK_OFFSET;
              if ((prevX - turnX) * (a.x - turnX) <= 0 && Math.random() < 0.34) {
                a.axis = 'z';
                a.laneIndex = nearestColRoad;
                a.laneSide = a.dir > 0 ? -1 : 1;
                a.x = turnX;
                a.dir = Math.random() > 0.5 ? 1 : -1;
              }
            }
          }
        } else {
          const prevZ = a.z;
          a.z += a.dir * move;
          a.heading = a.dir > 0 ? 0 : Math.PI;

          if (a.z < minZ) {
            a.z = minZ;
            a.dir = 1;
          } else if (a.z > maxZ) {
            a.z = maxZ;
            a.dir = -1;
          }

          // 路过十字路口时随机拐进横向街道（容易逛到酒店正门）
          const nearestRowRoad = Math.round((a.z / CELL_STEP) + BOARD_ROWS / 2);
          if (nearestRowRoad >= 0 && nearestRowRoad <= BOARD_ROWS) {
            const turnZ = roadLineZ(nearestRowRoad) + (a.dir > 0 ? -1 : 1) * PED_SIDEWALK_OFFSET;
            if ((prevZ - turnZ) * (a.z - turnZ) <= 0 && Math.random() < 0.42) {
              a.axis = 'x';
              a.laneIndex = nearestRowRoad;
              a.laneSide = a.dir > 0 ? -1 : 1;
              a.z = turnZ;
              a.dir = Math.random() > 0.5 ? 1 : -1;
            }
          }
        }
      }

      // 更新该行人的 3 个实例化部件矩阵
      const s = a.scale;
      if (s <= 0.01) {
        dummy.scale.set(0, 0, 0);
        dummy.position.set(0, -10, 0);
        dummy.updateMatrix();
        headRef.current.setMatrixAt(i, dummy.matrix);
        bodyRef.current.setMatrixAt(i, dummy.matrix);
        legRef.current.setMatrixAt(i, dummy.matrix);
        continue;
      }

      const bob = Math.abs(Math.sin(a.phase)) * 0.007 * s;
      const sway = Math.sin(a.phase) * 0.08;

      // 腿部
      dummy.position.set(a.x, SIDEWALK_Y + 0.022 * s, a.z);
      dummy.rotation.set(sway, a.heading, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      legRef.current.setMatrixAt(i, dummy.matrix);

      // 躯干大衣
      dummy.position.set(a.x, SIDEWALK_Y + 0.064 * s + bob, a.z);
      dummy.rotation.set(0, a.heading, sway * 0.4);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      bodyRef.current.setMatrixAt(i, dummy.matrix);

      // 头部
      dummy.position.set(a.x, SIDEWALK_Y + 0.106 * s + bob, a.z);
      dummy.rotation.set(0, a.heading, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      headRef.current.setMatrixAt(i, dummy.matrix);
    }

    headRef.current.instanceMatrix.needsUpdate = true;
    bodyRef.current.instanceMatrix.needsUpdate = true;
    legRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group name="street-pedestrians">
      {/* 头部 */}
      <instancedMesh ref={headRef} args={[undefined, undefined, count]} castShadow>
        <sphereGeometry args={[0.017, 8, 8]} />
        <meshStandardMaterial roughness={0.65} metalness={0.05} />
      </instancedMesh>
      {/* 风衣/西装躯干 */}
      <instancedMesh ref={bodyRef} args={[undefined, undefined, count]} castShadow>
        <cylinderGeometry args={[0.014, 0.022, 0.058, 7]} />
        <meshStandardMaterial roughness={0.75} metalness={0.05} />
      </instancedMesh>
      {/* 下肢 */}
      <instancedMesh ref={legRef} args={[undefined, undefined, count]}>
        <boxGeometry args={[0.022, 0.038, 0.016]} />
        <meshStandardMaterial roughness={0.85} />
      </instancedMesh>
    </group>
  );
};
