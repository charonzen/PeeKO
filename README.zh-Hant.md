# PeeKO

[简体中文](README.md) · 繁體中文 · [English](README.en.md)

PeeKO 是一款微博影視資源追蹤工具，目前提供 macOS 用戶端。你可以集中瀏覽影視更新、收藏作品並追蹤後續更新，也能查看不同來源發布的資源連結。

## 安裝

從 [GitHub Releases](https://github.com/charonzen/PeeKO/releases) 下載 Apple Silicon 版 DMG，開啟後將 **PeeKO** 拖入 **Applications（應用程式）**。此儲存庫為私人儲存庫，下載需要 GitHub 存取權限。

專案設定的最低系統版本為 macOS 12。目前的安裝檔使用臨時簽章，尚未通過 Apple 公證。

## 第一次使用

1. 開啟 PeeKO，在「發現」頁登入微博。返回後，PeeKO 會驗證連線。
2. 點選「匯入範例訂閱」，或新增自己關注的微博帳號。匯入範例後會自動同步，完成後直接顯示海報。
3. 首批內容出現後，可以開啟系統通知，也可以暫時略過。之後可在「設定 → 內容更新」調整通知範圍、收錄時間範圍與自動更新週期。

## 主要功能

- **發現與收藏**：用海報網格瀏覽近期更新，依訂閱帳號或未讀狀態篩選。收藏作品後，後續收錄的更新也會顯示在該作品下。
- **作品詳細資料**：同一作品的多個來源可以合併。詳細資料按發文時間列出來源、集數及資源連結，也可以開啟原微博。比對成功後也會顯示評分、地區、作品類型和題材。
- **訂閱管理**：使用微博主頁連結或 UID 新增帳號，也支援匯入範例訂閱，以及透過 JSON 檔案匯入或匯出訂閱清單。
- **背景更新與提醒**：支援手動與定期更新。關閉主視窗後，PeeKO 會隱藏 Dock 圖示並繼續檢查更新。選單列圖示會顯示未讀數量，點選即可重新開啟視窗。系統通知可選擇通知所有作品、僅通知收藏作品，或關閉。
- **搜尋與 AI**：可以直接搜尋片名。綁定 DeepSeek API Key 後，可用「懸疑韓劇」等自然語言搜尋已收錄作品。開啟詳細資料時，PeeKO 也會嘗試比對豆瓣評分並整理簡介。詳細資料也支援比對 IMDb 評分。訂閱和一般搜尋無需綁定 DeepSeek。
- **顯示設定**：支援简体中文、繁體中文、English 及跟隨系統語言。主題可選淺色、深色或跟隨系統，發現與收藏共用卡片尺寸和標籤顯示設定。

## 本機開發

專案使用 Tauri 2、Rust 和 Vite。開發需要 Node.js 22 或更新版本、Rust 穩定版和 Xcode Command Line Tools。

```bash
npm ci
npm run desktop:dev
```

| 指令 | 用途 |
| --- | --- |
| `npm test` | 執行前端測試 |
| `cargo test --manifest-path src-tauri/Cargo.toml` | 執行 Rust 測試 |
| `npm run perf` | 執行算繪效能檢查 |
| `npm run desktop:build -- --bundles app` | 建置 macOS 應用程式套件 |
| `npm run desktop:build -- --bundles dmg` | 建置拖曳安裝用的 DMG |

建置產物位於 `src-tauri/target/release/bundle/`。更多程式碼結構說明請見[前端結構文件](docs/frontend-structure.md)。
