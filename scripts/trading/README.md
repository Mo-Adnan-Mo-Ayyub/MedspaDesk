# Trading Bot — Research, Backtest, Paper Signals (ZERO budget)

**Paper/research only. Not financial advice. Nothing here promises profits.**

## What this is
- `bot.py` — long-only daily trend strategy (EMA20>EMA50 + Close>SMA200 + RSI14<72, -8% disaster stop,
  next-day entries, 0.05% paper slippage). Free data via yfinance. No broker connection, no real orders.
- Modes: `python bot.py` (backtest vs buy-and-hold) · `python bot.py --paper` (today's signals →
  `signals-latest.json`) · `--trend 100` variant · `--tickers/--start` filters.

## Honest backtest results (2019–2026, daily, next-day entries)
Trend-200 (canonical): SPY CAGR 10.3% vs B&H 16.0% (MaxDD -16% vs -34%), QQQ 11.7% vs 20.8%,
AAPL 13.6% vs 31.8%, MSFT 9.3% vs 22.1%, NVDA 21.8% vs 59.0%, BTC 9.2% vs 37.2%, ETH 27.8% vs 35.0%.
Win rates 47–73%. The trend=100 variant was WORSE (more whipsaw trades, lower CAGR on most names) — kept out.
**Reading:** this style of system mainly cuts drawdowns; it does not beat buy-and-hold in a bull market,
and past results do not predict future returns. Anyone selling "guaranteed profit" bots/signals is scamming.

## What "trade on my behalf" can / cannot mean
- Cannot: custody your money, log in as you, or place live trades from this repo. That requires
  regulated broker custody and your own account — by design.
- Can (next step, only if you choose): live adapter for YOUR OWN Alpaca account (free paper + live,
  US equities/options/crypto). You create the account, generate API keys, put them in env vars
  (never in git). The bot would then need an explicit live-mode flag and hard risk limits
  (max position %, daily loss kill-switch) before any real order path is enabled.
  Steps: alpaca.markets signup (free) → Paper account → API keys → set ALPACA_API_KEY/SECRET in
  `.env.local` → ask for the live adapter review. Do NOT paste keys in chat or commit files.

## The closest things to "real profits" (no promises anywhere in finance)
1. **US Treasury bills / money-market funds** — government interest ~4% ballpark when rates allow.
   Backed by the US Treasury, not a trading edge; inflation/tax can still erode real returns.
2. **Insured savings / deposits** — bank interest within insurance limits. Slow, safe-ish, small.
3. **Long-term diversified index investing** — historically positive over long horizons, never promised
   year-to-year; you can be down for years. Requires money to invest (not $0) and patience.
4. **Selling a skill/service for cash** — the only $0-start "profit" that is a business, not a gamble:
   e.g. selling Shorts/editing or outreach services to clinics using assets already built in this repo.
   Income still isn't guaranteed — it depends on customers — but there is no market counterparty
   taking the other side of your luck.

## Red flags (walk away instantly)
"Guaranteed returns" · "secret indicator / 99% win rate" · rush pressure to deposit · signals sellers
who won't show live/forward results · bots needing your login credentials (not API keys) · offshore
brokers with no regulation · anyone asking you to "send crypto to copy trade".
