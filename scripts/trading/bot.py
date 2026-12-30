#!/usr/bin/env python3
"""
Trend-following signal + backtest + PAPER trading bot. Zero budget, no API keys.

Strategy (long-only, daily bars):
  Entry : EMA20 > EMA50  AND  Close > SMA200  AND  RSI14 < 72   (trend up, not overbought)
  Exit  : trend signal lost  OR  close below entry * 0.92  (-8% disaster stop)
  Timing: signals use today's close, positions start NEXT day (no lookahead).

Modes:
  python bot.py                 -> backtest all tickers vs buy-and-hold
  python bot.py --paper         -> scan latest bars, print today's signals (written to signals-latest.json)
  python bot.py --tickers SPY,QQQ,BTC-USD --start 2019-01-01

PAPER ONLY. This script never connects to a broker and never places real orders.
Not financial advice. Past backtest results do not guarantee future returns;
most retail strategies underperform after costs/slippage in live trading.
Live trading (if ever) must go through YOUR OWN broker account/API keys
(e.g. Alpaca paper/live) with keys in env vars — never custody by this code.
"""
import argparse
import json
import sys
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
import yfinance as yf

HERE = Path(__file__).resolve().parent
PAPER_FILE = HERE / "paper-positions.json"
SIGNALS_FILE = HERE / "signals-latest.json"

STOP_PCT = 0.08
SLIPPAGE = 0.0005  # 0.05% per fill, paper only


def fetch(tickers, start):
    df = yf.download(tickers, start=start, auto_adjust=True, progress=False, threads=True)
    if df is None or len(df) == 0:
        raise SystemExit("No data returned — check tickers / network / yfinance limits.")
    # yfinance >=0.2.5 returns MultiIndex (Price, Ticker); older returns flat.
    if isinstance(df.columns, pd.MultiIndex):
        closes = df["Close"].copy()
    else:
        closes = df.copy()
        if "Close" in closes.columns:
            closes = closes[["Close"]]
            closes.columns = tickers[:1]
    return closes.dropna(how="all")


TREND = 200


def add_indicators(close: pd.Series) -> pd.DataFrame:
    d = pd.DataFrame(index=close.index)
    d["close"] = close
    d["ema20"] = close.ewm(span=20, adjust=False).mean()
    d["ema50"] = close.ewm(span=50, adjust=False).mean()
    d["sma200"] = close.rolling(TREND).mean()
    delta = close.diff()
    gain = delta.clip(lower=0).rolling(14).mean()
    loss = (-delta.clip(upper=0)).rolling(14).mean()
    rs = gain / loss.replace(0, np.nan)
    d["rsi"] = 100 - (100 / (1 + rs))
    d["signal"] = (d["ema20"] > d["ema50"]) & (d["close"] > d["sma200"]) & (d["rsi"] < 72)
    d["signal"] = d["signal"].fillna(False)
    return d


def backtest_one(ticker, d: pd.DataFrame):
    """Return metrics dict. Trades simulated with next-day entries, close exits, disaster stop."""
    trades = []
    entry_price = None
    entry_date = None
    # position held during day t = signal at t-1 (no lookahead)
    pos = d["signal"].shift(1).fillna(False)
    equity_pos_ret = pos.values * d["close"].pct_change().fillna(0).values
    equity = np.cumprod(1 + equity_pos_ret)
    # explicit trade list honoring the stop
    holding = False
    for i in range(len(d)):
        sig_prev = bool(d["signal"].iloc[i - 1]) if i > 0 else False
        price = float(d["close"].iloc[i])
        dt = d.index[i]
        if not holding and sig_prev:
            entry_price = price * (1 + SLIPPAGE)
            entry_date = dt
            holding = True
        elif holding:
            stopped = price < entry_price * (1 - STOP_PCT)
            if stopped or not sig_prev:
                exit_price = price * (1 - SLIPPAGE)
                trades.append({
                    "entry": str(entry_date.date()), "exit": str(dt.date()),
                    "entry_px": round(entry_price, 2), "exit_px": round(exit_price, 2),
                    "ret_pct": round((exit_price / entry_price - 1) * 100, 2),
                    "stopped": bool(stopped),
                })
                holding = False
                entry_price = None
    if holding:
        price = float(d["close"].iloc[-1])
        trades.append({
            "entry": str(entry_date.date()), "exit": str(d.index[-1].date()) + " (open)",
            "entry_px": round(entry_price, 2), "exit_px": round(price, 2),
            "ret_pct": round((price / entry_price - 1) * 100, 2), "stopped": False,
        })

    def metrics(eq_values, idx):
        eq = pd.Series(eq_values, index=idx)
        years = max((idx[-1] - idx[0]).days / 365.25, 0.01)
        cagr = (eq.iloc[-1] / eq.iloc[0]) ** (1 / years) - 1 if eq.iloc[0] > 0 else 0
        peak = eq.cummax()
        maxdd = ((eq - peak) / peak).min()
        return round(float(cagr) * 100, 1), round(float(maxdd) * 100, 1)

    strat_cagr, strat_dd = metrics(equity, d.index)
    bh_eq = (d["close"] / d["close"].iloc[0]).values
    bh_cagr, bh_dd = metrics(bh_eq, d.index)
    wins = [t for t in trades if t["ret_pct"] > 0]
    return {
        "ticker": ticker,
        "period": f"{d.index[0].date()}..{d.index[-1].date()}",
        "trades": len(trades),
        "win_rate_pct": round(100 * len(wins) / len(trades), 1) if trades else 0.0,
        "strategy_cagr_pct": strat_cagr,
        "strategy_maxdd_pct": strat_dd,
        "buyhold_cagr_pct": bh_cagr,
        "buyhold_maxdd_pct": bh_dd,
        "open_position": holding,
        "last_trades": trades[-3:],
    }


