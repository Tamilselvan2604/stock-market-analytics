# Stock Market Analytics System

A market dashboard for eight symbols: six NSE stocks, the Nifty 50 index and
Apple. It shows price, moving averages, volume and RSI, and adds a next-day
forecast from a trained model.

Two years of real daily bars come from the Yahoo Finance chart API. The model is
ridge regression on nine technical features, scored on a time-ordered holdout.

Author: Tamilselvan M, B.Tech Artificial Intelligence and Data Science

## Results from the real run

Holdout: the last 20% of every series, 713 trading days. The model does not see
these days during training.

| Metric | Value |
| --- | --- |
| Direction hit rate | 52.6% |
| Always-up baseline | 48.4% |
| Mean absolute error, next-day return | 1.18% |
| RMSE | 1.64% |

The hit rate is about four points above the baseline. Daily returns are close to
noise, and that is the honest result. The page shows these numbers next to the
forecast, not only here.

| Symbol | Close | Day change | RSI 14 | Next day |
| --- | --- | --- | --- | --- |
| Reliance (RELIANCE.NS) | 1308.50 | -1.40% | 44.8 | +0.04% |
| TCS (TCS.NS) | 2730.00 | +2.36% | 67.8 | -0.55% |
| Infosys (INFY.NS) | 1254.50 | +2.08% | 67.6 | -0.89% |
| HDFC Bank (HDFCBANK.NS) | 861.45 | -1.09% | 65.1 | +0.24% |
| ITC (ITC.NS) | 301.55 | -0.08% | 58.9 | -0.37% |
| SBI (SBIN.NS) | 1128.50 | +0.49% | 59.7 | -0.27% |
| Nifty 50 (NSEI index) | 25873.95 | -0.24% | 63.5 | +0.17% |
| Apple (AAPL) | 354.05 | +1.31% | 55.4 | +0.36% |

## Model

Nine features per trading day, all known at that day's close: 1, 5 and 20 day
returns; close against SMA 5, SMA 20 and SMA 50; RSI-14; 20 day volatility;
volume against its 20 day average.

- Target: next-day return.
- Fit: ridge regression, standardised features, intercept not shrunk, lambda 3.0.
- Test: each symbol is split 80/20 in time order. The model trains on the first
  part and is scored on the last part. The baseline is "tomorrow goes up".
- Forecast: five sessions. Each predicted return goes back into the series and
  the features are rebuilt, so the error grows with each step.
- No look-ahead: a row uses data up to its own close only.
