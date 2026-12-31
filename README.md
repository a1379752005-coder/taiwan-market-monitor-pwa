# 台股觀測站

手機優先的台股盤後監控 PWA，支援 Samsung Galaxy S23+ 的 Chrome 與 Samsung Internet。雲端排程收集公開資料，手機開啟時自動讀取最新快照。此版本提供盤後資料，沒有盤中即時報價或下單功能。

## 功能

- 首頁顯示加權指數、台積電、櫃買指數與加權走勢。
- 籌碼頁顯示上市三大法人買賣金額、台指期與選擇權法人未平倉、融資餘額。
- 風險頁依五項規則顯示燈號。資料不足時顯示灰燈。
- 估值頁提供本益比河流代理模型，以同日加權指數與上市四碼證券正本益比中位數估算。累積至少 20 筆同日資料後顯示。
- 歷史頁提供交易日紀錄與 CSV 匯出。
- 資料狀態頁顯示來源、交易日、最近收集時間及異常。
- 支援安裝與離線讀取已快取的資料。首次使用需要網路。

## 雲端部署到手機

使用 GitHub Pages 與 GitHub Actions。先將本資料夾的所有內容放入 GitHub 儲存庫根目錄，包含隱藏的 .github 資料夾。預設分支建議使用 main。

1. 在 GitHub 儲存庫的 Settings → Pages → Build and deployment，將 Source 設為 GitHub Actions。
2. 在 Settings → Actions → General，確認允許執行 Actions。若組織規則要求設定寫入權限，請確認工作流程有 contents、pages 和 id-token 所需權限。受保護分支須允許工作流程寫入快照。
3. 開啟 Actions → Update market and deploy → Run workflow。測試與收集完成後，部署工作會顯示 Pages 網址。
4. 用手機開啟 HTTPS 網址。Chrome 可由選單選擇「安裝應用程式」或「加到主畫面」。Samsung Internet 可從選單加入主畫面。

GitHub Pages 預設為公開網站，即使來源儲存庫是私人也可能公開。私人儲存庫的 Pages 功能依 GitHub 方案而異。請先確認市場資料的使用與再散布授權，並勿把個人持股、帳戶資訊或金鑰放進 public 或儲存庫。若不適合公開，請改用具身分驗證的私人託管環境，並另外設定收集排程。

工作流程於週一至週五台北時間 17:30、19:30、22:30 嘗試更新。休市日仍可能執行，資料以來源實際日期為準。GitHub 排程可能延遲。首次部署需網路及來源 API 可用。GitHub Actions 免費額度依帳戶方案而定。

## 資料來源與限制

- TWSE FMTQIK、STOCK_DAY_ALL、BWIBBU_d 及 BFI82U
- TPEx tpex_index
- FinMind 的 TaiwanStockTotalMarginPurchaseShortSale、TaiwanFuturesInstitutionalInvestors、TaiwanOptionInstitutionalInvestors

FinMind 可先嘗試免金鑰請求。若來源要求驗證，可在 GitHub Settings → Secrets and variables → Actions 新增 FINMIND_TOKEN，填入自行取得的權杖。額度、授權與資料可用性依供應商規定。金鑰只供收集工作使用，請勿寫入前端檔案。

官方來源會分批公布。每個區塊保留自己的交易日，失敗時保留最近成功資料並記錄異常。首次收集會嘗試回補最近三個月的加權指數。估值與其他指標主要從開始收集後累積。初始快照為 2026-12-31 前後的公開盤後資料，實際日期以畫面為準。

五項警示是自訂觀察規則，無法預測崩盤。規則涵蓋近 60 日高點回撤 10%、低於 20 日均線 3%、上市四碼證券上漲占比低於 30%、融資餘額五個交易日增加 5%、本益比代理值位於累積樣本前 10%。本益比中位數與河流模型均為自算代理值，與交易所整體市場本益比不同。資料不足時不產生該項判斷。

## 本機執行

需要 Node.js 20 以上，建議 22。無需安裝第三方套件。

    npm test
    npm run collect
    npm start

開啟 http://localhost:8080 。伺服器啟動時及每六小時嘗試更新資料。區網手機可以透過電腦的區網 IP 與連接埠瀏覽，防火牆需允許連線。完整 PWA 安裝與離線功能通常需要 HTTPS，建議使用雲端網址。

## 專案結構

- public/ 為網站、圖示、離線程式及公開快照。
- scripts/collect.mjs 負責收集與合併資料。
- scripts/serve.mjs 提供本機伺服器。
- tests/ 包含資料轉換與規則測試。
- .github/workflows/update.yml 負責排程與部署。

網站不包含個人持股功能，也不會上傳手機上的個人資料。
