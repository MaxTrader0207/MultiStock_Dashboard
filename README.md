# 股價分析面板（多股票切換）

近一個月日線蠟燭圖 + MA30 均線 + 乖離率分析，支援分頁切換多檔股票（預設 NVDA / TSM），純靜態網頁、支援手機 RWD，設計給 GitHub Pages 直接部署。

## 結構

```
nvda-dashboard/
├── index.html                 # 主頁面
├── assets/
│   ├── style.css               # 深色財經風格式，手機優先 RWD，含分頁切換樣式
│   └── chart.js                 # STOCKS 設定、讀取 data/{SYMBOL}.json、算 MA30、繪製 SVG 蠟燭圖
├── data/
│   ├── NVDA.json                # NVDA 股價資料
│   └── TSM.json                  # TSM（台積電 ADR）股價資料
├── scripts/
│   └── fetch_yahoo.py            # 伺服器端抓取 Yahoo Finance 資料，支援一次抓多檔
└── .github/workflows/
    └── update-data.yml            # 排程自動更新 data/*.json
```

## 多股票切換怎麼運作

- `assets/chart.js` 最上面有一個 `STOCKS` 設定陣列，每檔股票對應一個 `{ symbol, label, name, file }`。
- 頁面上方會依 `STOCKS` 自動產生分頁按鈕，點擊後才會 fetch 對應的 `data/{SYMBOL}.json`（有快取，切換分頁不會重複下載）。
- 要新增股票，只要：
  1. 在 `STOCKS` 陣列裡加一筆設定
  2. 在 `.github/workflows/update-data.yml` 的 `--symbol NVDA TSM` 後面加上新代號
  3. 讓 Action 跑一次，或手動用 `fetch_yahoo.py` 產生對應的 `data/{SYMBOL}.json`

⚠️ **目前 `data/TSM.json` 尚未包含真實資料**，需要你部署後手動觸發一次 GitHub Actions（或本機跑 `fetch_yahoo.py`）才會產生，避免我這邊用猜測數字頂替。

## 為什麼資料要用 GitHub Actions 抓，不在瀏覽器端直接 fetch？

Yahoo Finance 的 chart API（`query1.finance.yahoo.com`）不允許瀏覽器端直接跨網域請求，且會被 robots 規則擋下。因此採用你熟悉的模式：**伺服器端（GitHub Actions）定時抓取 → 寫成靜態 JSON → 前端只讀取同網域的 `data/nvda.json`**，完全避開 CORS 問題。

## 部署到 GitHub Pages

1. 建立一個新的 GitHub repo，把這個資料夾的內容全部推上去（保留 `.github/workflows/` 資料夾）。
2. 進入 repo 的 **Settings → Pages**，Source 選擇 `Deploy from a branch`，Branch 選 `main` / `root`。
3. 進入 **Settings → Actions → General**，確認 Workflow permissions 設為 `Read and write permissions`（讓 Action 可以 commit 更新後的資料）。
4. 到 **Actions** 頁籤手動觸發一次 `Update NVDA data`（`workflow_dispatch`），確認能成功寫入 `data/nvda.json`。
5. 之後排程會在美股收盤後自動更新資料（cron 可依需求調整時區與頻率）。

## 本機測試

```bash
# 手動抓多檔資料（會分別寫入 data/NVDA.json、data/TSM.json）
pip install requests
python scripts/fetch_yahoo.py --symbol NVDA TSM --range 3mo --outdir data

# 起一個本地伺服器預覽（fetch 需要 http(s) 協定，不能直接用 file://）
python -m http.server 8000
# 瀏覽器開啟 http://localhost:8000
```

## 客製化

- 增減股票：修改 `assets/chart.js` 的 `STOCKS` 陣列 + `.github/workflows/update-data.yml` 的 `--symbol` 參數。
- 改均線天數：修改 `assets/chart.js` 裡的 `MA_PERIOD`（目前為 30）。
- 改顯示區間：修改 `assets/chart.js` 裡的 `DISPLAY_DAYS`（目前為近 30 個日曆天，約近一個月）。
- 改顏色風格：修改 `assets/style.css` 裡的 CSS 變數（`--up` / `--down` / `--ma30` 等）。

## 資料圖表元件說明

- 綠色蠟燭 = 當日收漲，紅色蠟燭 = 當日收跌。
- 黃色線 = MA30（近 30 個交易日收盤均價）。
- 乖離率 = (最新收盤 − MA30) ÷ MA30 × 100%。
- `data/nvda.json` 內建含近 3 個月完整資料，前端會自動只截取「近一個月」（近 30 個日曆天）做為顯示區間，但 MA30 計算仍使用完整歷史資料，確保均線準確。

僅供參考，非投資建議。
