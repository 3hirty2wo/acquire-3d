import { describe, expect, it } from 'vitest';
import { getSharePrice } from '../../shared/constants';
import { GameEngine } from './engine';
import { analyzeTilePlacement, calculateCompanyBonuses, roundUpToHundred } from './rules';

describe('并购风云核心规则测试', () => {
  it('股价表与平分奖金向上取整规则正确', () => {
    expect(getSharePrice('tower', 2)).toBe(200);
    expect(getSharePrice('american', 2)).toBe(300);
    expect(getSharePrice('continental', 2)).toBe(400);
    expect(getSharePrice('imperial', 41)).toBe(1200);

    expect(roundUpToHundred(750)).toBe(800);
    expect(roundUpToHundred(1000)).toBe(1000);
    expect(roundUpToHundred(2250)).toBe(2300);
  });

  it('大小股东分红覆盖唯一股东、平手大股东、平手小股东', () => {
    // 大厦 2 格：股价 200，大股东 2000，小股东 1000
    const sole = calculateCompanyBonuses('tower', 2, [
      {
        id: 'p1',
        name: 'A',
        stocks: { tower: 3, luxor: 0, american: 0, worldwide: 0, festival: 0, continental: 0, imperial: 0 },
      },
    ]);
    expect(sole.payouts).toHaveLength(1);
    expect(sole.payouts[0].amount).toBe(3000);
    expect(sole.payouts[0].role).toBe('sole');

    // 两人并列大股东：(2000+1000)/2 = 1500
    const tiedTop = calculateCompanyBonuses('tower', 2, [
      {
        id: 'p1',
        name: 'A',
        stocks: { tower: 2, luxor: 0, american: 0, worldwide: 0, festival: 0, continental: 0, imperial: 0 },
      },
      {
        id: 'p2',
        name: 'B',
        stocks: { tower: 2, luxor: 0, american: 0, worldwide: 0, festival: 0, continental: 0, imperial: 0 },
      },
      {
        id: 'p3',
        name: 'C',
        stocks: { tower: 1, luxor: 0, american: 0, worldwide: 0, festival: 0, continental: 0, imperial: 0 },
      },
    ]);
    expect(tiedTop.payouts).toHaveLength(2);
    expect(tiedTop.payouts.every((p) => p.amount === 1500)).toBe(true);

    // 第一唯一，第二名三人平手：小股东 1000/3 = 333.3 -> 400
    const tiedSecond = calculateCompanyBonuses('tower', 2, [
      {
        id: 'p1',
        name: 'A',
        stocks: { tower: 5, luxor: 0, american: 0, worldwide: 0, festival: 0, continental: 0, imperial: 0 },
      },
      {
        id: 'p2',
        name: 'B',
        stocks: { tower: 2, luxor: 0, american: 0, worldwide: 0, festival: 0, continental: 0, imperial: 0 },
      },
      {
        id: 'p3',
        name: 'C',
        stocks: { tower: 2, luxor: 0, american: 0, worldwide: 0, festival: 0, continental: 0, imperial: 0 },
      },
      {
        id: 'p4',
        name: 'D',
        stocks: { tower: 2, luxor: 0, american: 0, worldwide: 0, festival: 0, continental: 0, imperial: 0 },
      },
    ]);
    expect(tiedSecond.payouts).toHaveLength(4);
    expect(tiedSecond.payouts[0].amount).toBe(2000);
    expect(tiedSecond.payouts.slice(1).every((p) => p.amount === 400)).toBe(true);
  });

  it('建公司送1股、扩建、并购分红与2换1、防偷看视图完整跑通', () => {
    const engine = new GameEngine('TEST', () => 0.42);
    const p1 = engine.addPlayer({ id: 'p1', token: 't1', name: '老大' });
    const p2 = engine.addPlayer({ id: 'p2', token: 't2', name: '朋友' });
    engine.startGame(p1.id);

    // 视图隔离检查：p1 看不到 p2 的手牌
    const viewP1 = engine.getViewForPlayer(p1.id);
    const otherInView = viewP1.players.find((p) => p.id === p2.id)!;
    expect(otherInView.hand).toBeNull();
    expect(otherInView.handCount).toBe(6);

    // 手动布置受控局面测试建公司与并购
    const activePlayer = engine.currentPlayer!;
    const otherPlayer = engine.players.find((p) => p.id !== activePlayer.id)!;

    // 清空棋盘，放两块独立牌并塞手牌
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 12; c++) {
        engine.board[r][c] = { type: 'empty' };
      }
    }
    engine.board[0][0] = { type: 'independent', tileId: '1A' }; // 1A
    engine.board[0][3] = { type: 'company', tileId: '4A', companyId: 'luxor' }; // 4A
    engine.board[0][4] = { type: 'company', tileId: '5A', companyId: 'luxor' }; // 5A
    engine.board[0][5] = { type: 'company', tileId: '6A', companyId: 'luxor' }; // 6A
    engine.companies.luxor.active = true;
    engine.companies.luxor.size = 3;
    engine.companies.luxor.hqTileId = '4A';

    activePlayer.hand = ['2A', '3A', '10I'];
    otherPlayer.hand = ['9I', '8I'];

    // 1) 落子 2A 毗邻 1A -> 建新公司
    engine.placeTile(activePlayer.id, '2A');
    expect(engine.phase).toBe('choose_new_chain');

    engine.chooseNewChain(activePlayer.id, 'tower');
    expect(engine.phase).toBe('buy_stocks');
    expect(engine.companies.tower.size).toBe(2);
    expect(activePlayer.stocks.tower).toBe(1); // 创始送 1 股

    // 买 3 股大厦（200*3 = 600）
    const cashBeforeBuy = activePlayer.cash;
    engine.buyStocks(activePlayer.id, { tower: 3 });
    expect(activePlayer.stocks.tower).toBe(4);
    expect(activePlayer.cash).toBe(cashBeforeBuy - 600);
    expect(engine.currentPlayer!.id).toBe(otherPlayer.id);

    // 2) 对手随便落子 9I 并跳过买股
    engine.placeTile(otherPlayer.id, '9I');
    engine.buyStocks(otherPlayer.id, {});
    expect(engine.currentPlayer!.id).toBe(activePlayer.id);

    // 3) 落子 3A 连接大厦(2)与豪华(3) -> 豪华吞并大厦
    const cashBeforeMerge = activePlayer.cash;
    engine.placeTile(activePlayer.id, '3A');
    expect(engine.phase).toBe('resolve_merger_stock');
    // 大厦 2 格唯一股东应获 2000 + 1000 = 3000 分红
    expect(activePlayer.cash).toBe(cashBeforeMerge + 3000);

    // 持有 4 股大厦：2 股换 1 股豪华，1 股卖出(+200)，1 股保留
    engine.resolveMergerStock(activePlayer.id, { trade: 2, sell: 1, hold: 1 });
    expect(activePlayer.stocks.tower).toBe(1);
    expect(activePlayer.stocks.luxor).toBe(1);
    expect(activePlayer.cash).toBe(cashBeforeMerge + 3000 + 200);
    expect(engine.companies.tower.active).toBe(false);
    expect(engine.companies.luxor.size).toBe(6); // 3(luxor) + 2(tower) + 1(3A)
    expect(engine.phase).toBe('buy_stocks');
  });

  it('正确识别两家安全公司间的永久死牌', () => {
    const engine = new GameEngine('SAFE');
    // 布置两家 11 格安全公司，中间隔一个格子 12A -> 实际用 1A..11A 和 1C..11C，中间 1B 相连
    for (let c = 0; c < 11; c++) {
      engine.board[0][c] = { type: 'company', tileId: `${c + 1}A`, companyId: 'tower' };
      engine.board[2][c] = { type: 'company', tileId: `${c + 1}C`, companyId: 'luxor' };
    }
    engine.companies.tower.active = true;
    engine.companies.tower.size = 11;
    engine.companies.tower.safe = true;
    engine.companies.luxor.active = true;
    engine.companies.luxor.size = 11;
    engine.companies.luxor.safe = true;

    const hint = analyzeTilePlacement(engine.board, engine.companies, '1B');
    expect(hint.playable).toBe(false);
    if (!hint.playable) {
      expect(hint.reason).toBe('dead_safe_merge');
    }
  });
});
