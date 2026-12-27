import React, { useMemo } from 'react';
import * as THREE from 'three';
import { BOARD_COLS, BOARD_ROWS, ROW_LABELS, coordToTileId } from '@shared/constants';
import {
  BOARD_FRAME_PAD,
  BOARD_GRID_DEPTH,
  BOARD_GRID_WIDTH,
  BOARD_TOTAL_DEPTH,
  BOARD_TOTAL_WIDTH,
} from './boardLayout';

/** 生成原版《并购风云》12×9 凹槽棋盘表面高清贴图 */
function createBoardGridTexture(): THREE.CanvasTexture {
  const cellPx = 144;
  const width = BOARD_COLS * cellPx;
  const height = BOARD_ROWS * cellPx;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // 棋盘底板：原版经典深炭灰注塑质感
  ctx.fillStyle = '#202632';
  ctx.fillRect(0, 0, width, height);

  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const x = c * cellPx;
      const y = r * cellPx;
      const pad = 9;
      const innerW = cellPx - pad * 2;
      const innerH = cellPx - pad * 2;

      // 格子外棱轻微高光
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 2, y + 2, cellPx - 4, cellPx - 4);

      // 凹槽内部深色
      ctx.fillStyle = '#141923';
      ctx.beginPath();
      ctx.roundRect(x + pad, y + pad, innerW, innerH, 10);
      ctx.fill();

      // 凹槽左上阴影 + 右下微光模拟真实凹槽深度
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(x + pad + 1, y + pad + 1, innerW - 2, innerH - 2, 9);
      ctx.stroke();

      // 居中印制原版坐标刻字（例如 4C）
      const label = coordToTileId(c, r);
      ctx.fillStyle = 'rgba(186, 198, 218, 0.48)';
      ctx.font = '700 34px "Segoe UI", "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x + cellPx / 2, y + cellPx / 2 + 1);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** 生成外框侧面或边缘行列索引贴图（1..12 / A..I） */
