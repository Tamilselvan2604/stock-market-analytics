"""
Train the next-day return model and save the results the dashboard shows.

Model: ridge regression on engineered technical features (momentum, moving
average distance, RSI, volatility, volume surge). The model is evaluated on a
time-ordered holdout - the last 20% of each series - and compared with the
simplest baseline: "tomorrow goes up".

    python train_model.py

Writes data/forecasts.json:
  metrics  - holdout MAE / RMSE (percent), directional accuracy, baseline
  symbols  - per-symbol indicators, a 5-day forecast and the backtest curve
"""

import json
from pathlib import Path

import numpy as np

ROOT = Path(__file__).parent
DATA = ROOT / "data"

RIDGE_LAMBDA = 3.0
HOLDOUT = 0.2
FORECAST_DAYS = 5


# ---------------------------------------------------------------- indicators
def sma(values, window):
    out = np.full(len(values), np.nan)
    for i in range(window - 1, len(values)):
        out[i] = values[i - window + 1:i + 1].mean()
    return out


def rsi(closes, window=14):
    delta = np.diff(closes, prepend=closes[0])
    gain = np.where(delta > 0, delta, 0.0)
    loss = np.where(delta < 0, -delta, 0.0)
    out = np.full(len(closes), np.nan)
    if len(closes) <= window:
        return out
    avg_gain = gain[1:window + 1].mean()
    avg_loss = loss[1:window + 1].mean()
    for i in range(window, len(closes)):
        avg_gain = (avg_gain * (window - 1) + gain[i]) / window
        avg_loss = (avg_loss * (window - 1) + loss[i]) / window
        out[i] = 100.0 if avg_loss == 0 else 100 - 100 / (1 + avg_gain / avg_loss)
    return out


def feature_matrix(closes, volumes, rsi_values):
    """One row per day, using only information known at the close of that day."""
    n = len(closes)
    ret1 = np.zeros(n)
    ret1[1:] = closes[1:] / closes[:-1] - 1

    s5, s20, s50 = sma(closes, 5), sma(closes, 20), sma(closes, 50)
    vol20 = np.full(n, np.nan)
    for i in range(20, n):
        vol20[i] = ret1[i - 19:i + 1].std()
    v20 = sma(volumes, 20)

    rows = []
    for i in range(n):
        ret5 = closes[i] / closes[i - 5] - 1 if i >= 5 else np.nan
        ret20 = closes[i] / closes[i - 20] - 1 if i >= 20 else np.nan
        rows.append([
            ret1[i],
            ret5,
            ret20,
            closes[i] / s5[i] - 1,
            closes[i] / s20[i] - 1,
            closes[i] / s50[i] - 1 if i >= 50 else np.nan,
            rsi_values[i] / 100 - 0.5,
            vol20[i],
            volumes[i] / v20[i] - 1 if i >= 20 else np.nan,
        ])
    return np.array(rows, dtype=float), ret1


def fit_ridge(x, y, lam=RIDGE_LAMBDA):
    mu, sigma = x.mean(0), x.std(0)
    sigma[sigma == 0] = 1.0
    xs = (x - mu) / sigma
    xs = np.column_stack([np.ones(len(xs)), xs])
    penalty = np.eye(xs.shape[1]) * lam
    penalty[0, 0] = 0.0  # do not shrink the intercept
    weights = np.linalg.solve(xs.T @ xs + penalty, xs.T @ y)
    return {"mu": mu, "sigma": sigma, "w": weights}


def predict(model, x):
    xs = (x - model["mu"]) / model["sigma"]
    xs = np.column_stack([np.ones(len(xs)), xs])
    return xs @ model["w"]


