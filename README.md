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
