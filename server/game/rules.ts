import {
  BOARD_COLS,
  BOARD_ROWS,
  COMPANY_IDS,
  ENDGAME_COMPANY_SIZE,
  SAFE_COMPANY_SIZE,
  coordToTileId,
  getMajorityBonus,
  getMinorityBonus,
  getSharePrice,
  tileIdToCoord,
} from '../../shared/constants';
import type {
  BonusPayout,
  CellState,
  CompanyId,
  CompanyState,
  TileCoord,
  TileId,
  TilePlayability,
} from '../../shared/types';

export interface BonusPlayerInput {
  id: string;
  name: string;
  stocks: Record<CompanyId, number>;
}

/** 创建 9×12 空棋盘 */
export function createEmptyBoard(): CellState[][] {
  return Array.from({ length: BOARD_ROWS }, () =>
    Array.from({ length: BOARD_COLS }, () => ({ type: 'empty' as const })),
  );
}

/** 获取棋盘上下左右合法相邻坐标 */
export function getNeighbors(col: number, row: number): TileCoord[] {
  const dirs = [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ];
  const result: TileCoord[] = [];
  for (const [dc, dr] of dirs) {
    const nc = col + dc;
    const nr = row + dr;
    if (nc >= 0 && nc < BOARD_COLS && nr >= 0 && nr < BOARD_ROWS) {
      result.push({ col: nc, row: nr });
    }
  }
  return result;
}

/** 分析将某张牌放到棋盘上的合法性与结果类型 */
export function analyzeTilePlacement(
  board: CellState[][],
  companies: Record<CompanyId, CompanyState>,
  tileId: TileId,
): TilePlayability {
  const { col, row } = tileIdToCoord(tileId);
  if (board[row][col].type !== 'empty') {
    return { playable: false, reason: 'dead_safe_merge' };
  }

  const adjacentCompanies = new Set<CompanyId>();
  let hasAdjacentIndependent = false;

  for (const n of getNeighbors(col, row)) {
    const cell = board[n.row][n.col];
    if (cell.type === 'company') {
      adjacentCompanies.add(cell.companyId);
    } else if (cell.type === 'independent') {
      hasAdjacentIndependent = true;
    }
  }

  const companyList = Array.from(adjacentCompanies);

  if (companyList.length === 0) {
    if (!hasAdjacentIndependent) {
      return { playable: true, action: 'independent' };
    }
    const available = COMPANY_IDS.filter((id) => !companies[id].active);
    if (available.length === 0) {
      return { playable: false, reason: 'temp_no_company' };
    }
    return { playable: true, action: 'found', availableCompanies: available };
  }

  if (companyList.length === 1) {
    return { playable: true, action: 'grow', companyId: companyList[0] };
  }

  // 紧邻 2 家及以上公司：检查是否试图合并 >= 2 家安全公司
  const safeCount = companyList.filter((id) => companies[id].safe).length;
  if (safeCount >= 2) {
    return { playable: false, reason: 'dead_safe_merge' };
  }

  return { playable: true, action: 'merge', companies: companyList };
}

/** 从指定格子出发，收集所有相连的独立板块（包含自身如果是 independent） */
export function collectConnectedIndependents(
  board: CellState[][],
  startTileId: TileId,
): TileCoord[] {
  const start = tileIdToCoord(startTileId);
  const visited = new Set<string>();
  const queue: TileCoord[] = [start];
  const result: TileCoord[] = [];
  visited.add(`${start.col},${start.row}`);

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const cell = board[cur.row][cur.col];
    if (cell.type === 'independent') {
      result.push(cur);
    }
    for (const n of getNeighbors(cur.col, cur.row)) {
      const key = `${n.col},${n.row}`;
      if (visited.has(key)) continue;
      if (board[n.row][n.col].type === 'independent') {
        visited.add(key);
        queue.push(n);
      }
    }
  }

  return result;
}

