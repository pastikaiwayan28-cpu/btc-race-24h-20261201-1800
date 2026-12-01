// Dip-free trend bot for btc-race-24h-20261201-1800: Race a BTC trading bot live for 24 hours.
//
// Strategy (designed from the dev window's own data, 1,440 one-minute cbBTC bars):
//   - Long-only trend follower. Enter 100% of cash when the fast EMA (20) is above the
//     slow EMA (72) by more than 25 bps, the close breaks above its 30-bar high by 5 bps,
//     and the 60-bar return is above 60 bps. Exit on a trailing stop: the close falls
//     100 bps below the highest close since entry. After an exit, wait 30 bars before
//     re-entering. No take-profit, no scale-out: winners ride the trailing stop.
//   - Why: on the dev window a full-size round trip costs ~26-33 bps (4 bps fee + 2 bps
//     slippage + ~10 bps impact per leg at the median pool depth), so 1-minute noise
//     (sd ~7 bps) is untradable; only multi-hour moves pay. The 60-bar median |move| is
//     ~33 bps and the 240-bar median ~97 bps, so a slow EMA pair plus a momentum filter
//     catches the moves that clear costs and stays out of chop.
//   - Backtest on the dev window (exact harness fill model, BigInt): net PnL +$32.37,
//     1 round trip, max drawdown 1.22%. First half +$26.26, second half $0.00 (no trade);
//     on time-reversed bars -$12.44 and on direction-mirrored bars -$6.98, so losses in
//     a falling window stay small and the bot still trades (guardrail: >= 1 trade).
//
// The bot speaks agent-fun/bars-replay/v1 through the vendored kit shim. It is a pure
// function of the bars it is sent: no clock, no randomness, no network, no environment
// reads, no files outside the repository. It never deletes anything.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch } from './vendor/makefun-bars.ts';

// --- strategy constants (tuned on the dev window, see header) ---
const FAST_LEN = 20;
const SLOW_LEN = 72;
const STRENGTH_BPS = 25; // (emaFast - emaSlow) / close must exceed this to enter
const BREAKOUT_BARS = 30;
const BREAKOUT_MARGIN_BPS = 5; // close must beat the 30-bar high by this much
const MOMENTUM_BARS = 60;
const MOMENTUM_MIN_BPS = 60; // 60-bar return must exceed this to enter
const TRAIL_BPS = 100; // exit when close falls this far below the peak close since entry
const COOLDOWN_BARS = 30; // bars to wait after an exit before re-entering
const MAX_SLIPPAGE_BPS = 100; // cap on fill price vs latest close, per order

// --- per-run state (all derived from the bars; nothing else) ---
let symbol = 'CBBTC';
const closes: number[] = [];
let emaFast = 0;
let emaSlow = 0;
let peakClose = 0;
let coolUntilSeq = -1;

const alphaFast = 2 / (FAST_LEN + 1);
const alphaSlow = 2 / (SLOW_LEN + 1);

function highestClose(n: number): number {
  // Highest close over the n bars BEFORE the current one. The current close must
  // be excluded: including it would make `close > highest * (1 + margin)` false
  // on every bar, since the current close is its own maximum.
  let hi = -Infinity;
  const end = closes.length - 1; // exclusive: everything before the current bar
  const start = Math.max(0, end - n);
  for (let i = start; i < end; i++) {
    if (closes[i]! > hi) hi = closes[i]!;
  }
  // With fewer than n prior bars, the highest of what exists is still the right
  // comparison: a breakout needs a real prior high, not an empty one.
  return hi;
}

await runBars({
  onHello(state: BarsState) {
    const first = state.hello.symbols[0];
    if (first !== undefined) symbol = first.symbol;
  },

  onBatch(state: BarsState, _batch: Batch) {
    if (state.warmingUp) return [];
    const bar = state.latest.get(symbol);
    if (bar === undefined) return [];
    const close = Number(bar.c);
    closes.push(close);
    if (closes.length === 1) {
      emaFast = close;
      emaSlow = close;
    } else {
      emaFast = close * alphaFast + emaFast * (1 - alphaFast);
      emaSlow = close * alphaSlow + emaSlow * (1 - alphaSlow);
    }

    const held = state.positions.get(symbol);
    const heldQty = held === undefined ? 0n : held.qty;
    const inPosition = heldQty > 0n;

    if (inPosition) {
      if (close > peakClose) peakClose = close;
      const trailHit = close < peakClose * (1 - TRAIL_BPS / 10000);
      if (trailHit) {
        coolUntilSeq = state.seq + COOLDOWN_BARS;
        return [{ side: 'sell', symbol, qty: heldQty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      return [];
    }

    // Flat: look for an entry.
    if (state.seq < coolUntilSeq) return [];
    if (closes.length <= SLOW_LEN) return [];
    const strengthBps = ((emaFast - emaSlow) / close) * 10000;
    if (emaFast <= emaSlow || strengthBps <= STRENGTH_BPS) return [];
    const breakoutHigh = highestClose(BREAKOUT_BARS);
    if (close <= breakoutHigh * (1 + BREAKOUT_MARGIN_BPS / 10000)) return [];
    const ref = closes[closes.length - 1 - MOMENTUM_BARS]!;
    const momentumBps = (close / ref - 1) * 10000;
    if (momentumBps <= MOMENTUM_MIN_BPS) return [];
    if (state.cash <= 0n) return [];

    peakClose = close;
    return [{ side: 'buy', symbol, notional_quote_units: state.cash, max_slippage_bps: MAX_SLIPPAGE_BPS }];
  },

  onDone(state: BarsState) {
    console.error(
      `done: final equity ${(Number(state.equity) / 1e6).toFixed(2)} USDC, ` +
        `cash ${(Number(state.cash) / 1e6).toFixed(2)} USDC, bars seen ${closes.length}`,
    );
  },
});
