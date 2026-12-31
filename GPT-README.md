# 給 GPT 與其他讀取工具

公開網站提供無需登入的靜態資料。請優先讀取以下網址，並檢查資料日期與 freshness。

- 文字摘要 https://a1379752005-coder.github.io/taiwan-market-monitor-pwa/brief.txt
- 結構化摘要 https://a1379752005-coder.github.io/taiwan-market-monitor-pwa/data/brief.json
- 完整快照與歷史 https://a1379752005-coder.github.io/taiwan-market-monitor-pwa/data/market.json

摘要含各來源日期、資料來源、風險樣本數與收集異常。風險資料日期不一致或超過七個日曆日未更新時，標示為未知。七日門檻為資料健康檢查規則。估值採上市個股本益比中位數代理值。

若讀取工具無法開啟網站，可從公開 GitHub 儲存庫讀取 `public/brief.txt` 或 `public/data/brief.json`。使用 GitHub 連接器時，請確認它有此儲存庫的讀取權限。連接器的讀取權限與網頁寫入權限分開管理。
