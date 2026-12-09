/* StockPulse - front end.
 *
 * The data and the model results ship as JSON, so this page needs no server.
 * app.py is only a small Flask wrapper for health checks and the API.
 */

const state = {
  symbols: [],
  forecasts: null,
  symbol: null,
  range: 252,
};

const charts = {};

const RANGES = [
  { label: "1M", n: 22 },
  { label: "3M", n: 66 },
  { label: "6M", n: 132 },
  { label: "1Y", n: 252 },
  { label: "2Y", n: 0 },
];

const el = (id) => document.getElementById(id);

/* ---------- helpers ---------- */
const shortDate = (ts) =>
  new Date(ts * 1000).toLocaleDateString("en-GB", { day: "2-digit", month: "short" });

const longDate = (ts) =>
  new Date(ts * 1000).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

function money(value, currency) {
  const text = Number(value).toLocaleString(currency === "INR" ? "en-IN" : "en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return (currency === "INR" ? "\u20b9" : "$") + text;
}

const compact = (n) =>
  Number(n).toLocaleString("en", { notation: "compact", maximumFractionDigits: 1 });

const pct = (n, digits = 2) => `${n >= 0 ? "+" : ""}${Number(n).toFixed(digits)}%`;

const toneClass = (n) => (n >= 0 ? "up" : "down");

function sma(values, window) {
  const out = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i];
    if (i >= window) sum -= values[i - window];
    if (i >= window - 1) out[i] = sum / window;
  }
  return out;
}

function rsi(closes, window = 14) {
  const out = new Array(closes.length).fill(null);
  if (closes.length <= window) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= window; i += 1) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) gain += d; else loss -= d;
  }
  gain /= window;
  loss /= window;
  const value = (g, l) => (l === 0 ? 100 : 100 - 100 / (1 + g / l));
  out[window] = value(gain, loss);
  for (let i = window + 1; i < closes.length; i += 1) {
    const d = closes[i] - closes[i - 1];
    gain = (gain * (window - 1) + (d > 0 ? d : 0)) / window;
    loss = (loss * (window - 1) + (d < 0 ? -d : 0)) / window;
    out[i] = value(gain, loss);
  }
  return out;
}

function nextSessionDates(lastTs, count) {
  const out = [];
  let cursor = new Date(lastTs * 1000);
  while (out.length < count) {
    cursor = new Date(cursor.getTime() + 86400000);
    const day = cursor.getDay();
    if (day !== 0 && day !== 6) out.push(Math.floor(cursor.getTime() / 1000));
  }
  return out;
}

/* ---------- data ---------- */
function currentSymbol() {
  return state.symbols.find((s) => s.symbol === state.symbol);
}

function currentForecast() {
  return state.forecasts ? state.forecasts.symbols[state.symbol] : null;
}

/* ---------- rendering: symbols ---------- */
function renderSymbols() {
  el("symbols").innerHTML = state.symbols
    .map((s) => {
      const fc = state.forecasts ? state.forecasts.symbols[s.symbol] : null;
      const change = fc ? fc.changePct : 0;
      return `
        <button class="sym" data-symbol="${s.symbol}" aria-pressed="${s.symbol === state.symbol}">
          <span>${s.symbol === "^NSEI" ? "NIFTY 50" : s.symbol.replace(".NS", "")}</span>
          <span class="sym-delta ${toneClass(change)}">${pct(change)}</span>
          <span class="sym-tag">${s.exchange}</span>
        </button>`;
    })
    .join("");
}

function renderRanges() {
  el("ranges").innerHTML = RANGES
    .map((r) => `<button class="range" data-n="${r.n}" aria-pressed="${r.n === state.range}">${r.label}</button>`)
    .join("");
}

