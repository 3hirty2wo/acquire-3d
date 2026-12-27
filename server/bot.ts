import {
  COMPANIES,
  COMPANY_IDS,
  MAX_STOCKS_PER_TURN,
  getSharePrice,
} from '../shared/constants';
import type { CompanyId } from '../shared/types';
import type { GameEngine, ServerPlayer } from './game/engine';
import { analyzeTilePlacement, calculateCompanyBonuses, checkEndgameEligible } from './game/rules';

const BOT_NAMES = ['电脑·巴菲特', '电脑·洛克菲勒', '电脑·摩根', '电脑·卡内基', '电脑·索罗斯'];

export function pickBotName(existingNames: string[]): string {
  const unused = BOT_NAMES.find((n) => !existingNames.includes(n));
  return unused ?? `电脑玩家 ${existingNames.length + 1}`;
}

/** 估算当前时刻立即终局时各玩家的最终总资产，帮助电脑人判断是否该宣布结束 */
function estimateStandings(engine: GameEngine): Map<string, number> {
  const totals = new Map<string, number>();
  for (const p of engine.players) {
    totals.set(p.id, p.cash);
  }
  for (const id of COMPANY_IDS) {
    const comp = engine.companies[id];
    if (!comp.active) continue;
    const bonus = calculateCompanyBonuses(id, comp.size, engine.players);
    for (const item of bonus.payouts) {
      totals.set(item.playerId, (totals.get(item.playerId) ?? 0) + item.amount);
    }
    const price = getSharePrice(id, comp.size);
    for (const p of engine.players) {
      totals.set(p.id, (totals.get(p.id) ?? 0) + p.stocks[id] * price);
    }
  }
  return totals;
}

/** 执行电脑人的当前单步决策 */
export function runBotStep(engine: GameEngine): boolean {
  const actingId = engine.actingPlayerId;
  if (!actingId) return false;
  const bot = engine.getPlayerById(actingId);
  if (!bot || !bot.isBot) return false;

  switch (engine.phase) {
    case 'place_tile': {
      engine.replaceDeadTiles(bot.id);
      const playableTiles = bot.hand
        .map((tileId) => ({
          tileId,
          analysis: analyzeTilePlacement(engine.board, engine.companies, tileId),
        }))
        .filter((item) => item.analysis.playable);

      if (playableTiles.length === 0) {
        engine.skipPlaceTile(bot.id);
        return true;
      }

      // 给每张可落牌打分：优先建公司白拿 1 股、触发自己持股的并购或扩建自己的公司
      let best = playableTiles[0];
      let bestScore = -999;

      for (const item of playableTiles) {
        const a = item.analysis;
        if (!a.playable) continue;
        let score = 10;
        if (a.action === 'found') {
          score = 60;
        } else if (a.action === 'grow') {
          score = 30 + bot.stocks[a.companyId] * 8;
        } else if (a.action === 'merge') {
          const ownShares = a.companies.reduce((sum, id) => sum + bot.stocks[id], 0);
          score = 25 + ownShares * 12;
        } else {
          score = 15;
        }
        // 轻微随机扰动避免过于死板
        score += Math.random() * 5;
        if (score > bestScore) {
          bestScore = score;
          best = item;
        }
      }

      engine.placeTile(bot.id, best.tileId);
      return true;
    }

    case 'choose_new_chain': {
      const inactive = COMPANY_IDS.filter((id) => !engine.companies[id].active);
      if (inactive.length === 0) return false;

      // 优先选择自己手里已留有旧股的公司，否则根据现金挑中低/高档
      inactive.sort((a, b) => {
        const holdDiff = bot.stocks[b] - bot.stocks[a];
        if (holdDiff !== 0) return holdDiff;
        const preferHigh = bot.cash >= 4000;
        return preferHigh
          ? COMPANIES[b].tier - COMPANIES[a].tier
          : COMPANIES[a].tier - COMPANIES[b].tier;
      });
      engine.chooseNewChain(bot.id, inactive[0]);
      return true;
    }

    case 'choose_merger_survivor': {
      const candidates = engine.merger?.survivorCandidates ?? [];
      if (candidates.length === 0) return false;
      const chosen = [...candidates].sort((a, b) => {
        const stockDiff = bot.stocks[b] - bot.stocks[a];
        if (stockDiff !== 0) return stockDiff;
        return COMPANIES[b].tier - COMPANIES[a].tier;
      })[0];
      engine.chooseMergerSurvivor(bot.id, chosen);
      return true;
    }

    case 'choose_merger_defunct': {
      const candidates = engine.merger?.defunctCandidates ?? [];
      if (candidates.length === 0) return false;
      engine.chooseMergerDefunct(bot.id, candidates[0]);
      return true;
    }

    case 'resolve_merger_stock': {
      const merger = engine.merger;
      if (!merger || !merger.currentDefunctId || !merger.survivorId) return false;

      const defunctId = merger.currentDefunctId;
      const survivorId = merger.survivorId;
      const owned = bot.stocks[defunctId];
      const survivorComp = engine.companies[survivorId];
      const survivorPrice = getSharePrice(survivorId, Math.max(2, survivorComp.size));
      const defunctPrice = merger.currentDefunctPrice;

      let trade = 0;
      let sell = 0;
      let hold = 0;

      // 如果 2 换 1 折算价格不亏且银行余股够，优先换一部分
      const maxTradePairs = Math.min(Math.floor(owned / 2), survivorComp.sharesRemaining);
      if (maxTradePairs > 0 && survivorPrice >= defunctPrice * 1.6) {
        trade = maxTradePairs * 2;
      }

      const rest = owned - trade;
      // 其余部分主要变现拿现金，偶尔留 1 股
      if (rest > 0) {
        if (bot.cash < 2000 || defunctPrice >= 500) {
          sell = rest;
        } else {
          hold = Math.min(1, rest);
          sell = rest - hold;
        }
      }

      engine.resolveMergerStock(bot.id, { sell, trade, hold });
      return true;
    }

    case 'buy_stocks': {
      const purchases = chooseBotPurchases(engine, bot);
      let declareEnd = false;
      if (checkEndgameEligible(engine.companies)) {
        const est = estimateStandings(engine);
        const myEst = est.get(bot.id) ?? 0;
        const maxOther = Math.max(
          ...engine.players.filter((p) => p.id !== bot.id).map((p) => est.get(p.id) ?? 0),
        );
        // 领先或牌堆见底时果断宣布结束
        if (myEst >= maxOther || engine.tileBag.length <= 12) {
          declareEnd = true;
        }
      }
      engine.buyStocks(bot.id, purchases, declareEnd);
      return true;
    }

    default:
      return false;
  }
}

