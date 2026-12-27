import { BOARD_COLS, BOARD_ROWS } from '@shared/constants';

export const CELL_STEP = 1.06;
export const TILE_SIZE = 0.92;
export const TILE_HEIGHT = 0.22;

export const BOARD_GRID_WIDTH = BOARD_COLS * CELL_STEP;
export const BOARD_GRID_DEPTH = BOARD_ROWS * CELL_STEP;
export const BOARD_FRAME_PAD = 0.42;
export const BOARD_TOTAL_WIDTH = BOARD_GRID_WIDTH + BOARD_FRAME_PAD * 2;
export const BOARD_TOTAL_DEPTH = BOARD_GRID_DEPTH + BOARD_FRAME_PAD * 2;

export function colToX(col: number): number {
  return (col - (BOARD_COLS - 1) / 2) * CELL_STEP;
}

export function rowToZ(row: number): number {
  return (row - (BOARD_ROWS - 1) / 2) * CELL_STEP;
}