/* ---------- rendering: header + stats ---------- */
function renderHeader() {
  const item = currentSymbol();
  const fc = currentForecast();
  const rows = item.rows;
  const last = rows[rows.length - 1];
  const change = fc ? fc.changePct : (last[4] / rows[rows.length - 2][4] - 1) * 100;

  el("sym-meta").textContent = `${item.exchange} \u00b7 ${item.group}`;
  el("sym-name").textContent = item.name;
  el("sym-price").textContent = money(last[4], item.currency);
  el("sym-change").textContent = pct(change);
  el("sym-change").className = `pill ${toneClass(change)}`;
  el("sym-asof").textContent = `${longDate(last[0])} close \u00b7 ${rows.length} daily bars`;

  if (fc) {
    const next = fc.nextDayPct;
    const target = last[4] * (1 + next / 100);
    el("call-pct").textContent = pct(next);
    el("call-pct").className = `call-value ${toneClass(next)}`;
    el("call-sub").textContent = `Target ${money(target, item.currency)} \u00b7 model ${state.forecasts.model}`;
  } else {
    el("call-pct").textContent = "\u2014";
    el("call-pct").className = "call-value";
    el("call-sub").textContent = "Run  python train_model.py  to build the forecast.";
  }
}

function renderStats() {
  const item = currentSymbol();
  const fc = currentForecast() || {};
  const closes = item.rows.map((r) => r[4]);
  const volumes = item.rows.map((r) => r[5]);
  const last = closes[closes.length - 1];
  const s20 = sma(closes, 20).slice(-1)[0];
  const s50 = sma(closes, 50).slice(-1)[0];
  const rsiValues = rsi(closes);
  const rsiNow = rsiValues[rsiValues.length - 1];
  const vol20 = volumes.slice(-20).reduce((a, b) => a + b, 0) / 20;

  const trend = last > s20 && s20 > s50 ? "Uptrend" : last < s20 && s20 < s50 ? "Downtrend" : "Sideways";
  const rsiNote = rsiNow >= 70 ? "Overbought" : rsiNow <= 30 ? "Oversold" : "Neutral";

  const cards = [
    ["RSI 14", rsiNow.toFixed(1), rsiNote],
    ["Trend", trend, "Price vs SMA 20 and 50"],
    ["SMA 20", money(s20, item.currency), "Short-term average"],
    ["SMA 50", money(s50, item.currency), "Medium-term average"],
    ["52W high", money(fc.high52 || Math.max(...closes.slice(-252)), item.currency),
      `Low ${money(fc.low52 || Math.min(...closes.slice(-252)), item.currency)}`],
    ["Volatility", `${fc.volatility !== undefined ? fc.volatility : "0"}%`, `Last volume ${compact(volumes[volumes.length - 1])}`],
  ];

  el("stats").innerHTML = cards
    .map(([label, value, sub]) => `
      <div class="stat">
        <p class="stat-label">${label}</p>
        <p class="stat-value">${value}</p>
        <p class="stat-sub">${sub}</p>
      </div>`)
    .join("");

  el("volume-note").textContent = `20-day average ${compact(vol20)}`;
}

/* ---------- rendering: forecast table + metrics ---------- */
function renderForecastTable() {
  const item = currentSymbol();
  const fc = currentForecast();
  const body = el("forecast-table").querySelector("tbody");

  if (!fc) {
    body.innerHTML = `<tr><td colspan="3">No model output yet.</td></tr>`;
    return;
  }

  const lastTs = item.rows[item.rows.length - 1][0];
  const dates = nextSessionDates(lastTs, fc.forecast.length);
  const base = item.rows[item.rows.length - 1][4];

  body.innerHTML = fc.forecast
    .map((price, i) => {
      const change = (price / base - 1) * 100;
      return `<tr>
        <td>+${i + 1} \u00b7 ${shortDate(dates[i])}</td>
        <td>${money(price, item.currency)}</td>
        <td class="${toneClass(change)}">${pct(change)}</td>
      </tr>`;
    })
    .join("");
}

