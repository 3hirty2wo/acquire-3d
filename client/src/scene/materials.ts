import * as THREE from 'three';
import { BOARD_COLS, BOARD_ROWS, ROW_LABELS, coordToTileId } from '@shared/constants';
import type { CompanyId } from '@shared/types';
import {
  BLOCK_OUTER_SIZE,
  CELL_STEP,
  DISTRICT_TOP_DEPTH,
  DISTRICT_TOP_WIDTH,
  PLOT_SIZE,
  ROAD_WIDTH,
} from './boardLayout';

/** 确定性伪随机，保证纹理图案稳定一致 */
function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export interface DistrictTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

let cachedDistrictTextures: DistrictTextureSet | null = null;

/** 生成 12×9 微缩城市街道、斑马线、人行道与待开发地皮的高清 PBR 贴图集 */
export function getDistrictTextures(): DistrictTextureSet {
  if (cachedDistrictTextures) return cachedDistrictTextures;

  const pxPerUnit = 112;
  const width = Math.round(DISTRICT_TOP_WIDTH * pxPerUnit);
  const height = Math.round(DISTRICT_TOP_DEPTH * pxPerUnit);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;
  const cctx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rctx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bctx = bumpCanvas.getContext('2d')!;

  const rand = mulberry32(20261227);

  // 1) 沥青路面基底（深炭灰微带冷蓝，傍晚斜阳下高级不死黑）
  cctx.fillStyle = '#1b2029';
  cctx.fillRect(0, 0, width, height);

  // 路面粗糙度（中高粗糙 + 轻微光泽，数值 175/255 ≈ 0.68）
  rctx.fillStyle = 'rgb(172, 172, 172)';
  rctx.fillRect(0, 0, width, height);

  // 凹凸高度基准：路面较低（90）
  bctx.fillStyle = 'rgb(90, 90, 90)';
  bctx.fillRect(0, 0, width, height);

  // 细微沥青骨料颗粒
  for (let i = 0; i < 24000; i++) {
    const x = rand() * width;
    const y = rand() * height;
    const shade = rand() > 0.5 ? 255 : 0;
    cctx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, ${0.02 + rand() * 0.035})`;
    cctx.fillRect(x, y, 2, 2);

    const bVal = 80 + Math.floor(rand() * 24);
    bctx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    bctx.fillRect(x, y, 2, 2);
  }

  const roadPx = ROAD_WIDTH * pxPerUnit;
  const stepPx = CELL_STEP * pxPerUnit;
  const blockPx = BLOCK_OUTER_SIZE * pxPerUnit;
  const plotPx = PLOT_SIZE * pxPerUnit;

  // 2) 车道虚线分道线（横向与纵向道路中心）
  cctx.strokeStyle = 'rgba(218, 224, 236, 0.24)';
  cctx.lineWidth = 2.2;
  cctx.setLineDash([12, 14]);

  for (let c = 0; c <= BOARD_COLS; c++) {
    const rx = roadPx / 2 + c * stepPx;
    cctx.beginPath();
    cctx.moveTo(rx, roadPx * 0.5);
    cctx.lineTo(rx, height - roadPx * 0.5);
    cctx.stroke();
  }
  for (let r = 0; r <= BOARD_ROWS; r++) {
    const ry = roadPx / 2 + r * stepPx;
    cctx.beginPath();
    cctx.moveTo(roadPx * 0.5, ry);
    cctx.lineTo(width - roadPx * 0.5, ry);
    cctx.stroke();
  }
  cctx.setLineDash([]);

  // 3) 十字路口精致斑马线
  cctx.fillStyle = 'rgba(226, 232, 240, 0.34)';
  for (let c = 0; c <= BOARD_COLS; c++) {
    const ix = roadPx / 2 + c * stepPx;
    for (let r = 0; r <= BOARD_ROWS; r++) {
      const iy = roadPx / 2 + r * stepPx;
      // 路口中心微暗方框清理虚线
      cctx.fillStyle = '#1c212b';
      cctx.fillRect(ix - roadPx * 0.48, iy - roadPx * 0.48, roadPx * 0.96, roadPx * 0.96);

      // 四向斑马线
      cctx.fillStyle = 'rgba(226, 232, 240, 0.34)';
      const stripeW = 3;
      const stripeL = 9;
      for (let s = -2; s <= 2; s++) {
        const off = s * 6;
        if (r < BOARD_ROWS) {
          cctx.fillRect(ix + off - stripeW / 2, iy + roadPx * 0.5 + 2, stripeW, stripeL);
        }
        if (r > 0) {
          cctx.fillRect(ix + off - stripeW / 2, iy - roadPx * 0.5 - stripeL - 2, stripeW, stripeL);
        }
        if (c < BOARD_COLS) {
          cctx.fillRect(ix + roadPx * 0.5 + 2, iy + off - stripeW / 2, stripeL, stripeW);
        }
        if (c > 0) {
          cctx.fillRect(ix - roadPx * 0.5 - stripeL - 2, iy + off - stripeW / 2, stripeL, stripeW);
        }
      }
    }
  }

  // 4) 绘制 12×9 每块街区：花岗岩石板人行道 + 待开发精致地皮 + 低调规划编号
  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const cx = roadPx / 2 + (c + 0.5) * stepPx;
      const cy = roadPx / 2 + (r + 0.5) * stepPx;

      const bx = cx - blockPx / 2;
      const by = cy - blockPx / 2;

      // 人行道外圈压暗阴影（路缘石接触阴影）
      cctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      cctx.beginPath();
      cctx.roundRect(bx - 3, by - 3, blockPx + 6, blockPx + 6, 12);
      cctx.fill();

      // 人行道暖灰石板底色
      cctx.fillStyle = '#474f5c';
      cctx.beginPath();
      cctx.roundRect(bx, by, blockPx, blockPx, 9);
      cctx.fill();

      // 人行道石板粗糙度与微微抬升的凹凸高度
      rctx.fillStyle = 'rgb(205, 205, 205)';
      rctx.beginPath();
      rctx.roundRect(bx, by, blockPx, blockPx, 9);
      rctx.fill();

      bctx.fillStyle = 'rgb(165, 165, 165)';
      bctx.beginPath();
      bctx.roundRect(bx, by, blockPx, blockPx, 9);
      bctx.fill();

      // 人行道砖缝线条
      cctx.strokeStyle = 'rgba(20, 24, 32, 0.35)';
      cctx.lineWidth = 1;
      for (let t = 1; t < 4; t++) {
        const lineX = bx + (blockPx / 4) * t;
        cctx.beginPath();
        cctx.moveTo(lineX, by + 2);
        cctx.lineTo(lineX, by + blockPx - 2);
        cctx.stroke();

        const lineY = by + (blockPx / 4) * t;
        cctx.beginPath();
        cctx.moveTo(bx + 2, lineY);
        cctx.lineTo(bx + blockPx - 2, lineY);
        cctx.stroke();
      }

      // 路缘石外沿微亮倒角高光
      cctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
      cctx.lineWidth = 1.6;
      cctx.beginPath();
      cctx.roundRect(bx + 1, by + 1, blockPx - 2, blockPx - 2, 8);
      cctx.stroke();

      // 中央待开发地皮（深暖灰规划广场石板 + 微细网格 + 低调蚀刻编号）
      const px = cx - plotPx / 2;
      const py = cy - plotPx / 2;

      cctx.fillStyle = '#2d3440';
      cctx.beginPath();
      cctx.roundRect(px, py, plotPx, plotPx, 5);
      cctx.fill();

      // 地皮四周精致低矮规划线（模拟建筑用地红线）
      cctx.strokeStyle = 'rgba(214, 193, 152, 0.24)';
      cctx.lineWidth = 1.5;
      cctx.beginPath();
      cctx.roundRect(px + 4, py + 4, plotPx - 8, plotPx - 8, 3);
      cctx.stroke();

      // 地皮石板稍微高于人行道
      bctx.fillStyle = 'rgb(200, 200, 200)';
      bctx.beginPath();
      bctx.roundRect(px, py, plotPx, plotPx, 5);
      bctx.fill();

      rctx.fillStyle = 'rgb(190, 190, 190)';
      rctx.beginPath();
      rctx.roundRect(px, py, plotPx, plotPx, 5);
      rctx.fill();

      // 地皮正中低调优雅的规划编号（1A ~ 12I）
      const label = coordToTileId(c, r);
      cctx.fillStyle = 'rgba(226, 214, 188, 0.42)';
      cctx.font = '700 28px "Segoe UI", "PingFang SC", sans-serif';
      cctx.textAlign = 'center';
      cctx.textBaseline = 'middle';
      cctx.fillText(label, cx, cy + 1);
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = 4;

  cachedDistrictTextures = { map, roughnessMap, bumpMap };
  return cachedDistrictTextures;
}

/** 生成环城外沿精致金属质感行列坐标条（1..12 / A..I） */
export function createEdgeMarkerTexture(
  labels: readonly string[],
  vertical: boolean,
): THREE.CanvasTexture {
  const step = 128;
  const width = vertical ? 72 : labels.length * step;
  const height = vertical ? labels.length * step : 72;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1d222c';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = 'rgba(232, 209, 165, 0.78)';
  ctx.font = '700 32px "Segoe UI", sans-serif';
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

export interface FacadeTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
}

const facadeCache = new Map<string, FacadeTextureSet>();

export interface FacadeStyleConfig {
  wallColor: string;
  mullionColor: string;
  glassColor: string;
  cols: number;
  rows: number;
  litChance: number;
  warmTone: string;
  seed: number;
}

/** 7 家公司 + 独立旅馆各自的写实建筑立面材质配置（彻底去除塑料感） */
export const FACADE_PRESETS: Record<CompanyId | 'independent', FacadeStyleConfig> = {
  independent: {
    wallColor: '#8d8376', // 暖米灰石材墙面
    mullionColor: '#463f38',
    glassColor: '#1d2d3d',
    cols: 4,
    rows: 4,
    litChance: 0.62,
    warmTone: '#ffca7a',
    seed: 101,
  },
  continental: {
    wallColor: '#374859', // 蓝灰拉丝铝板幕墙骨架
    mullionColor: '#5c7288',
    glassColor: '#132a3e',
    cols: 6,
    rows: 10,
    litChance: 0.48,
    warmTone: '#ffd89b',
    seed: 202,
  },
  luxor: {
    wallColor: '#7a4542', // 复古暖红砖/暗铜石材
    mullionColor: '#4e2d2b',
    glassColor: '#1d2532',
    cols: 5,
    rows: 6,
    litChance: 0.56,
    warmTone: '#ffbe6b',
    seed: 303,
  },
  worldwide: {
    wallColor: '#463f57', // 暗紫灰金属石材复合立面
    mullionColor: '#6d6285',
    glassColor: '#192238',
    cols: 5,
    rows: 8,
    litChance: 0.5,
    warmTone: '#ffd394',
    seed: 404,
  },
  tower: {
    wallColor: '#9e8d70', // 经典香槟暖石材立面
    mullionColor: '#6b5c43',
    glassColor: '#1e2b38',
    cols: 6,
    rows: 7,
    litChance: 0.55,
    warmTone: '#ffd080',
    seed: 505,
  },
  american: {
    wallColor: '#35435e', // 深钴蓝钢结构玻璃幕墙
    mullionColor: '#667ca6',
    glassColor: '#11223d',
    cols: 6,
    rows: 10,
    litChance: 0.46,
    warmTone: '#ffe0a8',
    seed: 606,
  },
  festival: {
    wallColor: '#3b4f4a', // 深松石绿现代幕墙与石材
    mullionColor: '#6b857e',
    glassColor: '#122b2b',
    cols: 5,
    rows: 9,
    litChance: 0.52,
    warmTone: '#ffd58c',
    seed: 707,
  },
  imperial: {
    wallColor: '#5c473e', // 奢华古铜棕金属幕墙框架
    mullionColor: '#946f59',
    glassColor: '#1c2433',
    cols: 6,
    rows: 12,
    litChance: 0.5,
    warmTone: '#ffc978',
    seed: 808,
  },
};

/** 生成写实酒店玻璃幕墙 PBR 贴图套件（高反光玻璃 + 哑光石材/金属窗框 + 傍晚错落暖光） */
export function getFacadeTextures(key: CompanyId | 'independent'): FacadeTextureSet {
  const cached = facadeCache.get(key);
  if (cached) return cached;

  const cfg = FACADE_PRESETS[key];
  const size = 512;

  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cctx = cCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rctx = rCanvas.getContext('2d')!;

  const eCanvas = document.createElement('canvas');
  eCanvas.width = size;
  eCanvas.height = size;
  const ectx = eCanvas.getContext('2d')!;

  // 实体墙面 / 金属框架底层
  cctx.fillStyle = cfg.wallColor;
  cctx.fillRect(0, 0, size, size);

  // 墙面偏哑光（粗糙度 ~0.72 -> 184）
  rctx.fillStyle = 'rgb(184, 184, 184)';
  rctx.fillRect(0, 0, size, size);

  // 自发光底层纯黑
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, size, size);

  const rand = mulberry32(cfg.seed);
  const cellW = size / cfg.cols;
  const cellH = size / cfg.rows;
  const padX = cellW * 0.14;
  const padY = cellH * 0.18;

  // 细微石材/金属拉丝水平肌理
  for (let y = 0; y < size; y += 4) {
    cctx.fillStyle = `rgba(255, 255, 255, ${rand() * 0.035})`;
    cctx.fillRect(0, y, size, 2);
  }

  for (let row = 0; row < cfg.rows; row++) {
    const isLobbyFloor = row === cfg.rows - 1;
    // 楼层腰线装饰
    cctx.fillStyle = cfg.mullionColor;
    cctx.fillRect(0, row * cellH, size, Math.max(3, cellH * 0.1));

    for (let col = 0; col < cfg.cols; col++) {
      const wx = col * cellW + padX;
      const wy = row * cellH + padY;
      const ww = cellW - padX * 2;
      const wh = cellH - padY * 1.5;

      // 玻璃区域：漫反射为深色反光玻璃
      const isLit = isLobbyFloor || rand() < cfg.litChance;
      cctx.fillStyle = isLit ? '#3a342c' : cfg.glassColor;
      cctx.fillRect(wx, wy, ww, wh);

      // 窗框内暗边（立体窗洞纵深感）
      cctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
      cctx.lineWidth = 2;
      cctx.strokeRect(wx, wy, ww, wh);

      // 玻璃区域低粗糙度（~0.12 -> 30），清晰反射傍晚环境光
      rctx.fillStyle = 'rgb(30, 30, 30)';
      rctx.fillRect(wx, wy, ww, wh);

      // 傍晚室内暖黄灯光（大堂更亮更均匀，客房带柔和渐变与窗帘遮挡变化）
      if (isLit) {
        const grad = ectx.createLinearGradient(wx, wy, wx, wy + wh);
        const brightness = isLobbyFloor ? 0.92 : 0.42 + rand() * 0.52;
        grad.addColorStop(0, `rgba(255, 198, 118, ${brightness * 0.65})`);
        grad.addColorStop(1, `rgba(255, 224, 166, ${brightness})`);
        ectx.fillStyle = grad;
        ectx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);

        // 偶尔模拟半拉窗帘的真实细节
        if (!isLobbyFloor && rand() < 0.35) {
          ectx.fillStyle = 'rgba(0, 0, 0, 0.58)';
          ectx.fillRect(wx + 2, wy + 2, (ww - 4) * (0.28 + rand() * 0.25), wh - 4);
        }
      }
    }
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  const emissiveMap = new THREE.CanvasTexture(eCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;

  const set = { map, roughnessMap, emissiveMap };
  facadeCache.set(key, set);
  return set;
}

let cachedGlowTexture: THREE.CanvasTexture | null = null;

/** 生成柔和暖金色径向灯晕贴图（用于路灯头与酒店入口迎宾光） */
export function getWarmGlowTexture(): THREE.CanvasTexture {
  if (cachedGlowTexture) return cachedGlowTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 240, 200, 0.95)');
  grad.addColorStop(0.28, 'rgba(255, 202, 118, 0.5)');
  grad.addColorStop(0.65, 'rgba(255, 166, 74, 0.12)');
  grad.addColorStop(1, 'rgba(255, 150, 50, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedGlowTexture = tex;
  return tex;
}

export { ROW_LABELS };
