"""
從 Yahoo Finance chart API 抓取股價資料並寫入 data/nvda.json
設計給 GitHub Actions 排程執行（伺服器端抓取可避開瀏覽器端的 CORS / robots 限制）。

用法:
    python scripts/fetch_yahoo.py --symbol NVDA --range 3mo --out data/nvda.json
"""
import argparse
import json
import sys
from datetime import datetime, timezone, timedelta

import requests

YAHOO_URL = "https://query1.finance.yahoo.com/v8/finance/chart/{symbol}"

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
    ),
    "Accept": "application/json",
}


def fetch(symbol: str, range_: str, interval: str = "1d"):
    params = {
        "range": range_,
        "interval": interval,
        "events": "history",
        "includePrePost": "false",
    }
    resp = requests.get(
        YAHOO_URL.format(symbol=symbol), params=params, headers=HEADERS, timeout=15
    )
    resp.raise_for_status()
    payload = resp.json()

    chart = payload.get("chart", {})
    if chart.get("error"):
        raise RuntimeError(f"Yahoo API error: {chart['error']}")

    result = chart["result"][0]
    meta = result["meta"]
    ts = result["timestamp"]
    quote = result["indicators"]["quote"][0]
    adj = result["indicators"].get("adjclose", [{}])[0].get("adjclose", quote["close"])

    gmtoffset = meta.get("gmtoffset", 0)
    tz = timezone(timedelta(seconds=gmtoffset))

    history = []
    for i, t in enumerate(ts):
        o, h, l, c = (
            quote["open"][i],
            quote["high"][i],
            quote["low"][i],
            quote["close"][i],
        )
        # 略過當日資料不完整（None）的筆數
        if None in (o, h, l, c):
            continue
        dt = datetime.fromtimestamp(t, tz=tz)
        history.append(
            {
                "date": dt.strftime("%Y-%m-%d"),
                "open": round(o, 2),
                "high": round(h, 2),
                "low": round(l, 2),
                "close": round(c, 2),
                "adjclose": round(adj[i], 2) if adj[i] is not None else round(c, 2),
                "volume": int(round(quote["volume"][i] or 0)),
            }
        )

    return {
        "symbol": meta.get("symbol", symbol),
        "name": meta.get("longName") or meta.get("shortName") or symbol,
        "currency": meta.get("currency", "USD"),
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "history": history,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--symbol",
        nargs="+",
        default=["NVDA"],
        help="一個或多個代號，例如 --symbol NVDA TSM",
    )
    parser.add_argument("--range", default="3mo", help="Yahoo range, e.g. 1mo/3mo/6mo")
    parser.add_argument("--interval", default="1d")
    parser.add_argument(
        "--out",
        default=None,
        help="輸出路徑；只在單一 --symbol 時可指定，多個 symbol 時固定寫成 data/{SYMBOL}.json",
    )
    parser.add_argument("--outdir", default="data", help="多股票模式的輸出資料夾")
    args = parser.parse_args()

    failures = []
    for symbol in args.symbol:
        try:
            data = fetch(symbol, args.range, args.interval)
        except Exception as exc:  # noqa: BLE001
            print(f"[{symbol}] 抓取失敗: {exc}", file=sys.stderr)
            failures.append(symbol)
            continue

        if len(data["history"]) < 2:
            print(f"[{symbol}] 抓取到的資料筆數不足，中止寫入以避免覆蓋成壞資料。", file=sys.stderr)
            failures.append(symbol)
            continue

        out_path = (
            args.out
            if (args.out and len(args.symbol) == 1)
            else f"{args.outdir}/{symbol.upper()}.json"
        )
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        print(f"[{symbol}] 已寫入 {out_path}，共 {len(data['history'])} 筆資料。")

    if failures:
        print(f"以下代號抓取失敗，未更新：{', '.join(failures)}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