function renderMetrics() {
  const m = state.forecasts ? state.forecasts.metrics : null;
  if (!m) {
    el("metrics").innerHTML = "";
    return;
  }
  const rows = [
    ["Direction hit", `${m.direction.toFixed(1)}%`],
    ["Always-up baseline", `${m.baselineDirection.toFixed(1)}%`],
    ["Mean abs. error", `${m.maePct.toFixed(2)}%`],
    ["RMSE", `${m.rmsePct.toFixed(2)}%`],
    ["Holdout rows", m.samples],
    ["Ridge lambda", state.forecasts.lambda],
  ];
  el("metrics").innerHTML = rows
    .map(([k, v]) => `<div class="metric"><span>${k}</span><span>${v}</span></div>`)
    .join("");
}

/* ---------- charts ---------- */
Chart.defaults.color = "#8a98ab";
Chart.defaults.font.family = "Inter, sans-serif";
Chart.defaults.font.size = 11;

const grid = { color: "rgba(30, 40, 54, .85)", drawTicks: false };
const border = { display: false };

function baseOptions(currencyFormatted) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: "index", intersect: false },
    animation: { duration: 260 },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: "rgba(15, 20, 28, .96)",
        borderColor: "#1e2836",
        borderWidth: 1,
        padding: 10,
        displayColors: true,
        boxWidth: 8,
        boxHeight: 8,
        usePointStyle: true,
        callbacks: {
          label: (ctx) =>
            `${ctx.dataset.label}: ${currencyFormatted ? money(ctx.parsed.y, currencyFormatted) : ctx.parsed.y}`,
        },
      },
    },
    scales: {
      x: { grid: { display: false }, border, ticks: { maxTicksLimit: 6, maxRotation: 0 } },
      y: { grid, border, position: "right", ticks: { callback: (v) => Number(v).toLocaleString("en-IN") } },
    },
  };
}

function slice() {
  const item = currentSymbol();
  const rows = item.rows;
  return state.range ? rows.slice(-state.range) : rows;
}

function drawPrice() {
  const item = currentSymbol();
  const rows = slice();
  const closes = rows.map((r) => r[4]);
  const stamps = rows.map((r) => r[0]);
  const fc = currentForecast();

  const forecastDates = fc ? nextSessionDates(stamps[stamps.length - 1], fc.forecast.length) : [];
  const labels = [...stamps, ...forecastDates].map(shortDate);

  const forecastData = new Array(labels.length).fill(null);
  if (fc) {
    forecastData[stamps.length - 1] = closes[closes.length - 1];
    fc.forecast.forEach((price, i) => { forecastData[stamps.length + i] = price; });
  }

  const sma20 = sma(closes, 20);
  const sma50 = sma(closes, 50);
  const pad = (arr) => [...arr, ...new Array(forecastDates.length).fill(null)];

  const ctx = el("price-chart");
  if (charts.price) charts.price.destroy();

  const options = baseOptions(item.currency);
  options.scales.x.ticks.maxTicksLimit = 7;

  charts.price = new Chart(ctx, {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: "Close",
          data: pad(closes),
          borderColor: "#2ee6a8",
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 3,
          tension: 0.16,
        },
        {
          label: "SMA 20",
          data: pad(sma20),
          borderColor: "#4f8cff",
          borderWidth: 1.4,
          pointRadius: 0,
          tension: 0.2,
        },
        {
          label: "SMA 50",
          data: pad(sma50),
          borderColor: "#9d7bff",
          borderWidth: 1.4,
          pointRadius: 0,
          tension: 0.2,
        },
        {
          label: "Model forecast",
          data: forecastData,
          borderColor: "#ffb020",
          borderWidth: 2,
          borderDash: [5, 4],
          pointRadius: 2,
          pointHoverRadius: 4,
          spanGaps: false,
        },
      ],
    },
    options,
  });
}

