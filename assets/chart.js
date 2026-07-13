// 在這裡增減股票即可，不需要改其他程式碼
const STOCKS = [
  { symbol: "NVDA", label: "NVDA", name: "NVIDIA Corporation", file: "./data/NVDA.json" },
  { symbol: "TSM", label: "TSM", name: "台積電 ADR (TSMC)", file: "./data/TSM.json" },
];

const DISPLAY_DAYS = 30; // calendar days shown as "近一個月"
const MA_PERIOD = 30;

const root = document.getElementById("app");
const dataCache = {}; // symbol -> parsed json (避免切換分頁重複 fetch)
let activeSymbol = STOCKS[0].symbol;

function fmt2(n) {
  return n.toFixed(2);
}

function fmtPct(n) {
  const s = n >= 0 ? "+" : "";
  return `${s}${n.toFixed(2)}%`;
}

function renderTabs() {
  const tabsHtml = STOCKS.map((s) => {
    const active = s.symbol === activeSymbol ? "active" : "";
    return `<button class="tab ${active}" data-symbol="${s.symbol}">${s.label}</button>`;
  }).join("");
  return `<div class="tabs" role="tablist">${tabsHtml}</div>`;
}

function attachTabHandlers() {
  root.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      const symbol = btn.dataset.symbol;
      if (symbol === activeSymbol) return;
      activeSymbol = symbol;
      loadAndRender(symbol);
    });
  });
}

function setState(html) {
  root.innerHTML = `${renderTabs()}<div class="card"><div class="state">${html}</div></div>`;
  attachTabHandlers();
}

function computeMA(closes, period) {
  const out = new Array(closes.length).fill(null);
  for (let i = period - 1; i < closes.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += closes[j];
    out[i] = sum / period;
  }
  return out;
}

function buildAnalysis(win) {
  const start = win[0].close;
  const end = win[win.length - 1].close;
  const pct = ((end - start) / start) * 100;
  const highs = win.map((d) => d.high);
  const lows = win.map((d) => d.low);
  const maxH = Math.max(...highs);
  const minL = Math.min(...lows);
  const lastDev = win[win.length - 1].dev;

  const devs = win.filter((d) => d.dev !== null).map((d) => d.dev);
  const crossedUp = devs.some((d) => d > 0) && devs.some((d) => d < 0);

  const dirWord = pct >= 0 ? "上漲" : "下跌";
  const devWord =
    lastDev === null
      ? "均線資料不足"
      : lastDev >= 0
      ? `站上 MA30，乖離率 ${fmtPct(lastDev)}`
      : `位於 MA30 之下，乖離率 ${fmtPct(lastDev)}`;

  let trendNote = "";
  if (crossedUp) {
    trendNote = "期間股價曾多次穿越 MA30，短線多空拉鋸，尚未形成明確單邊趨勢。";
  } else if (devs.length && devs.every((d) => d < 0)) {
    trendNote = "期間股價持續運行於 MA30 之下，短中期偏弱勢格局。";
  } else if (devs.length && devs.every((d) => d > 0)) {
    trendNote = "期間股價持續運行於 MA30 之上，短中期偏強勢格局。";
  }

  return `近一個月 ${win[0].symbol || "NVDA"} 股價由 ${fmt2(start)} 美元${dirWord}至 ${fmt2(
    end
  )} 美元，區間漲跌幅 ${fmtPct(pct)}，最高觸及 ${fmt2(maxH)} 美元、最低下探 ${fmt2(
    minL
  )} 美元。最新收盤${devWord}。${trendNote}`;
}