function createEdgeLabelTexture(labels: readonly string[], vertical: boolean): THREE.CanvasTexture {
  const step = 128;
  const width = vertical ? 80 : labels.length * step;
  const height = vertical ? labels.length * step : 80;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1a202c';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = 'rgba(203, 213, 225, 0.65)';
  ctx.font = '700 34px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  labels.forEach((lbl, idx) => {
    if (vertical) {
      ctx.fillText(lbl, width / 2, idx * step + step / 2);
    } else {
      ctx.fillText(lbl, idx * step + step / 2, height / 2);
    }
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export const BoardBase: React.FC = () => {
  const gridTexture = useMemo(() => createBoardGridTexture(), []);
  const colTexture = useMemo(
    () =>
      createEdgeLabelTexture(
        Array.from({ length: BOARD_COLS }, (_, i) => String(i + 1)),
        false,
      ),
    [],
  );
  const rowTexture = useMemo(() => createEdgeLabelTexture(ROW_LABELS, true), []);

  const slabThickness = 0.44;
  const rimHeight = 0.08;
  const rimWidth = BOARD_FRAME_PAD;

  return (
    <group name="floating-acquire-board">
      {/* 悬浮棋盘厚实主体（无桌面，底面结构完整） */}
      <mesh position={[0, -slabThickness / 2 - 0.01, 0]} receiveShadow castShadow>
        <boxGeometry args={[BOARD_TOTAL_WIDTH, slabThickness, BOARD_TOTAL_DEPTH]} />
        <meshStandardMaterial color="#181e29" roughness={0.55} metalness={0.18} />
      </mesh>

      {/* 棋盘底部阶梯底座，旋转到底部观察时立体感更像原版实体棋盘 */}
      <mesh position={[0, -slabThickness - 0.05, 0]} castShadow>
        <boxGeometry args={[BOARD_TOTAL_WIDTH - 0.36, 0.1, BOARD_TOTAL_DEPTH - 0.36]} />
        <meshStandardMaterial color="#111620" roughness={0.65} metalness={0.22} />
      </mesh>

      {/* 12×9 凹槽网格面板 */}
      <mesh position={[0, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[BOARD_GRID_WIDTH, BOARD_GRID_DEPTH]} />
        <meshStandardMaterial
          map={gridTexture}
          roughness={0.62}
          metalness={0.08}
        />
      </mesh>

      {/* 四周微凸原版注塑边框，带行列数字/字母刻标 */}
      {/* 上边框（1..12） */}
      <mesh
        position={[0, rimHeight / 2 - 0.01, -(BOARD_GRID_DEPTH / 2 + rimWidth / 2)]}
        receiveShadow
        castShadow
      >
        <boxGeometry args={[BOARD_TOTAL_WIDTH, rimHeight, rimWidth]} />
        <meshStandardMaterial color="#1d2432" roughness={0.48} metalness={0.2} />
      </mesh>
      <mesh
        position={[0, rimHeight - 0.006, -(BOARD_GRID_DEPTH / 2 + rimWidth / 2)]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[BOARD_GRID_WIDTH, rimWidth * 0.72]} />
        <meshStandardMaterial map={colTexture} roughness={0.55} metalness={0.1} />
      </mesh>

      {/* 下边框（1..12） */}
      <mesh
        position={[0, rimHeight / 2 - 0.01, BOARD_GRID_DEPTH / 2 + rimWidth / 2]}
        receiveShadow
        castShadow
      >
        <boxGeometry args={[BOARD_TOTAL_WIDTH, rimHeight, rimWidth]} />
        <meshStandardMaterial color="#1d2432" roughness={0.48} metalness={0.2} />
      </mesh>
      <mesh
        position={[0, rimHeight - 0.006, BOARD_GRID_DEPTH / 2 + rimWidth / 2]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[BOARD_GRID_WIDTH, rimWidth * 0.72]} />
        <meshStandardMaterial map={colTexture} roughness={0.55} metalness={0.1} />
      </mesh>

      {/* 左边框（A..I） */}
      <mesh
        position={[-(BOARD_GRID_WIDTH / 2 + rimWidth / 2), rimHeight / 2 - 0.01, 0]}
        receiveShadow
        castShadow
      >
        <boxGeometry args={[rimWidth, rimHeight, BOARD_GRID_DEPTH]} />
        <meshStandardMaterial color="#1d2432" roughness={0.48} metalness={0.2} />
      </mesh>
      <mesh
        position={[-(BOARD_GRID_WIDTH / 2 + rimWidth / 2), rimHeight - 0.006, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[rimWidth * 0.72, BOARD_GRID_DEPTH]} />
        <meshStandardMaterial map={rowTexture} roughness={0.55} metalness={0.1} />
      </mesh>

      {/* 右边框（A..I） */}
      <mesh
        position={[BOARD_GRID_WIDTH / 2 + rimWidth / 2, rimHeight / 2 - 0.01, 0]}
        receiveShadow
        castShadow
      >
        <boxGeometry args={[rimWidth, rimHeight, BOARD_GRID_DEPTH]} />
        <meshStandardMaterial color="#1d2432" roughness={0.48} metalness={0.2} />
      </mesh>
      <mesh
        position={[BOARD_GRID_WIDTH / 2 + rimWidth / 2, rimHeight - 0.006, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[rimWidth * 0.72, BOARD_GRID_DEPTH]} />
        <meshStandardMaterial map={rowTexture} roughness={0.55} metalness={0.1} />
      </mesh>

      {/* 棋盘四周一圈极细的金属质感腰线，增强悬空轮廓感 */}
      <mesh position={[0, -0.02, 0]}>
        <boxGeometry args={[BOARD_TOTAL_WIDTH + 0.03, 0.028, BOARD_TOTAL_DEPTH + 0.03]} />
        <meshStandardMaterial color="#3b475e" roughness={0.35} metalness={0.65} />
      </mesh>
    </group>
  );
};