# ---------------------------------------------------------------- evaluation
def main():
    doc = json.loads((DATA / "market.json").read_text())

    all_true, all_pred, base_true, base_pred = [], [], [], []
    per_symbol = {}

    for item in doc["symbols"]:
        arr = np.array(item["rows"], dtype=float)
        closes, volumes, stamps = arr[:, 4], arr[:, 5], arr[:, 0].astype("int64")
        rsi_values = rsi(closes)
        X, ret1 = feature_matrix(closes, volumes, rsi_values)

        # target = next-day return, so the last row has no label
        y = np.roll(ret1, -1)
        valid = ~np.isnan(X).any(1)
        valid[-1] = False
        valid = valid & ~np.isnan(rsi_values)
        idx = np.where(valid)[0]

        split = int(len(idx) * (1 - HOLDOUT))
        train_idx, test_idx = idx[:split], idx[split:]
        model = fit_ridge(X[train_idx], y[train_idx])
        pred = predict(model, X[test_idx])
        truth = y[test_idx]

        all_true.append(truth)
        all_pred.append(pred)
        base_true.append(truth)
        base_pred.append(np.ones_like(truth))  # "always up" baseline

        # backtest curve: the price path the model would follow on the holdout
        backtest = []
        price = float(closes[test_idx[0] - 1])
        for k, i in enumerate(test_idx):
            backtest.append([int(stamps[i]), round(price, 2), round(float(closes[i]), 2)])
            price *= 1 + float(pred[k])

        # 5-day forecast: feed each prediction back into the series
        ext_close = list(closes)
        ext_vol = list(volumes)
        forecast = []
        for _ in range(FORECAST_DAYS):
            e = np.array(ext_close)
            r = rsi(e)
            Xe, ret1e = feature_matrix(e, np.array(ext_vol), r)
            row = Xe[-1:]
            if np.isnan(row).any():
                step = 0.0
            else:
                step = float(predict(model, row)[0])
            nxt = ext_close[-1] * (1 + step)
            ext_close.append(nxt)
            ext_vol.append(float(np.mean(ext_vol[-20:])))
            forecast.append(round(float(nxt), 2))

        change = closes[-1] / closes[-2] - 1
        per_symbol[item["symbol"]] = {
            "last": round(float(closes[-1]), 2),
            "changePct": round(float(change) * 100, 2),
            "rsi": round(float(rsi_values[-1]), 1),
            "sma20": round(float(sma(closes, 20)[-1]), 2),
            "sma50": round(float(sma(closes, 50)[-1]), 2),
            "high52": round(float(closes[-252:].max()), 2),
            "low52": round(float(closes[-252:].min()), 2),
            "volatility": round(float(ret1[-20:].std() * np.sqrt(252) * 100), 1),
            "nextDayPct": round(float(predict(model, X[-1:])[0]) * 100, 2),
            "forecast": forecast,
            "backtest": backtest,
        }
        print(f"  {item['symbol']}: last {closes[-1]:.2f}  next-day {per_symbol[item['symbol']]['nextDayPct']:+.2f}%")

    truth = np.concatenate(all_true)
    pred = np.concatenate(all_pred)
    base = np.concatenate(base_pred)

    mae = float(np.mean(np.abs(pred - truth)) * 100)
    rmse = float(np.sqrt(np.mean((pred - truth) ** 2)) * 100)
    direction = float(np.mean(np.sign(pred) == np.sign(truth)) * 100)
    base_direction = float(np.mean(np.sign(base) == np.sign(truth)) * 100)

    out = {
        "generated": doc["fetched"],
        "model": "ridge regression on 9 technical features",
        "target": "next-day return",
        "lambda": RIDGE_LAMBDA,
        "holdout": HOLDOUT,
        "metrics": {
            "samples": int(len(truth)),
            "maePct": round(mae, 3),
            "rmsePct": round(rmse, 3),
            "direction": round(direction, 2),
            "baselineDirection": round(base_direction, 2),
        },
        "symbols": per_symbol,
    }

    (DATA / "forecasts.json").write_text(json.dumps(out, separators=(",", ":")))
    print(f"\nholdout samples {len(truth)}  MAE {mae:.3f}%  RMSE {rmse:.3f}%")
    print(f"direction hit {direction:.1f}%  (baseline {base_direction:.1f}%)")


if __name__ == "__main__":
    main()