function drawVolume() {
  const item = currentSymbol();
  const rows = slice();
  const labels = rows.map((r) => shortDate(r[0]));
  const volumes = rows.map((r) => r[5]);
  const colors = rows.map((r, i) =>
    i === 0 || r[4] >= rows[i - 1][4] ? "rgba(46, 230, 168, .55)" : "rgba(255, 107, 122, .5)");

  if (charts.volume) charts.volume.destroy();

  const options = baseOptions(null);
  options.plugins.tooltip.callbacks.label = (ctx) => `Volume: ${compact(ctx.parsed.y)}`;
  options.scales.y.ticks.callback = (v) => compact(v);

  charts.volume = new Chart(el("volume-chart"), {
    type: "bar",
    data: {
      labels,
      datasets: [{
        label: "Volume",
        data: volumes,
        backgroundColor: colors,
        borderWidth: 0,
        borderRadius: 2,
      }],
    },
    options,
  });
}

function drawRsi() {
  const item = currentSymbol();
  const rows = slice();
  const labels = rows.map((r) => shortDate(r[0]));
  const values = rsi(rows.map((r) => r[4]));

  if (charts.rsi) charts.rsi.destroy();

  const options = baseOptions(null);
  options.scales.y.min = 0;
  options.scales.y.max = 100;
  options.scales.y.ticks.callback = (v) => v;
  options.plugins.tooltip.callbacks.label = (ctx) => `${ctx.dataset.label}: ${ctx.parsed.y}`;

  charts.rsi = new Chart(el("rsi-chart"), {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: "RSI",
          data: values,
          borderColor: "#4f8cff",
          borderWidth: 1.6,
          pointRadius: 0,
          tension: 0.2,
          spanGaps: true,
        },
        {
          label: "70",
          data: new Array(labels.length).fill(70),
          borderColor: "rgba(255, 107, 122, .45)",
          borderWidth: 1,
          borderDash: [4, 4],
          pointRadius: 0,
        },
        {
          label: "30",
          data: new Array(labels.length).fill(30),
          borderColor: "rgba(46, 230, 168, .4)",
          borderWidth: 1,
          borderDash: [4, 4],
          pointRadius: 0,
        },
      ],
    },
    options,
  });
}

/* ---------- selection ---------- */
function select(symbol) {
  state.symbol = symbol;
  renderSymbols();
  renderHeader();
  renderStats();
  renderForecastTable();
  drawPrice();
  drawVolume();
  drawRsi();
}

/* ---------- events ---------- */
document.addEventListener("click", (event) => {
  const sym = event.target.closest(".sym");
  if (sym) return select(sym.dataset.symbol);

  const range = event.target.closest(".range");
  if (range) {
    state.range = Number(range.dataset.n);
    renderRanges();
    drawPrice();
    drawVolume();
    drawRsi();
  }
});

/* ---------- boot ---------- */
async function boot() {
  if (!window.Chart) {
    document.querySelectorAll(".chart-box").forEach((box) => {
      box.innerHTML = '<p class="muted">The chart library did not load. Check your internet connection and reload.</p>';
    });
    el("sym-name").textContent = "Charts could not load";
    return;
  }

  let market;
  try {
    const res = await fetch("data/market.json");
    market = await res.json();
  } catch (err) {
    el("sym-name").textContent = "Market data did not load";
    el("sym-meta").textContent = "Run  python fetch_data.py  then  python train_model.py  in this folder, then reload.";
    console.error(err);
    return;
  }

  try {
    const res = await fetch("data/forecasts.json");
    state.forecasts = res.ok ? await res.json() : null;
  } catch {
    state.forecasts = null;
  }

  state.symbols = market.symbols;
  state.symbol = market.symbols[0].symbol;

  el("source-badge").textContent = `${market.range} daily bars \u00b7 ${market.symbols.length} symbols`;

  renderRanges();
  renderMetrics();
  select(state.symbol);
}

boot();