/** 重新统计各公司在棋盘上的实际格子数量与安全状态 */
export function recomputeCompanySizes(
  board: CellState[][],
  companies: Record<CompanyId, CompanyState>,
): void {
  const counts: Record<CompanyId, number> = {
    tower: 0,
    luxor: 0,
    american: 0,
    worldwide: 0,
    festival: 0,
    continental: 0,
    imperial: 0,
  };
  const firstTile: Partial<Record<CompanyId, TileId>> = {};

  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const cell = board[r][c];
      if (cell.type === 'company') {
        counts[cell.companyId] += 1;
        if (!firstTile[cell.companyId]) {
          firstTile[cell.companyId] = coordToTileId(c, r);
        }
      }
    }
  }

  for (const id of COMPANY_IDS) {
    const size = counts[id];
    companies[id].size = size;
    companies[id].active = size > 0;
    companies[id].safe = size >= SAFE_COMPANY_SIZE;
    if (size === 0) {
      companies[id].hqTileId = null;
    } else if (!companies[id].hqTileId) {
      companies[id].hqTileId = firstTile[id] ?? null;
    } else {
      // 确保总部格子仍然属于该公司
      const coord = tileIdToCoord(companies[id].hqTileId!);
      const cell = board[coord.row][coord.col];
      if (cell.type !== 'company' || cell.companyId !== id) {
        companies[id].hqTileId = firstTile[id] ?? null;
      }
    }
  }
}

/** 向上取整到最近的 $100（原版并购风云分红平分规则） */
export function roundUpToHundred(amount: number): number {
  return Math.ceil(amount / 100) * 100;
}

/** 计算单家公司的大/小股东奖金分配 */
export function calculateCompanyBonuses(
  companyId: CompanyId,
  companySize: number,
  players: BonusPlayerInput[],
): BonusPayout {
  const sharePrice = getSharePrice(companyId, companySize);
  const majority = getMajorityBonus(companyId, companySize);
  const minority = getMinorityBonus(companyId, companySize);

  const holders = players
    .filter((p) => p.stocks[companyId] > 0)
    .sort((a, b) => b.stocks[companyId] - a.stocks[companyId]);

  const payouts: BonusPayout['payouts'] = [];

  if (holders.length === 0 || companySize < 2) {
    return { companyId, companySize, sharePrice, payouts };
  }

  if (holders.length === 1) {
    // 唯一股东独享大小股东两份奖金
    payouts.push({
      playerId: holders[0].id,
      playerName: holders[0].name,
      role: 'sole',
      amount: majority + minority,
    });
    return { companyId, companySize, sharePrice, payouts };
  }

  const maxShares = holders[0].stocks[companyId];
  const topHolders = holders.filter((p) => p.stocks[companyId] === maxShares);

  if (topHolders.length >= 2) {
    // 多人并列大股东：合并大小股东奖金平分并向上取整到 $100
    const splitAmount = roundUpToHundred((majority + minority) / topHolders.length);
    for (const p of topHolders) {
      payouts.push({
        playerId: p.id,
        playerName: p.name,
        role: 'tied_majority',
        amount: splitAmount,
      });
    }
    return { companyId, companySize, sharePrice, payouts };
  }

  // 第一名唯一
  payouts.push({
    playerId: topHolders[0].id,
    playerName: topHolders[0].name,
    role: 'majority',
    amount: majority,
  });

  const rest = holders.filter((p) => p.stocks[companyId] < maxShares);
  if (rest.length > 0) {
    const secondShares = rest[0].stocks[companyId];
    const secondHolders = rest.filter((p) => p.stocks[companyId] === secondShares);
    if (secondHolders.length === 1) {
      payouts.push({
        playerId: secondHolders[0].id,
        playerName: secondHolders[0].name,
        role: 'minority',
        amount: minority,
      });
    } else {
      const splitMinority = roundUpToHundred(minority / secondHolders.length);
      for (const p of secondHolders) {
        payouts.push({
          playerId: p.id,
          playerName: p.name,
          role: 'tied_minority',
          amount: splitMinority,
        });
      }
    }
  }

  return { companyId, companySize, sharePrice, payouts };
}

/** 判断当前棋盘是否满足宣布结束游戏的条件 */
export function checkEndgameEligible(companies: Record<CompanyId, CompanyState>): boolean {
  const active = COMPANY_IDS.map((id) => companies[id]).filter((c) => c.active);
  if (active.length === 0) return false;

  const hasGiant = active.some((c) => c.size >= ENDGAME_COMPANY_SIZE);
  const allSafe = active.every((c) => c.safe);
  return hasGiant || allSafe;
}