function chooseBotPurchases(
  engine: GameEngine,
  bot: ServerPlayer,
): Partial<Record<CompanyId, number>> {
  const activeCompanies = COMPANY_IDS.filter(
    (id) => engine.companies[id].active && engine.companies[id].sharesRemaining > 0,
  );
  if (activeCompanies.length === 0) return {};

  const purchases: Partial<Record<CompanyId, number>> = {};
  let budget = bot.cash;
  let remainingSlots = MAX_STOCKS_PER_TURN;

  // 按“已有持股接近领跑 + 性价比”排序
  const scored = activeCompanies
    .map((id) => {
      const comp = engine.companies[id];
      const price = getSharePrice(id, comp.size);
      const maxOpponentShares = Math.max(
        0,
        ...engine.players.filter((p) => p.id !== bot.id).map((p) => p.stocks[id]),
      );
      const myShares = bot.stocks[id];
      let score = 50 - price / 40;
      if (myShares >= maxOpponentShares && myShares > 0) score += 25;
      else if (maxOpponentShares - myShares <= 2) score += 35; // 差一点就能抢大股东
      if (comp.size <= 5) score += 15; // 早期低价股很值钱
      return { id, price, score };
    })
    .sort((a, b) => b.score - a.score);

  for (const target of scored) {
    if (remainingSlots <= 0) break;
    const comp = engine.companies[target.id];
    const maxAffordable = Math.floor(budget / target.price);
    const canBuy = Math.min(remainingSlots, comp.sharesRemaining, maxAffordable);
    if (canBuy > 0) {
      purchases[target.id] = canBuy;
      budget -= canBuy * target.price;
      remainingSlots -= canBuy;
    }
  }

  return purchases;
}
