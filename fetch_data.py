"""
Download real daily market data from Yahoo Finance and save it to data/market.json.

This script only needs the standard library. Run it again to refresh the data:

    python fetch_data.py            # 2 years, daily candles
    python fetch_data.py --range 5y

The saved file stays on your machine, so the dashboard then opens with no
network access.
"""

import argparse
import json
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).parent
OUT = ROOT / "data" / "market.json"

# symbol, display name, exchange label, group
SYMBOLS = [
    ("RELIANCE.NS", "Reliance Industries", "NSE", "Energy"),
    ("TCS.NS", "Tata Consultancy Services", "NSE", "IT"),
    ("INFY.NS", "Infosys", "NSE", "IT"),
    ("HDFCBANK.NS", "HDFC Bank", "NSE", "Banking"),
    ("ITC.NS", "ITC Limited", "NSE", "FMCG"),
    ("SBIN.NS", "State Bank of India", "NSE", "Banking"),
    ("^NSEI", "Nifty 50", "NSE", "Index"),
    ("AAPL", "Apple Inc.", "NASDAQ", "Technology"),
]

API = "https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range={range}&interval=1d"


def fetch(symbol, span):
    url = API.format(symbol=urllib.parse.quote(symbol), range=span)
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=30) as res:
        payload = json.loads(res.read().decode())

    result = payload["chart"]["result"][0]
    meta = result["meta"]
    stamps = result["timestamp"]
    quote = result["indicators"]["quote"][0]
    rows = []

    for i, ts in enumerate(stamps):
        close = quote["close"][i]
        if close is None:
            continue  # half day or missing bar
        rows.append([
            ts,
            round(quote["open"][i] or close, 2),
            round(quote["high"][i] or close, 2),
            round(quote["low"][i] or close, 2),
            round(close, 2),
            int(quote["volume"][i] or 0),
        ])

    return {
        "currency": meta.get("currency", ""),
        "price": round(meta.get("regularMarketPrice") or rows[-1][4], 2),
        "rows": rows,  # [timestamp, open, high, low, close, volume]
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--range", default="2y", help="Yahoo range, e.g. 1y, 2y, 5y")
    args = parser.parse_args()

    symbols = []
    for symbol, name, exchange, group in SYMBOLS:
        for attempt in range(3):
            try:
                data = fetch(symbol, args.range)
                break
            except Exception as err:  # noqa: BLE001 - report and retry
                print(f"  {symbol}: {err} (attempt {attempt + 1})")
                time.sleep(2)
        else:
            print(f"  {symbol}: skipped")
            continue

        symbols.append({
            "symbol": symbol,
            "name": name,
            "exchange": exchange,
            "group": group,
            **data,
        })
        print(f"  {symbol}: {len(data['rows'])} bars, last close {data['price']}")

    document = {
        "source": "Yahoo Finance chart API",
        "range": args.range,
        "fetched": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "fields": ["timestamp", "open", "high", "low", "close", "volume"],
        "symbols": symbols,
    }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(document, separators=(",", ":")))
    print(f"wrote {OUT.relative_to(ROOT)}  ({OUT.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