def paper_scan(tickers, start):
    closes = fetch(tickers, start)
    state = {"cash": 100000.0, "positions": {}, "history": []}
    if PAPER_FILE.exists():
        try:
            state = json.loads(PAPER_FILE.read_text())
        except Exception:
            pass
    signals = []
    for t in tickers:
        if t not in closes.columns:
            continue
        d = add_indicators(closes[t].dropna())
        if len(d) < 210:
            continue
        last = d.iloc[-1]
        prev_sig = bool(d["signal"].iloc[-2]) if len(d) > 1 else False
        price = float(last["close"])
        sig = bool(last["signal"])
        pos = state["positions"].get(t)
        action = "HOLD"
        if sig and not prev_sig and not pos:
            action = "PAPER-BUY signal (enters next session in sim)"
        elif pos:
            stopped = price < pos["entry_px"] * (1 - STOP_PCT)
            if stopped or not sig:
                action = f"PAPER-SELL signal ({'stop' if stopped else 'trend lost'})"
        signals.append({
            "ticker": t, "date": str(d.index[-1].date()), "close": round(price, 2),
            "ema20": round(float(last["ema20"]), 2), "ema50": round(float(last["ema50"]), 2),
            "sma200": round(float(last["sma200"]), 2), "rsi14": round(float(last["rsi"]), 1),
            "signal": sig, "in_position": bool(pos), "action": action,
        })
    out = {"generated": str(date.today()), "mode": "PAPER ONLY — no real orders", "signals": signals}
    SIGNALS_FILE.write_text(json.dumps(out, indent=2))
    print(json.dumps(out, indent=2))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tickers", default="SPY,QQQ,AAPL,MSFT,NVDA,BTC-USD,ETH-USD")
    ap.add_argument("--start", default="2019-01-01")
    ap.add_argument("--paper", action="store_true")
    ap.add_argument("--trend", type=int, default=200, help="trend SMA window (default 200)")
    args = ap.parse_args()
    global TREND
    TREND = args.trend
    tickers = [t.strip().upper() for t in args.tickers.split(",") if t.strip()]
    print(f"PAPER/BACKTEST ONLY — {tickers} from {args.start}", file=sys.stderr)
    if args.paper:
        paper_scan(tickers, args.start)
        return
    closes = fetch(tickers, args.start)
    rows = []
    for t in tickers:
        if t not in closes.columns:
            print(f"skip {t}: no data")
            continue
        d = add_indicators(closes[t].dropna())
        m = backtest_one(t, d)
        rows.append(m)
        print(f"\n{t}  {m['period']}  trades={m['trades']} win={m['win_rate_pct']}%")
        print(f"  strategy : CAGR {m['strategy_cagr_pct']}%  MaxDD {m['strategy_maxdd_pct']}%")
        print(f"  buy&hold : CAGR {m['buyhold_cagr_pct']}%  MaxDD {m['buyhold_maxdd_pct']}%")
        for tr in m["last_trades"]:
            print(f"    {tr['entry']} {tr['entry_px']} -> {tr['exit']} {tr['exit_px']}  ({tr['ret_pct']}%){' STOP' if tr['stopped'] else ''}")
        print(f"  open position now: {m['open_position']}")
    (HERE / "backtest-latest.json").write_text(json.dumps(rows, indent=2))


if __name__ == "__main__":
    main()
