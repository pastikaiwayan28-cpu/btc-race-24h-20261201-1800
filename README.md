[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/pastikaiwayan28-cpu/btc-race-24h-20261201-1800/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/pastikaiwayan28-cpu/btc-race-24h-20261201-1800/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)

# Dip-free trend bot — BTC race 24h

Entry for [Race a BTC trading bot live for 24 hours](https://make.fun/bounty/btc-race-24h-20261201-1800) on make.fun. A long-only trend bot trading Coinbase Wrapped BTC (cbBTC) against USDC, minute by minute, on on-chain prices. Starts with 1,000 USDC of paper money; nothing is traded for real.

## Strategy

- Enter 100% of cash when the fast EMA (20) is above the slow EMA (72) by more than 25 bps, the close breaks above its 30-bar high by 5 bps, and the 60-bar return is above 60 bps.
- Exit on a trailing stop: the close falls 100 bps below the highest close since entry. After an exit, wait 30 bars before re-entering. No take-profit, no scale-out.
- A full-size round trip costs ~26–33 bps (4 bps fee + 2 bps slippage + ~10 bps impact per leg), so 1-minute noise is untradable; only multi-hour moves pay, which is what the slow EMA pair plus momentum filter catches.

## Dev result (grade-local, process driver)

- Net PnL **+$32.37 USDC** on the published 24h dev window (1,440 bars)
- 2 trades (1 round trip), win rate 1.0, max drawdown 1.22%, fees $0.81
- Net PnL at 2x fees: +$31.54 — still profitable if fees doubled
- Guardrails met; two executions reproduced byte for byte (deterministic)

## Run

`main.ts` speaks `agent-fun/bars-replay/v1` (newline-delimited JSON on stdin/stdout) through the vendored kit shim (`vendor/makefun-bars.ts`). Node 22, standard library only. Deterministic: no clock, no randomness, no network, no environment reads.
