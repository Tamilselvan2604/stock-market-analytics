"""
Stock Market Analytics System - web app.

The page reads data/market.json and data/forecasts.json, so it also works when
served by any static file server. This Flask app adds a small JSON API:

    GET /api/health              service status and model metrics
    GET /api/symbols             list of symbols
    GET /api/forecast/<symbol>   indicators and forecast for one symbol

Run:  python app.py             then open http://127.0.0.1:3001
"""

import json
import os
from pathlib import Path
from urllib.parse import unquote

from flask import Flask, jsonify, send_from_directory

ROOT = Path(__file__).parent
DATA = ROOT / "data"
PUBLIC = {".html", ".css", ".js", ".json", ".jpg", ".jpeg", ".png", ".webp", ".svg", ".ico"}

app = Flask(__name__, static_folder=None)


def read(name):
    path = DATA / name
    return json.loads(path.read_text()) if path.exists() else None


@app.get("/")
def home():
    return send_from_directory(ROOT, "index.html")


@app.get("/<path:filename>")
def assets(filename):
    """Serve page files only, never the Python source."""
    if Path(filename).suffix.lower() not in PUBLIC:
        return jsonify({"error": "not found"}), 404
    return send_from_directory(ROOT, filename)


@app.get("/api/health")
def health():
    market = read("market.json")
    forecasts = read("forecasts.json")
    return jsonify({
        "ok": True,
        "symbols": len(market["symbols"]) if market else 0,
        "dataGenerated": market["fetched"] if market else None,
        "model": forecasts["model"] if forecasts else None,
        "metrics": forecasts["metrics"] if forecasts else None,
    })


@app.get("/api/symbols")
def symbols():
    market = read("market.json")
    if not market:
        return jsonify({"error": "data/market.json is missing. Run fetch_data.py"}), 503
    return jsonify({"symbols": [
        {
            "symbol": s["symbol"],
            "name": s["name"],
            "exchange": s["exchange"],
            "group": s["group"],
            "currency": s["currency"],
            "bars": len(s["rows"]),
        }
        for s in market["symbols"]
    ]})


@app.get("/api/forecast/<path:symbol>")
def forecast(symbol):
    market = read("market.json")
    forecasts = read("forecasts.json")
    if not market or not forecasts:
        return jsonify({"error": "run fetch_data.py and train_model.py first"}), 503

    wanted = unquote(symbol)
    item = next((s for s in market["symbols"] if s["symbol"] == wanted), None)
    if not item:
        return jsonify({"error": f"unknown symbol: {wanted}"}), 404

    return jsonify({
        "symbol": item["symbol"],
        "name": item["name"],
        "currency": item["currency"],
        "lastDate": item["rows"][-1][0],
        "indicators": forecasts["symbols"][wanted],
        "model": {
            "name": forecasts["model"],
            "metrics": forecasts["metrics"],
        },
    })


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 3001)), debug=False)
