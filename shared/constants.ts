import type { CompanyId, CompanyMeta, CompanyTier, TileCoord, TileId } from './types';

export const BOARD_COLS = 12; // 1..12
export const BOARD_ROWS = 9; // A..I
export const ROW_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'] as const;

export const INITIAL_CASH = 6000;
export const HAND_SIZE = 6;
export const TOTAL_SHARES_PER_COMPANY = 25;
export const MAX_STOCKS_PER_TURN = 3;
export const SAFE_COMPANY_SIZE = 11;
export const ENDGAME_COMPANY_SIZE = 41;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;

export const COMPANY_IDS: CompanyId[] = [
  'tower',
  'luxor',
  'american',
  'worldwide',
  'festival',
  'continental',
  'imperial',
];

export const COMPANIES: Record<CompanyId, CompanyMeta> = {
  tower: {
    id: 'tower',
    name: '大厦',
    enName: 'Tower',
    tier: 0,
    tierLabel: '低档',
    color: '#EAB308',
    accentColor: '#FEF08A',
    textColor: '#1C1917',
    hqStyle: 'tower',
  },
  luxor: {
    id: 'luxor',
    name: '豪华',
    enName: 'Luxor',
    tier: 0,
    tierLabel: '低档',
    color: '#E52546',
    accentColor: '#FDA4AF',
    textColor: '#FFFFFF',
    hqStyle: 'pyramid',
  },
  american: {
    id: 'american',
    name: '美国',
    enName: 'American',
    tier: 1,
    tierLabel: '中档',
    color: '#2546F0',
    accentColor: '#93C5FD',
    textColor: '#FFFFFF',
    hqStyle: 'flagship',
  },
  worldwide: {
    id: 'worldwide',
    name: '世界',
    enName: 'Worldwide',
    tier: 1,
    tierLabel: '中档',
    color: '#6D28D9',
    accentColor: '#C4B5FD',
    textColor: '#FFFFFF',
    hqStyle: 'globe',
  },
  festival: {
    id: 'festival',
    name: '节庆',
    enName: 'Festival',
    tier: 1,
    tierLabel: '中档',
    color: '#1DB954',
    accentColor: '#86EFAC',
    textColor: '#FFFFFF',
    hqStyle: 'pavilion',
  },
  continental: {
    id: 'continental',
    name: '大陆',
    enName: 'Continental',
    tier: 2,
    tierLabel: '高档',
    color: '#168CC2',
    accentColor: '#7DD3FC',
    textColor: '#FFFFFF',
    hqStyle: 'arch',
  },
  imperial: {
    id: 'imperial',
    name: '帝国',
    enName: 'Imperial',
    tier: 2,
    tierLabel: '高档',
    color: '#F95A1B',
    accentColor: '#FDBA74',
    textColor: '#FFFFFF',
    hqStyle: 'crown',
  },
};

/** 原版《并购风云》股价档位表 */
export interface PriceBracket {
  label: string;
  minSize: number;
  maxSize: number;
  basePrice: number; // 低档价格，中档 +100，高档 +200
}

export const PRICE_BRACKETS: PriceBracket[] = [
  { label: '2', minSize: 2, maxSize: 2, basePrice: 200 },
  { label: '3', minSize: 3, maxSize: 3, basePrice: 300 },
  { label: '4', minSize: 4, maxSize: 4, basePrice: 400 },
  { label: '5', minSize: 5, maxSize: 5, basePrice: 500 },
  { label: '6-10', minSize: 6, maxSize: 10, basePrice: 600 },
  { label: '11-20', minSize: 11, maxSize: 20, basePrice: 700 },
  { label: '21-30', minSize: 21, maxSize: 30, basePrice: 800 },
  { label: '31-40', minSize: 31, maxSize: 40, basePrice: 900 },
  { label: '41+', minSize: 41, maxSize: 999, basePrice: 1000 },
];

export function getSharePriceByTier(tier: CompanyTier, size: number): number {
  if (size < 2) return 0;
  const bracket = PRICE_BRACKETS.find((b) => size >= b.minSize && size <= b.maxSize);
  const base = bracket ? bracket.basePrice : 1000;
  return base + tier * 100;
}

export function getSharePrice(companyId: CompanyId, size: number): number {
  return getSharePriceByTier(COMPANIES[companyId].tier, size);
}

export function getMajorityBonus(companyId: CompanyId, size: number): number {
  return getSharePrice(companyId, size) * 10;
}

export function getMinorityBonus(companyId: CompanyId, size: number): number {
  return getSharePrice(companyId, size) * 5;
}

export function coordToTileId(col: number, row: number): TileId {
  return `${col + 1}${ROW_LABELS[row]}`;
}

export function tileIdToCoord(tileId: TileId): TileCoord {
  const rowChar = tileId.slice(-1).toUpperCase();
  const colNum = parseInt(tileId.slice(0, -1), 10);
  const row = ROW_LABELS.indexOf(rowChar as (typeof ROW_LABELS)[number]);
  const col = colNum - 1;
  if (row < 0 || row >= BOARD_ROWS || Number.isNaN(col) || col < 0 || col >= BOARD_COLS) {
    throw new Error(`非法棋盘坐标: ${tileId}`);
  }
  return { col, row };
}

export function createAllTileIds(): TileId[] {
  const tiles: TileId[] = [];
  for (let row = 0; row < BOARD_ROWS; row++) {
    for (let col = 0; col < BOARD_COLS; col++) {
      tiles.push(coordToTileId(col, row));
    }
  }
  return tiles;
}

export function createEmptyStocks(): Record<CompanyId, number> {
  return {
    tower: 0,
    luxor: 0,
    american: 0,
    worldwide: 0,
    festival: 0,
    continental: 0,
    imperial: 0,
  };
}

export function formatMoney(amount: number): string {
  return `$${amount.toLocaleString('en-US')}`;
}
