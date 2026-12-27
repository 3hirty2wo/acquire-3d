import { BOARD_COLS, BOARD_ROWS } from '@shared/constants';

/**
 * 12×9 微缩城市地界空间参数
 * 每块地皮四面由人行道与双向沥青街道围合
 */
export const CELL_STEP = 1.48;
export const PLOT_SIZE = 0.94; // 单块建筑地皮宽/深
export const SIDEWALK_WIDTH = 0.1; // 每侧人行道宽度
export const BLOCK_OUTER_SIZE = PLOT_SIZE + SIDEWALK_WIDTH * 2; // 1.14（地皮+人行道）
export const ROAD_WIDTH = CELL_STEP - BLOCK_OUTER_SIZE; // 0.34（双车道柏油街道）

/** 顶面完整街区尺寸（含最外圈完整环城道路） */
export const DISTRICT_TOP_WIDTH = BOARD_COLS * CELL_STEP + ROAD_WIDTH; // 18.10
export const DISTRICT_TOP_DEPTH = BOARD_ROWS * CELL_STEP + ROAD_WIDTH; // 13.66

/** 浮岛外沿精工石材边框 */
export const DISTRICT_BORDER = 0.42;
export const DISTRICT_TOTAL_WIDTH = DISTRICT_TOP_WIDTH + DISTRICT_BORDER * 2;
export const DISTRICT_TOTAL_DEPTH = DISTRICT_TOP_DEPTH + DISTRICT_BORDER * 2;

/** 地皮基座顶面 Y 坐标（略高于路面模拟路缘石高度） */
export const ROAD_Y = 0;
export const SIDEWALK_Y = 0.028;
export const PLOT_BASE_Y = 0.045;

export function colToX(col: number): number {
  return (col - (BOARD_COLS - 1) / 2) * CELL_STEP;
}

export function rowToZ(row: number): number {
  return (row - (BOARD_ROWS - 1) / 2) * CELL_STEP;
}

/** 第 i 条纵向街道中心线 X（i = 0..12，共 13 条） */
export function roadLineX(index: number): number {
  return (index - BOARD_COLS / 2) * CELL_STEP;
}

/** 第 j 条横向街道中心线 Z（j = 0..9，共 10 条） */
export function roadLineZ(index: number): number {
  return (index - BOARD_ROWS / 2) * CELL_STEP;
}

/** 行人沿街道行走时，相对道路中心线的两侧人行道偏移量 */
export const PED_SIDEWALK_OFFSET = ROAD_WIDTH / 2 + SIDEWALK_WIDTH * 0.5; // 0.22

/** 每块地皮面向南侧（+Z）的酒店正门入口与人行道接驳坐标 */
export function getLotEntranceCoords(col: number, row: number): {
  sidewalkX: number;
  sidewalkZ: number;
  doorX: number;
  doorZ: number;
} {
  const cx = colToX(col);
  const cz = rowToZ(row);
  return {
    sidewalkX: cx,
    sidewalkZ: cz + PLOT_SIZE / 2 + SIDEWALK_WIDTH * 0.5, // 南侧人行道中线
    doorX: cx,
    doorZ: cz + PLOT_SIZE / 2 - 0.09, // 酒店大堂门厅入口
  };
}
