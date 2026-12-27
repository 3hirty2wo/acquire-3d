export type CompanyId =
  | 'tower'
  | 'luxor'
  | 'american'
  | 'worldwide'
  | 'festival'
  | 'continental'
  | 'imperial';

export type CompanyTier = 0 | 1 | 2;

export interface CompanyMeta {
  id: CompanyId;
  name: string;
  enName: string;
  tier: CompanyTier;
  tierLabel: string;
  color: string;
  accentColor: string;
  textColor: string;
  hqStyle: 'tower' | 'pyramid' | 'flagship' | 'globe' | 'pavilion' | 'arch' | 'crown';
}

export type TileId = string; // 例如 "1A" ~ "12I"

export interface TileCoord {
  col: number; // 0..11 对应 1..12
  row: number; // 0..8 对应 A..I
}

export type CellState =
  | { type: 'empty' }
  | { type: 'independent'; tileId: TileId }
  | { type: 'company'; tileId: TileId; companyId: CompanyId };

export type GamePhase =
  | 'lobby'
  | 'place_tile'
  | 'choose_new_chain'
  | 'choose_merger_survivor'
  | 'choose_merger_defunct'
  | 'resolve_merger_stock'
  | 'buy_stocks'
  | 'game_over';

export interface CompanyState {
  id: CompanyId;
  active: boolean;
  size: number;
  safe: boolean;
  sharesRemaining: number;
  hqTileId: TileId | null; // 总部大楼放置的格子
}

export interface PlayerPublicState {
  id: string;
  name: string;
  isBot: boolean;
  isHost: boolean;
  connected: boolean;
  cash: number;
  stocks: Record<CompanyId, number>;
  handCount: number;
  /** 仅本人视图可见，其他人看到为 null */
  hand: TileId[] | null;
}

export interface BonusPayout {
  companyId: CompanyId;
  companySize: number;
  sharePrice: number;
  payouts: {
    playerId: string;
    playerName: string;
    role: 'sole' | 'majority' | 'minority' | 'tied_majority' | 'tied_minority';
    amount: number;
  }[];
}

export interface MergerContext {
  triggerTileId: TileId;
  involvedCompanies: CompanyId[];
  /** 等待选择幸存公司时的候选项 */
  survivorCandidates: CompanyId[];
  survivorId: CompanyId | null;
  /** 尚未处理完的被吞并公司列表 */
  remainingDefunct: CompanyId[];
  /** 等待选择下一个结算的被吞并公司时的候选项 */
  defunctCandidates: CompanyId[];
  /** 当前正在处理股票决策的被吞并公司 */
  currentDefunctId: CompanyId | null;
  /** 被吞并公司结算前的规模（用于计算卖出价） */
  currentDefunctSize: number;
  /** 被吞并公司结算前的股价 */
  currentDefunctPrice: number;
  /** 当前等待做出留/换/卖决策的玩家队列（队头为当前决策者） */
  decisionQueue: string[];
  /** 本次并购已发放的奖金记录 */
  recentBonuses: BonusPayout[];
}

export interface LogEntry {
  id: number;
  timestamp: number;
  text: string;
  highlight?: 'info' | 'company' | 'merger' | 'bonus' | 'gameover';
}

export interface FinalStanding {
  playerId: string;
  playerName: string;
  isBot: boolean;
  cashBeforeLiquidation: number;
  bonusEarned: number;
  stockValue: number;
  totalCash: number;
  rank: number;
}

export interface GameSettings {
  /** 是否向所有人公开现金和持股（默认公开，方便朋友互怼；可改为隐藏模式） */
  publicHoldings: boolean;
}

export type TilePlayability =
  | { playable: true; action: 'independent' }
  | { playable: true; action: 'found'; availableCompanies: CompanyId[] }
  | { playable: true; action: 'grow'; companyId: CompanyId }
  | { playable: true; action: 'merge'; companies: CompanyId[] }
  | { playable: false; reason: 'dead_safe_merge' | 'temp_no_company' };

export interface RoomViewState {
  roomCode: string;
  phase: GamePhase;
  settings: GameSettings;
  turnNumber: number;
  currentPlayerIndex: number;
  currentPlayerId: string | null;
  /** 当前需要操作的玩家 ID（并购股票决策时可能不是回合玩家） */
  actingPlayerId: string | null;
  players: PlayerPublicState[];
  /** 9 行 × 12 列棋盘 */
  board: CellState[][];
  companies: Record<CompanyId, CompanyState>;
  tileBagCount: number;
  lastPlacedTileId: TileId | null;
  pendingNewChainTileId: TileId | null;
  merger: MergerContext | null;
  /** 当前回合已买股数量（0..3） */
  stocksBoughtThisTurn: number;
  canDeclareGameOver: boolean;
  logs: LogEntry[];
  finalStandings: FinalStanding[] | null;
  /** 针对当前视角玩家的合法手牌分析 */
  handHints: Record<TileId, TilePlayability>;
  /** 本人视角对应的 playerId */
  myPlayerId: string | null;
}

// ===== 客户端 -> 服务端 Socket 事件载荷 =====
export interface CreateRoomPayload {
  playerName: string;
  token: string;
}

export interface JoinRoomPayload {
  roomCode: string;
  playerName: string;
  token: string;
}

export interface PlaceTilePayload {
  tileId: TileId;
}

export interface ChooseCompanyPayload {
  companyId: CompanyId;
}

export interface MergerStockDecisionPayload {
  sell: number;
  trade: number; // 用掉的被吞并公司股数（必须为偶数，每2股换1股幸存公司）
  hold: number;
}

export interface BuyStocksPayload {
  purchases: Partial<Record<CompanyId, number>>;
  declareGameOver?: boolean;
}
