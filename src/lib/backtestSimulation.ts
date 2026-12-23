import type { Candle } from './deriv';

export type PracticeOrder = {
  id: string;
  direction: 'BUY' | 'SELL';
  entry: number;
  stop: number;
  target: number;
  entryIndex: number;
  entryEpoch: number;
};

export type PracticeTradeResult = {
  order: PracticeOrder;
  status: 'Open' | 'Stopped' | 'TP2';
  exitPrice: number | null;
  exitEpoch: number | null;
  pnlPoints: number | null;
  riskPoints: number;
  rMultiple: number | null;
  markPrice: number;
  floatingPoints: number;
  floatingR: number;
};

// Practice fills begin after the entry candle closes. If one OHLC candle touches
// both stop and target, assume the stop happened first (conservative sequencing).
export function evaluatePracticeOrder(order: PracticeOrder, candles: Candle[]): PracticeTradeResult {
  const riskPoints = Math.abs(order.entry - order.stop);
  const sign = order.direction === 'BUY' ? 1 : -1;
  const laterCandles = candles.slice(order.entryIndex + 1);
  for (const candle of laterCandles) {
    const stopTouched = order.direction === 'BUY'
      ? candle.low <= order.stop
      : candle.high >= order.stop;
    const targetTouched = order.direction === 'BUY'
      ? candle.high >= order.target
      : candle.low <= order.target;
    if (stopTouched) {
      const pnlPoints = sign * (order.stop - order.entry);
      return {
        order, status: 'Stopped', exitPrice: order.stop, exitEpoch: candle.epoch,
        pnlPoints, riskPoints, rMultiple: riskPoints > 0 ? pnlPoints / riskPoints : 0,
        markPrice: order.stop, floatingPoints: 0, floatingR: 0,
      };
    }
    if (targetTouched) {
      const pnlPoints = sign * (order.target - order.entry);
      return {
        order, status: 'TP2', exitPrice: order.target, exitEpoch: candle.epoch,
        pnlPoints, riskPoints, rMultiple: riskPoints > 0 ? pnlPoints / riskPoints : 0,
        markPrice: order.target, floatingPoints: 0, floatingR: 0,
      };
    }
  }
  const markPrice = candles[candles.length - 1]?.close ?? order.entry;
  const floatingPoints = sign * (markPrice - order.entry);
  return {
    order, status: 'Open', exitPrice: null, exitEpoch: null,
    pnlPoints: null, riskPoints, rMultiple: null, markPrice,
    floatingPoints, floatingR: riskPoints > 0 ? floatingPoints / riskPoints : 0,
  };
}

export function evaluatePracticeOrders(orders: PracticeOrder[], candles: Candle[]): PracticeTradeResult[] {
  return orders.map((order) => evaluatePracticeOrder(order, candles));
}