function render(data) {
  const symbol = data.symbol || "NVDA";
  const name = data.name || symbol;
  const history = data.history.slice().sort((a, b) => (a.date < b.date ? -1 : 1));

  const closes = history.map((d) => d.close);
  const ma = computeMA(closes, MA_PERIOD);

  const enriched = history.map((d, i) => ({
    ...d,
    symbol,
    ma30: ma[i],
    dev: ma[i] !== null ? ((d.close - ma[i]) / ma[i]) * 100 : null,
  }));

  const lastDate = enriched[enriched.length - 1].date;
  const cutoff = new Date(lastDate);
  cutoff.setDate(cutoff.getDate() - DISPLAY_DAYS);
  const cutoffStr = cutoff.toISOString().slice(0, 10);

  const win = enriched.filter((d) => d.date >= cutoffStr);
  if (win.length < 2) {
    setState("資料筆數不足，無法繪製近一個月圖表。");
    return;
  }

  const start = win[0].close;
  const end = win[win.length - 1].close;
  const chg = end - start;
  const pct = (chg / start) * 100;
  const maxH = Math.max(...win.map((d) => d.high));
  const minL = Math.min(...win.map((d) => d.low));
  const lastDev = win[win.length - 1].dev;
  const lastMA = win[win.length - 1].ma30;
  const isUp = chg >= 0;

  // ---- SVG geometry ----
  const W = 600;
  const H = 220;
  const padL = 42;
  const padR = 8;
  const padT = 10;
  const padB = 20;
  const usableW = W - padL - padR;
  const usableH = H - padT - padB;

  const maValues = win.map((d) => d.ma30).filter((v) => v !== null);
  const allPrices = win.flatMap((d) => [d.high, d.low]).concat(maValues);
  let pmin = Math.min(...allPrices);
  let pmax = Math.max(...allPrices);
  const rng = pmax - pmin || 1;
  pmin -= rng * 0.06;
  pmax += rng * 0.06;

  const y = (p) => padT + ((pmax - p) / (pmax - pmin)) * usableH;
  const n = win.length;
  const spacing = usableW / n;
  const bodyW = spacing * 0.55;

  let svg = "";
  for (let i = 0; i < 4; i++) {
    const py = padT + (usableH * i) / 3;
    const priceAt = pmax - ((pmax - pmin) * i) / 3;
    svg += `<line x1="${padL}" y1="${py.toFixed(1)}" x2="${W - padR}" y2="${py.toFixed(
      1
    )}" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>`;
    svg += `<text x="${padL - 6}" y="${(py + 3).toFixed(
      1
    )}" text-anchor="end" font-size="9" fill="#6b7078">${priceAt.toFixed(0)}</text>`;
  }

  const labelEvery = Math.max(1, Math.ceil(n / 6));
  win.forEach((d, i) => {
    const xc = padL + spacing * (i + 0.5);
    const up = d.close >= d.open;
    const color = up ? "var(--up)" : "var(--down)";
    const colorHex = up ? "#3fb98a" : "#e46666";
    const yh = y(d.high);
    const yl = y(d.low);
    let yo = y(d.open);
    let yc = y(d.close);
    let ybt = Math.min(yo, yc);
    let ybb = Math.max(yo, yc);
    if (ybb - ybt < 1.2) ybb = ybt + 1.2;
    svg += `<line x1="${xc.toFixed(1)}" y1="${yh.toFixed(1)}" x2="${xc.toFixed(
      1
    )}" y2="${yl.toFixed(1)}" stroke="${colorHex}" stroke-width="1.3"/>`;
    svg += `<rect x="${(xc - bodyW / 2).toFixed(1)}" y="${ybt.toFixed(
      1
    )}" width="${bodyW.toFixed(1)}" height="${(ybb - ybt).toFixed(
      1
    )}" fill="${colorHex}"/>`;
    if (i % labelEvery === 0 || i === n - 1) {
      const label = d.date.slice(5).replace("-", "/");
      svg += `<text x="${xc.toFixed(
        1
      )}" y="${H - 4}" text-anchor="middle" font-size="8.5" fill="#6b7078">${label}</text>`;
    }
  });

  const maPts = win
    .map((d, i) => {
      if (d.ma30 === null) return null;
      const xc = padL + spacing * (i + 0.5);
      return `${xc.toFixed(1)},${y(d.ma30).toFixed(1)}`;
    })
    .filter(Boolean)
    .join(" ");
  if (maPts) {
    svg += `<polyline points="${maPts}" fill="none" stroke="#e8b64a" stroke-width="1.6"/>`;
  }

  const ariaLabel = `${symbol} 近一個月日線蠟燭圖含 MA30 均線，收盤價從 ${fmt2(
    start
  )} 美元${isUp ? "上漲" : "下跌"}至 ${fmt2(end)} 美元`;

  const metricsHtml = `
    <div class="metrics-grid">
      <div class="metric"><div class="metric-label">起始收盤</div><div class="metric-value">$${fmt2(
        start
      )}</div></div>
      <div class="metric"><div class="metric-label">最新收盤</div><div class="metric-value">$${fmt2(
        end
      )}</div></div>
      <div class="metric"><div class="metric-label">交易日數</div><div class="metric-value">${n} 天</div></div>
      <div class="metric"><div class="metric-label">區間最高</div><div class="metric-value up">$${fmt2(
        maxH
      )}</div></div>
      <div class="metric"><div class="metric-label">區間最低</div><div class="metric-value down">$${fmt2(
        minL
      )}</div></div>
      <div class="metric"><div class="metric-label">區間報酬率</div><div class="metric-value ${
        pct >= 0 ? "up" : "down"
      }">${fmtPct(pct)}</div></div>
    </div>
    <div class="metrics-grid two-col">
      <div class="metric"><div class="metric-label">MA30（最新）</div><div class="metric-value ma">${
        lastMA !== null ? "$" + fmt2(lastMA) : "資料不足"
      }</div></div>
      <div class="metric"><div class="metric-label">與 MA30 乖離率</div><div class="metric-value ${
        lastDev === null ? "" : lastDev >= 0 ? "up" : "down"
      }">${lastDev !== null ? fmtPct(lastDev) : "資料不足"}</div></div>
    </div>
  `;

  root.innerHTML = `
    ${renderTabs()}
    <div class="card">
      <div class="header">
        <div class="symbol-block">
          <span class="symbol">${symbol}</span>
          <span class="subtitle">${name} · 近一個月日線 + MA30</span>
        </div>
        <span class="range-label">${win[0].date} ~ ${win[win.length - 1].date}</span>
      </div>

      <div class="price-row">
        <span class="price">$${fmt2(end)}</span>
        <span class="change ${isUp ? "up" : "down"}">${chg >= 0 ? "+" : ""}${fmt2(
    chg
  )} (${fmtPct(pct)})</span>
      </div>

      <div class="legend">
        <span class="legend-item"><span class="dot" style="background:var(--up)"></span>收漲</span>
        <span class="legend-item"><span class="dot" style="background:var(--down)"></span>收跌</span>
        <span class="legend-item"><span class="line-swatch" style="background:var(--ma30)"></span>MA30</span>
      </div>

      <div class="chart-wrap">
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${ariaLabel}">
          <title>${symbol} 近一個月蠟燭圖含 MA30</title>
          ${svg}
        </svg>
      </div>

      ${metricsHtml}

      <div class="analysis">${buildAnalysis(win)}</div>

      <div class="footnote">資料來源：Yahoo Finance｜MA30 以近 30 個交易日收盤價計算｜資料更新時間：${
        data.generated_at || "未知"
      }｜僅供參考，非投資建議</div>
    </div>
  `;
  attachTabHandlers();
}

async function loadAndRender(symbol) {
  const stock = STOCKS.find((s) => s.symbol === symbol);
  if (!stock) {
    setState(`找不到股票設定：${symbol}`);
    return;
  }

  setState(`讀取 ${stock.label} 資料中…`);

  try {
    let data = dataCache[symbol];
    if (!data) {
      const res = await fetch(stock.file, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = await res.json();
      if (!data.history || data.history.length < 2) {
        throw new Error("empty-history");
      }
      dataCache[symbol] = data;
    }
    render(data);
  } catch (err) {
    setState(
      `${stock.label} 資料讀取失敗（${err.message}）。<br>請確認 <code>${stock.file}</code> 是否存在，或執行 GitHub Actions 更新資料。`
    );
  }
}

function init() {
  loadAndRender(activeSymbol);
}

init();
