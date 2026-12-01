# 放大IG、Threads與Messenger照片

一個 Chrome 擴充功能，讓你在 Instagram、Threads 網頁版與 FB Messenger 網頁版點擊照片即可放大檢視，並支援縮放、拖曳與下載。

## 功能

- 點擊 Instagram／Threads 貼文或 FB Messenger 聊天中的照片即可開啟全螢幕放大檢視
- 滑鼠滾輪縮放（1x ~ 8x），以游標位置為中心
- 放大後可按住拖曳平移畫面
- 雙擊圖片或按 `Esc` 重置／關閉
- 點擊背景或右上角按鈕關閉
- 多張照片貼文可在放大檢視中以左右按鈕或方向鍵切換
- 開啟時自動載入 IG 輪播中尚未顯示的照片（第 3 張以後）
- 右上角下載按鈕，直接儲存目前檢視的高解析度圖片
- 自動從 `srcset` 挑選解析度最高的圖片來源

## 安裝方式

1. 下載或 clone 此專案到本機。
2. 開啟 Chrome，前往 `chrome://extensions/`。
3. 開啟右上角的「開發人員模式」。
4. 點擊「載入未封裝項目」，選擇此專案資料夾。
5. 前往 [instagram.com](https://www.instagram.com/)、[threads.com](https://www.threads.com/) 或 [messenger.com](https://www.messenger.com/)，重新整理頁面即生效。

## 使用說明

| 操作 | 說明 |
| --- | --- |
| 點擊照片 | 開啟放大檢視（Instagram／Threads 貼文／Messenger 聊天） |
| 滑鼠滾輪 | 放大／縮小 |
| 放大後拖曳 | 平移畫面 |
| 雙擊圖片 | 重置縮放與位置 |
| `Esc` | 關閉檢視 |
| 點擊背景 | 關閉檢視 |
| 左右按鈕／`←`、`→` | 切換多張照片 |
| 右上角下載圖示 | 下載目前圖片 |

Instagram 支援一般貼文頁（`/p/`、`/reel/`、`/tv/`）以及動態牆上以對話框開啟的貼文；Threads 支援動態牆與貼文頁中的照片（含同貼文多張圖片）；Messenger 支援聊天室內的照片，點擊時會以單張檢視開啟。

## 專案結構

```
.
├── manifest.json        # 擴充功能設定（Manifest V3）
├── icons/               # 擴充功能圖示（16 / 48 / 128 px）
└── src/
    ├── content.js       # 注入 Instagram／Threads／Messenger 頁面，處理點擊、縮放、拖曳與下載請求
    └── background.js    # Service Worker，負責實際下載圖片
```

## 運作原理

- `content.js` 以 `document_idle` 注入 Instagram／Threads／Messenger 頁面，監聽點擊事件，找出被點擊的圖片並開啟 Shadow DOM 覆蓋層，避免樣式與頁面互相干擾。
- 覆蓋層使用 `transform` 實作縮放與平移，並限制平移範圍避免圖片被拖出畫面。
- 下載時，`content.js` 透過 `chrome.runtime.sendMessage` 通知 `background.js`。
- `background.js` 先嘗試以 `fetch`（帶入登入 Cookie）取得圖片並轉為 data URL 後下載；若失敗則改為直接以圖片網址下載。

## 權限說明

| 權限 | 用途 |
| --- | --- |
| `downloads` | 儲存圖片至本機 |
| `https://www.instagram.com/*` | 在 Instagram 頁面注入內容腳本 |
| `https://www.threads.com/*`、`https://www.threads.net/*` | 在 Threads 頁面注入內容腳本 |
| `https://www.messenger.com/*` | 在 Messenger 頁面注入內容腳本 |
| `https://*.cdninstagram.com/*`、`https://*.fbcdn.net/*` | 讀取 Instagram／Threads／Messenger 圖片資源 |

## 注意事項

- 支援 Instagram、Threads 與 FB Messenger 網頁版。
- Instagram／Threads／Messenger 若調整頁面結構，可能影響圖片偵測，需更新 `src/content.js` 中的選擇邏輯。
- Messenger 聊天室中的圖片以單張檢視開啟，暫不支援同一則訊息的多圖輪播。
- 請尊重圖片著作權，下載內容僅供個人使用。

## 版本

目前版本：`1.2.0`

## 授權

本專案採用 [MIT License](LICENSE)。
