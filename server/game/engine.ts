import {
  BOARD_COLS,
  BOARD_ROWS,
  COMPANIES,
  COMPANY_IDS,
  HAND_SIZE,
  INITIAL_CASH,
  MAX_PLAYERS,
  MAX_STOCKS_PER_TURN,
  MIN_PLAYERS,
  TOTAL_SHARES_PER_COMPANY,
  createAllTileIds,
  createEmptyStocks,
  formatMoney,
  getSharePrice,
  tileIdToCoord,
} from '../../shared/constants';
import type {
  BonusPayout,
  CellState,
  CompanyId,
  CompanyState,
  FinalStanding,
  GamePhase,
  GameSettings,
  LogEntry,
  MergerContext,
  MergerStockDecisionPayload,
  PlayerPublicState,
  RoomViewState,
  TileId,
  TilePlayability,
} from '../../shared/types';
import {
  analyzeTilePlacement,
  calculateCompanyBonuses,
  checkEndgameEligible,
  collectConnectedIndependents,
  createEmptyBoard,
  getNeighbors,
  recomputeCompanySizes,
} from './rules';

export interface ServerPlayer {
  id: string;
  token: string;
  name: string;
  isBot: boolean;
  isHost: boolean;
  connected: boolean;
  cash: number;
  stocks: Record<CompanyId, number>;
  hand: TileId[];
}

function shuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export class GameEngine {
  public readonly roomCode: string;
  public phase: GamePhase = 'lobby';
  public settings: GameSettings = { publicHoldings: true };
  public players: ServerPlayer[] = [];
  public board: CellState[][] = createEmptyBoard();
  public companies: Record<CompanyId, CompanyState> = this.createInitialCompanies();
  public tileBag: TileId[] = [];
  public turnNumber = 0;
  public currentPlayerIndex = 0;
  public lastPlacedTileId: TileId | null = null;
  public pendingNewChainTileId: TileId | null = null;
  public merger: MergerContext | null = null;
  public stocksBoughtThisTurn = 0;
  public logs: LogEntry[] = [];
  public finalStandings: FinalStanding[] | null = null;

  private logSeq = 1;
  private consecutiveNoPlayTurns = 0;
  private readonly rng: () => number;

  constructor(roomCode: string, rng: () => number = Math.random) {
    this.roomCode = roomCode;
    this.rng = rng;
  }

  private createInitialCompanies(): Record<CompanyId, CompanyState> {
    const record = {} as Record<CompanyId, CompanyState>;
    for (const id of COMPANY_IDS) {
      record[id] = {
        id,
        active: false,
        size: 0,
        safe: false,
        sharesRemaining: TOTAL_SHARES_PER_COMPANY,
        hqTileId: null,
      };
    }
    return record;
  }

  public addLog(text: string, highlight: LogEntry['highlight'] = 'info'): void {
    this.logs.push({
      id: this.logSeq++,
      timestamp: Date.now(),
      text,
      highlight,
    });
    if (this.logs.length > 80) {
      this.logs.shift();
    }
  }

  public get currentPlayer(): ServerPlayer | null {
    return this.players[this.currentPlayerIndex] ?? null;
  }

  public get actingPlayerId(): string | null {
    if (this.phase === 'lobby' || this.phase === 'game_over') return null;
    if (this.phase === 'resolve_merger_stock' && this.merger) {
      return this.merger.decisionQueue[0] ?? null;
    }
    return this.currentPlayer?.id ?? null;
  }

  public getPlayerById(id: string): ServerPlayer | undefined {
    return this.players.find((p) => p.id === id);
  }

  public getPlayerByToken(token: string): ServerPlayer | undefined {
    return this.players.find((p) => p.token === token);
  }

  public addPlayer(params: {
    id: string;
    token: string;
    name: string;
    isBot?: boolean;
  }): ServerPlayer {
    if (this.phase !== 'lobby') {
      throw new Error('对局已经开始，无法加入新玩家');
    }
    if (this.players.length >= MAX_PLAYERS) {
      throw new Error(`房间最多容纳 ${MAX_PLAYERS} 位玩家`);
    }
    const cleanName = params.name.trim().slice(0, 16) || `玩家${this.players.length + 1}`;
    const isHost = this.players.length === 0;
    const player: ServerPlayer = {
      id: params.id,
      token: params.token,
      name: cleanName,
      isBot: Boolean(params.isBot),
      isHost,
      connected: true,
      cash: INITIAL_CASH,
      stocks: createEmptyStocks(),
      hand: [],
    };
    this.players.push(player);
    this.addLog(`${cleanName}${player.isBot ? '（电脑）' : ''} 加入了房间`);
    return player;
  }

  public removePlayerInLobby(playerId: string): void {
    if (this.phase !== 'lobby') {
      throw new Error('对局中无法移除玩家');
    }
    const idx = this.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return;
    const [removed] = this.players.splice(idx, 1);
    this.addLog(`${removed.name} 离开了房间`);
    if (removed.isHost && this.players.length > 0) {
      const nextHuman = this.players.find((p) => !p.isBot) ?? this.players[0];
      nextHuman.isHost = true;
    }
  }

  public updateSettings(playerId: string, patch: Partial<GameSettings>): void {
    const p = this.getPlayerById(playerId);
    if (!p?.isHost) throw new Error('只有房主可以修改房间设置');
    if (this.phase !== 'lobby') throw new Error('开局后不能修改设置');
    if (typeof patch.publicHoldings === 'boolean') {
      this.settings.publicHoldings = patch.publicHoldings;
    }
  }

  /** 开始新对局（支持从 lobby 或 game_over 重新开一局） */
  public startGame(requesterId: string): void {
    const requester = this.getPlayerById(requesterId);
    if (!requester?.isHost) {
      throw new Error('只有房主可以开始游戏');
    }
    if (this.players.length < MIN_PLAYERS) {
      throw new Error(`至少需要 ${MIN_PLAYERS} 位玩家才能开局`);
    }

    this.board = createEmptyBoard();
    this.companies = this.createInitialCompanies();
    this.tileBag = shuffle(createAllTileIds(), this.rng);
    this.turnNumber = 1;
    this.lastPlacedTileId = null;
    this.pendingNewChainTileId = null;
    this.merger = null;
    this.stocksBoughtThisTurn = 0;
    this.finalStandings = null;
    this.consecutiveNoPlayTurns = 0;

    // 重置每位玩家资产
    for (const p of this.players) {
      p.cash = INITIAL_CASH;
      p.stocks = createEmptyStocks();
      p.hand = [];
    }

    // 抽起始板块放到棋盘上（尽量互不相邻）并按编号排序决定先手
    const openingDraws: { player: ServerPlayer; tileId: TileId; orderKey: number }[] = [];
    for (const p of this.players) {
      let chosenIdx = 0;
      for (let i = 0; i < this.tileBag.length; i++) {
        const candidate = this.tileBag[i];
        const { col, row } = tileIdToCoord(candidate);
        const touchesExisting = getNeighbors(col, row).some(
          (n) => this.board[n.row][n.col].type !== 'empty',
        );
        if (!touchesExisting) {
          chosenIdx = i;
          break;
        }
      }
      const [tileId] = this.tileBag.splice(chosenIdx, 1);
      const { col, row } = tileIdToCoord(tileId);
      this.board[row][col] = { type: 'independent', tileId };
      openingDraws.push({ player: p, tileId, orderKey: row * BOARD_COLS + col });
    }

    // 按起始牌编号从小到大决定行动顺序（原版规则：最靠近 1A 者先手）
    openingDraws.sort((a, b) => a.orderKey - b.orderKey);
    this.players = openingDraws.map((d) => d.player);
    this.currentPlayerIndex = 0;

    // 给每人发 6 张初始手牌
    for (const p of this.players) {
      this.drawToFullHand(p);
    }

    this.phase = 'place_tile';
    const orderSummary = openingDraws.map((d) => `${d.player.name}(${d.tileId})`).join(' → ');
    this.addLog(`对局开始！起始落子与行动顺序：${orderSummary}`, 'company');
  }

  private drawToFullHand(player: ServerPlayer): void {
    while (player.hand.length < HAND_SIZE && this.tileBag.length > 0) {
      const tile = this.tileBag.pop()!;
      player.hand.push(tile);
    }
    this.sortHand(player.hand);
  }

  private sortHand(hand: TileId[]): void {
    hand.sort((a, b) => {
      const ca = tileIdToCoord(a);
      const cb = tileIdToCoord(b);
      return ca.col - cb.col || ca.row - cb.row;
    });
  }

  /** 一键弃置手里所有永久死牌并立刻补牌（不消耗回合） */
  public replaceDeadTiles(playerId: string): TileId[] {
    if (this.phase !== 'place_tile') {
      throw new Error('只能在落子阶段替换死牌');
    }
    if (this.currentPlayer?.id !== playerId) {
      throw new Error('还没轮到你行动');
    }
    const player = this.currentPlayer;
    const discarded: TileId[] = [];

    let changed = true;
    while (changed) {
      changed = false;
      for (let i = player.hand.length - 1; i >= 0; i--) {
        const tileId = player.hand[i];
        const hint = analyzeTilePlacement(this.board, this.companies, tileId);
        if (!hint.playable && hint.reason === 'dead_safe_merge') {
          player.hand.splice(i, 1);
          discarded.push(tileId);
          if (this.tileBag.length > 0) {
            player.hand.push(this.tileBag.pop()!);
          }
          changed = true;
        }
      }
    }

    if (discarded.length > 0) {
      this.sortHand(player.hand);
      this.addLog(`${player.name} 弃置了 ${discarded.length} 张死牌（${discarded.join('、')}）并已补牌`);
    }
    return discarded;
  }

  /** 当手牌全部不可打时，跳过落子直接进入买股阶段 */
  public skipPlaceTile(playerId: string): void {
    if (this.phase !== 'place_tile') {
      throw new Error('当前不是落子阶段');
    }
    if (this.currentPlayer?.id !== playerId) {
      throw new Error('还没轮到你行动');
    }

    // 先自动清理死牌
    this.replaceDeadTiles(playerId);

    const player = this.currentPlayer;
    const hasPlayable = player.hand.some(
      (t) => analyzeTilePlacement(this.board, this.companies, t).playable,
    );
    if (hasPlayable) {
      throw new Error('你手里还有可以落下的板块，不能跳过落子');
    }

    this.consecutiveNoPlayTurns += 1;
    this.addLog(`${player.name} 当前无合法板块可落，跳过落子阶段`);
    this.stocksBoughtThisTurn = 0;
    this.phase = 'buy_stocks';
  }

  /** 第一步：落子 */
  public placeTile(playerId: string, tileId: TileId): void {
    if (this.phase !== 'place_tile') {
      throw new Error('当前不是落子阶段');
    }
    if (this.currentPlayer?.id !== playerId) {
      throw new Error('还没轮到你行动');
    }

    const player = this.currentPlayer;
    const handIdx = player.hand.indexOf(tileId);
    if (handIdx === -1) {
      throw new Error('你手里没有这张板块');
    }

    const analysis = analyzeTilePlacement(this.board, this.companies, tileId);
    if (!analysis.playable) {
      throw new Error(
        analysis.reason === 'dead_safe_merge'
          ? '这张牌会合并两家安全公司（永久死牌），请先换掉死牌'
          : '7 家公司已全部在场，这张牌暂时无法建立第 8 家公司',
      );
    }

    // 消耗手牌并放上棋盘
    player.hand.splice(handIdx, 1);
    const { col, row } = tileIdToCoord(tileId);
    this.board[row][col] = { type: 'independent', tileId };
    this.lastPlacedTileId = tileId;
    this.consecutiveNoPlayTurns = 0;

    if (analysis.action === 'independent') {
      this.addLog(`${player.name} 在 ${tileId} 落下一块独立地块`);
      this.stocksBoughtThisTurn = 0;
      this.phase = 'buy_stocks';
      return;
    }

    if (analysis.action === 'found') {
      this.pendingNewChainTileId = tileId;
      this.phase = 'choose_new_chain';
      this.addLog(`${player.name} 在 ${tileId} 落子，准备创立一家新连锁公司！`, 'company');
      return;
    }

    if (analysis.action === 'grow') {
      const targetId = analysis.companyId;
      const connected = collectConnectedIndependents(this.board, tileId);
      for (const coord of connected) {
        const cell = this.board[coord.row][coord.col];
        const tid = cell.type === 'independent' ? cell.tileId : tileId;
        this.board[coord.row][coord.col] = { type: 'company', tileId: tid, companyId: targetId };
      }
      recomputeCompanySizes(this.board, this.companies);
      const comp = this.companies[targetId];
      this.addLog(
        `${player.name} 在 ${tileId} 扩建了【${COMPANIES[targetId].name}】（当前规模 ${comp.size}${comp.safe ? '，已成安全公司' : ''}）`,
        'company',
      );
      this.stocksBoughtThisTurn = 0;
      this.phase = 'buy_stocks';
      return;
    }

    // 触发并购（2~4 家公司）
    const involved = analysis.companies;
    const maxSize = Math.max(...involved.map((id) => this.companies[id].size));
    const largest = involved.filter((id) => this.companies[id].size === maxSize);

    this.merger = {
      triggerTileId: tileId,
      involvedCompanies: involved,
      survivorCandidates: largest,
      survivorId: null,
      remainingDefunct: [],
      defunctCandidates: [],
      currentDefunctId: null,
      currentDefunctSize: 0,
      currentDefunctPrice: 0,
      decisionQueue: [],
      recentBonuses: [],
    };

    const names = involved.map((id) => `【${COMPANIES[id].name}(${this.companies[id].size})】`).join(' + ');
    this.addLog(`${player.name} 在 ${tileId} 触发商业并购：${names}！`, 'merger');

    if (largest.length === 1) {
      this.setMergerSurvivor(largest[0]);
    } else {
      this.phase = 'choose_merger_survivor';
    }
  }

  /** 选择创立的新公司 */
  public chooseNewChain(playerId: string, companyId: CompanyId): void {
    if (this.phase !== 'choose_new_chain' || !this.pendingNewChainTileId) {
      throw new Error('当前不需要选择新公司');
    }
    if (this.currentPlayer?.id !== playerId) {
      throw new Error('还没轮到你行动');
    }
    if (this.companies[companyId].active) {
      throw new Error('该公司已在棋盘上运营中');
    }

    const tileId = this.pendingNewChainTileId;
    const connected = collectConnectedIndependents(this.board, tileId);
    for (const coord of connected) {
      const cell = this.board[coord.row][coord.col];
      const tid = cell.type === 'independent' ? cell.tileId : tileId;
      this.board[coord.row][coord.col] = { type: 'company', tileId: tid, companyId };
    }

    this.companies[companyId].hqTileId = tileId;
    recomputeCompanySizes(this.board, this.companies);

    const player = this.currentPlayer;
    let bonusNote = '（银行已无余股）';
    if (this.companies[companyId].sharesRemaining > 0) {
      this.companies[companyId].sharesRemaining -= 1;
      player.stocks[companyId] += 1;
      bonusNote = '，免费获赠 1 股创始股';
    }

    this.addLog(
      `${player.name} 创立了【${COMPANIES[companyId].name}】（初始规模 ${this.companies[companyId].size}）${bonusNote}`,
      'company',
    );

    this.pendingNewChainTileId = null;
    this.stocksBoughtThisTurn = 0;
    this.phase = 'buy_stocks';
  }

  /** 平手并购时，由当前玩家选定幸存公司 */
  public chooseMergerSurvivor(playerId: string, companyId: CompanyId): void {
    if (this.phase !== 'choose_merger_survivor' || !this.merger) {
      throw new Error('当前不需要选择幸存公司');
    }
    if (this.currentPlayer?.id !== playerId) {
      throw new Error('只有触发并购的当前玩家可以选择幸存公司');
    }
    if (!this.merger.survivorCandidates.includes(companyId)) {
      throw new Error('所选公司不在并列最大候选列表中');
    }
    this.setMergerSurvivor(companyId);
  }

  private setMergerSurvivor(survivorId: CompanyId): void {
    if (!this.merger) return;
    this.merger.survivorId = survivorId;
    this.merger.survivorCandidates = [];
    this.merger.remainingDefunct = this.merger.involvedCompanies.filter((id) => id !== survivorId);
    this.addLog(`并购确定由【${COMPANIES[survivorId].name}】担任收购方`, 'merger');
    this.advanceMergerNextDefunct();
  }

  /** 当多个被吞并公司规模相同时，选择先结算哪一家 */
  public chooseMergerDefunct(playerId: string, companyId: CompanyId): void {
    if (this.phase !== 'choose_merger_defunct' || !this.merger) {
      throw new Error('当前不需要选择结算顺序');
    }
    if (this.currentPlayer?.id !== playerId) {
      throw new Error('只有当前回合玩家可以选择结算顺序');
    }
    if (!this.merger.defunctCandidates.includes(companyId)) {
      throw new Error('所选公司不在候选中');
    }
    this.merger.defunctCandidates = [];
    this.startDefunctResolution(companyId);
  }

  private advanceMergerNextDefunct(): void {
    if (!this.merger || !this.merger.survivorId) return;

    if (this.merger.remainingDefunct.length === 0) {
      // 所有被吞并公司都已结算完成：将触发板块及紧邻独立板块归入幸存公司
      const survivorId = this.merger.survivorId;
      const connected = collectConnectedIndependents(this.board, this.merger.triggerTileId);
      for (const coord of connected) {
        const cell = this.board[coord.row][coord.col];
        const tid = cell.type === 'independent' ? cell.tileId : this.merger.triggerTileId;
        this.board[coord.row][coord.col] = {
          type: 'company',
          tileId: tid,
          companyId: survivorId,
        };
      }
      recomputeCompanySizes(this.board, this.companies);
      const comp = this.companies[survivorId];
      this.addLog(
        `并购全部完成！【${COMPANIES[survivorId].name}】合并后规模达到 ${comp.size}${comp.safe ? '（安全公司）' : ''}`,
        'merger',
      );
      this.merger = null;
      this.stocksBoughtThisTurn = 0;
      this.phase = 'buy_stocks';
      return;
    }

    const maxDefunctSize = Math.max(
      ...this.merger.remainingDefunct.map((id) => this.companies[id].size),
    );
    const largestDefunct = this.merger.remainingDefunct.filter(
      (id) => this.companies[id].size === maxDefunctSize,
    );

    if (largestDefunct.length === 1) {
      this.startDefunctResolution(largestDefunct[0]);
    } else {
      this.merger.defunctCandidates = largestDefunct;
      this.phase = 'choose_merger_defunct';
    }
  }

  private startDefunctResolution(defunctId: CompanyId): void {
    if (!this.merger || !this.merger.survivorId) return;

    const defunctSize = this.companies[defunctId].size;
    const defunctPrice = getSharePrice(defunctId, defunctSize);
    this.merger.currentDefunctId = defunctId;
    this.merger.currentDefunctSize = defunctSize;
    this.merger.currentDefunctPrice = defunctPrice;

    // 发放大小股东奖金
    const bonus = calculateCompanyBonuses(defunctId, defunctSize, this.players);
    this.applyBonusPayout(bonus);
    this.merger.recentBonuses.push(bonus);

    // 从当前回合玩家开始按顺时针收集持有 defunctId 股票的玩家
    const queue: string[] = [];
    const totalPlayers = this.players.length;
    for (let offset = 0; offset < totalPlayers; offset++) {
      const p = this.players[(this.currentPlayerIndex + offset) % totalPlayers];
      if (p.stocks[defunctId] > 0) {
        queue.push(p.id);
      }
    }
    this.merger.decisionQueue = queue;

    if (queue.length === 0) {
      this.finalizeDefunctCompany(defunctId);
    } else {
      this.phase = 'resolve_merger_stock';
    }
  }

  private applyBonusPayout(bonus: BonusPayout): void {
    if (bonus.payouts.length === 0) return;
    const roleLabel: Record<BonusPayout['payouts'][number]['role'], string> = {
      sole: '唯一股东(大+小)',
      majority: '大股东',
      minority: '小股东',
      tied_majority: '并列大股东',
      tied_minority: '并列小股东',
    };
    const parts: string[] = [];
    for (const item of bonus.payouts) {
      const player = this.getPlayerById(item.playerId);
      if (player) {
        player.cash += item.amount;
        parts.push(`${player.name}(${roleLabel[item.role]} +${formatMoney(item.amount)})`);
      }
    }
    this.addLog(`【${COMPANIES[bonus.companyId].name}】分红：${parts.join('，')}`, 'bonus');
  }

  /** 持股玩家处理被吞并公司股票：卖 / 2换1 / 保留 */
  public resolveMergerStock(playerId: string, payload: MergerStockDecisionPayload): void {
    if (this.phase !== 'resolve_merger_stock' || !this.merger || !this.merger.currentDefunctId || !this.merger.survivorId) {
      throw new Error('当前不是处理并购股票阶段');
    }
    if (this.merger.decisionQueue[0] !== playerId) {
      throw new Error('还没轮到你处理股票');
    }

    const player = this.getPlayerById(playerId);
    if (!player) throw new Error('玩家不存在');

    const defunctId = this.merger.currentDefunctId;
    const survivorId = this.merger.survivorId;
    const owned = player.stocks[defunctId];

    const sell = Math.floor(payload.sell);
    const trade = Math.floor(payload.trade);
    const hold = Math.floor(payload.hold);

    if (sell < 0 || trade < 0 || hold < 0) {
      throw new Error('股数不能为负数');
    }
    if (sell + trade + hold !== owned) {
      throw new Error(`分配总数必须等于你持有的 ${owned} 股`);
    }
    if (trade % 2 !== 0) {
      throw new Error('2 换 1 的换出股数必须为偶数');
    }
    const gainSurvivor = trade / 2;
    if (gainSurvivor > this.companies[survivorId].sharesRemaining) {
      throw new Error(`【${COMPANIES[survivorId].name}】剩余股数不足，最多只能换 ${this.companies[survivorId].sharesRemaining} 股`);
    }

    // 结算股票变更
    const cashGain = sell * this.merger.currentDefunctPrice;
    player.cash += cashGain;
    player.stocks[defunctId] = hold;
    this.companies[defunctId].sharesRemaining += sell + trade;

    if (gainSurvivor > 0) {
      this.companies[survivorId].sharesRemaining -= gainSurvivor;
      player.stocks[survivorId] += gainSurvivor;
    }

    const actions: string[] = [];
    if (sell > 0) actions.push(`卖出 ${sell} 股(+${formatMoney(cashGain)})`);
    if (trade > 0) actions.push(`${trade} 股换 ${gainSurvivor} 股【${COMPANIES[survivorId].name}】`);
    if (hold > 0) actions.push(`保留 ${hold} 股`);
    this.addLog(`${player.name} 处理【${COMPANIES[defunctId].name}】股票：${actions.join('，')}`);

    this.merger.decisionQueue.shift();
    if (this.merger.decisionQueue.length === 0) {
      this.finalizeDefunctCompany(defunctId);
    }
  }

  private finalizeDefunctCompany(defunctId: CompanyId): void {
    if (!this.merger || !this.merger.survivorId) return;
    const survivorId = this.merger.survivorId;

    // 将棋盘上 defunctId 的地块全部并入 survivorId
    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const cell = this.board[r][c];
        if (cell.type === 'company' && cell.companyId === defunctId) {
          this.board[r][c] = { type: 'company', tileId: cell.tileId, companyId: survivorId };
        }
      }
    }

    this.companies[defunctId].hqTileId = null;
    recomputeCompanySizes(this.board, this.companies);

    this.merger.remainingDefunct = this.merger.remainingDefunct.filter((id) => id !== defunctId);
    this.merger.currentDefunctId = null;
    this.merger.currentDefunctSize = 0;
    this.merger.currentDefunctPrice = 0;
    this.merger.decisionQueue = [];

    this.advanceMergerNextDefunct();
  }

  /** 第二步：买股（0~3 股）并结束回合，或宣布结束游戏 */
  public buyStocks(
    playerId: string,
    purchases: Partial<Record<CompanyId, number>>,
    declareGameOver = false,
  ): void {
    if (this.phase !== 'buy_stocks') {
      throw new Error('当前不是买股阶段');
    }
    if (this.currentPlayer?.id !== playerId) {
      throw new Error('还没轮到你行动');
    }

    const player = this.currentPlayer;
    let totalCount = 0;
    let totalCost = 0;
    const boughtEntries: [CompanyId, number, number][] = [];

    for (const id of COMPANY_IDS) {
      const raw = purchases[id] ?? 0;
      const qty = Math.floor(raw);
      if (qty < 0) throw new Error('购买数量不能为负数');
      if (qty === 0) continue;

      const comp = this.companies[id];
      if (!comp.active) {
        throw new Error(`【${COMPANIES[id].name}】尚未成立，无法购买股票`);
      }
      if (qty > comp.sharesRemaining) {
        throw new Error(`【${COMPANIES[id].name}】银行余股仅剩 ${comp.sharesRemaining} 股`);
      }
      const unitPrice = getSharePrice(id, comp.size);
      totalCount += qty;
      totalCost += unitPrice * qty;
      boughtEntries.push([id, qty, unitPrice]);
    }

    if (totalCount > MAX_STOCKS_PER_TURN) {
      throw new Error(`每回合最多购买 ${MAX_STOCKS_PER_TURN} 股`);
    }
    if (totalCost > player.cash) {
      throw new Error(`现金不足：共需 ${formatMoney(totalCost)}，当前仅有 ${formatMoney(player.cash)}`);
    }

    // 扣款并记账
    if (boughtEntries.length > 0) {
      player.cash -= totalCost;
      const desc = boughtEntries
        .map(([id, qty]) => {
          this.companies[id].sharesRemaining -= qty;
          player.stocks[id] += qty;
          return `【${COMPANIES[id].name}】×${qty}`;
        })
        .join('、');
      this.addLog(`${player.name} 购入 ${desc}（共花费 ${formatMoney(totalCost)}）`);
    } else {
      this.addLog(`${player.name} 本回合未购买股票`);
    }

    // 判断是否主动宣布终局
    if (declareGameOver) {
      if (!checkEndgameEligible(this.companies)) {
        throw new Error('目前尚未满足终局条件（需任意公司≥41格，或所有在场公司均为安全公司）');
      }
      this.addLog(`${player.name} 宣布游戏结束，进入终局大清算！`, 'gameover');
      this.finishGame();
      return;
    }

    // 补牌并切换到下一位玩家
    this.drawToFullHand(player);

    // 防止牌堆空且全员无牌可落导致无限循环
    if (this.tileBag.length === 0 && this.consecutiveNoPlayTurns >= this.players.length) {
      this.addLog('牌堆已耗尽且所有玩家均无合法板块可落，自动进入终局清算！', 'gameover');
      this.finishGame();
      return;
    }

    this.currentPlayerIndex = (this.currentPlayerIndex + 1) % this.players.length;
    if (this.currentPlayerIndex === 0) {
      this.turnNumber += 1;
    }
    this.stocksBoughtThisTurn = 0;
    this.phase = 'place_tile';
  }

  /** 终局大清算 */
  public finishGame(): void {
    const beforeCash = new Map<string, number>();
    const bonusMap = new Map<string, number>();
    const stockValueMap = new Map<string, number>();

    for (const p of this.players) {
      beforeCash.set(p.id, p.cash);
      bonusMap.set(p.id, 0);
      stockValueMap.set(p.id, 0);
    }

    // 1. 所有在场公司发放大小股东奖金
    for (const id of COMPANY_IDS) {
      const comp = this.companies[id];
      if (!comp.active) continue;
      const bonus = calculateCompanyBonuses(id, comp.size, this.players);
      for (const item of bonus.payouts) {
        bonusMap.set(item.playerId, (bonusMap.get(item.playerId) ?? 0) + item.amount);
      }
      this.applyBonusPayout(bonus);
    }

    // 2. 所有在场公司的持股按终局股价折现
    for (const p of this.players) {
      let stockCash = 0;
      for (const id of COMPANY_IDS) {
        const comp = this.companies[id];
        if (!comp.active) continue;
        const qty = p.stocks[id];
        if (qty > 0) {
          stockCash += qty * getSharePrice(id, comp.size);
        }
      }
      p.cash += stockCash;
      stockValueMap.set(p.id, stockCash);
    }

    // 3. 排序出炉最终榜单
    const sorted = [...this.players].sort((a, b) => b.cash - a.cash);
    this.finalStandings = sorted.map((p, index) => ({
      playerId: p.id,
      playerName: p.name,
      isBot: p.isBot,
      cashBeforeLiquidation: beforeCash.get(p.id) ?? 0,
      bonusEarned: bonusMap.get(p.id) ?? 0,
      stockValue: stockValueMap.get(p.id) ?? 0,
      totalCash: p.cash,
      rank: index + 1,
    }));

    this.merger = null;
    this.pendingNewChainTileId = null;
    this.phase = 'game_over';

    const winner = this.finalStandings[0];
    if (winner) {
      this.addLog(`对局结束！冠军是 ${winner.playerName}，最终总资产 ${formatMoney(winner.totalCash)}！`, 'gameover');
    }
  }

  /** 生成按指定玩家视角脱敏后的状态视图（彻底防偷看手牌） */
  public getViewForPlayer(viewerId: string | null): RoomViewState {
    const viewer = viewerId ? this.getPlayerById(viewerId) : undefined;
    const hideOthersHoldings = !this.settings.publicHoldings && this.phase !== 'game_over';

    const publicPlayers: PlayerPublicState[] = this.players.map((p) => {
      const isSelf = p.id === viewerId;
      return {
        id: p.id,
        name: p.name,
        isBot: p.isBot,
        isHost: p.isHost,
        connected: p.connected,
        cash: isSelf || !hideOthersHoldings ? p.cash : -1,
        stocks: isSelf || !hideOthersHoldings ? { ...p.stocks } : createEmptyStocks(),
        handCount: p.hand.length,
        hand: isSelf ? [...p.hand] : null,
      };
    });

    const handHints: Record<TileId, TilePlayability> = {};
    if (viewer && this.phase !== 'lobby' && this.phase !== 'game_over') {
      for (const tid of viewer.hand) {
        handHints[tid] = analyzeTilePlacement(this.board, this.companies, tid);
      }
    }

    return {
      roomCode: this.roomCode,
      phase: this.phase,
      settings: { ...this.settings },
      turnNumber: this.turnNumber,
      currentPlayerIndex: this.currentPlayerIndex,
      currentPlayerId: this.currentPlayer?.id ?? null,
      actingPlayerId: this.actingPlayerId,
      players: publicPlayers,
      board: this.board.map((row) => row.map((cell) => ({ ...cell }))),
      companies: Object.fromEntries(
        COMPANY_IDS.map((id) => [id, { ...this.companies[id] }]),
      ) as Record<CompanyId, CompanyState>,
      tileBagCount: this.tileBag.length,
      lastPlacedTileId: this.lastPlacedTileId,
      pendingNewChainTileId: this.pendingNewChainTileId,
      merger: this.merger
        ? {
            ...this.merger,
            involvedCompanies: [...this.merger.involvedCompanies],
            survivorCandidates: [...this.merger.survivorCandidates],
            remainingDefunct: [...this.merger.remainingDefunct],
            defunctCandidates: [...this.merger.defunctCandidates],
            decisionQueue: [...this.merger.decisionQueue],
            recentBonuses: [...this.merger.recentBonuses],
          }
        : null,
      stocksBoughtThisTurn: this.stocksBoughtThisTurn,
      canDeclareGameOver:
        this.phase === 'buy_stocks' && checkEndgameEligible(this.companies),
      logs: [...this.logs],
      finalStandings: this.finalStandings ? [...this.finalStandings] : null,
      handHints,
      myPlayerId: viewerId,
    };
  }
}
