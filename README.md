# 放大IG、FB、Threads、Messenger與X照片與影片

一個 Chrome 擴充功能，讓你在 Instagram、Facebook、Threads、X（Twitter）與 FB Messenger 網頁版透過右鍵選單放大檢視照片與影片，並支援縮放、拖曳、播放控制與下載。

## 功能

- 在 Instagram／Facebook／Threads／X 貼文或 FB Messenger 聊天中的照片或影片上按右鍵，點擊「放大檢視照片／影片」即可開啟全螢幕放大檢視
- 滑鼠滾輪縮放（1x ~ 8x），以游標位置為中心，底部即時顯示縮放倍率與角度
- 放大後可按住拖曳平移畫面（拖曳過程以 GPU `translate3d` 平移，避免重複排版）
- 雙擊圖片或影片在 1x 與 2x 之間快速切換，按 `0` 重置視圖，按 `Esc` 關閉
- 影片檢視內建底部懸浮播放控制列，支援播放／暫停（`Space`）、進度條拖曳、快進／倒退 5 秒（單一影片時 `←`／`→`）與靜音切換（`M`）；同時支援直連影片與 MSE (`blob:`) 串流影片
- 支援瀏覽器原生全螢幕檢視（`F` 或右上角／影片控制列全螢幕圖示），全螢幕下圖片與影片自動等比例滿版顯示，滑鼠閒置時自動隱藏控制列與游標，並保留縮放、平移、旋轉與多媒體切換功能
- 支援旋轉 90°（`R`）、一鍵複製圖片或影片目前畫面到剪貼簿（`C` / `Ctrl+C`）與直接下載（`D`，直連影片下載影片檔，MSE 串流影片擷取並下載目前畫面），並附操作狀態與 Toast 提示
- 載入大圖或影片時顯示載入指示器，若高解析度網址載入失敗會自動退回原圖網址
- 多張照片或照片／影片混合貼文可在放大檢視中以左右按鈕或方向鍵切換，並自動預載前後張圖片
- 開啟時自動載入 IG 輪播中尚未顯示的項目（第 3 張以後）
- 自動從 `srcset` 挑選解析度最高的圖片來源（X 圖片會自動升級為 `name=orig` 原始解析度），下載時會依實際 MIME 類型校正副檔名

## 安裝方式

1. 下載或 clone 此專案到本機。
2. 開啟 Chrome，前往 `chrome://extensions/`。
3. 開啟右上角的「開發人員模式」。
4. 點擊「載入未封裝項目」，選擇此專案資料夾。
5. 前往 [instagram.com](https://www.instagram.com/)、[facebook.com](https://www.facebook.com/)、[threads.com](https://www.threads.com/)、[x.com](https://x.com/) 或 [messenger.com](https://www.messenger.com/)，重新整理頁面即生效。

## 使用說明

| 操作 | 說明 |
| --- | --- |
| 在照片／影片上按右鍵 →「放大檢視照片／影片」 | 開啟放大檢視（Instagram／Facebook／Threads／X 貼文／Messenger 聊天） |
| 滑鼠滾輪 | 放大／縮小 |
| 放大後拖曳 | 平移畫面 |
| 雙擊畫面 | 在 1x 與 2x 縮放間切換 |
| `+` / `-` / `0` | 放大／縮小／重置視圖 |
| `R` 或右上角旋轉圖示 | 順時針旋轉 90° |
| `F` 或右上角／影片控制列全螢幕圖示 | 切換瀏覽器全螢幕模式 |
| `C` / `Ctrl+C` 或右上角複製圖示 | 複製目前圖片（或影片目前畫面）到剪貼簿 |
| `D` 或右上角下載圖示 | 下載目前圖片／影片（MSE 串流影片為下載目前畫面） |
| `Space` | 影片播放／暫停 |
| `M` | 影片靜音／取消靜音 |
| `Esc` 或點擊背景 | 退出全螢幕（全螢幕時）或關閉檢視 |
| 左右按鈕／`←`、`→` | 切換多媒體項目（單一影片時為倒退／快進 5 秒） |

Instagram 支援一般貼文頁（`/p/`、`/reel/`、`/tv/`）以及動態牆上以對話框開啟的貼文；Facebook 支援動態牆、貼文、相片檢視頁與留言中的照片（含同貼文多張圖片，並自動排除留言區圖片干擾）；Threads 與 X（Twitter）支援動態牆與貼文頁中的照片（含同貼文多張圖片）；Messenger（含 `facebook.com/messages`）支援聊天室內的照片，透過右鍵選單開啟時會以單張檢視顯示。

## 專案結構

```
.
├── manifest.json        # 擴充功能設定（Manifest V3）
├── icons/               # 擴充功能圖示（16 / 48 / 128 px）
└── src/
    ├── platform.js      # 各平台圖片偵測、高解析度網址挑選與輪播自動展開邏輯
    ├── viewer.js        # Shadow DOM 檢視器 UI、縮放、平移、旋轉、預載、複製與下載互動
    ├── content.js       # 內容腳本入口，記錄右鍵目標並串接平台偵測與檢視器
    └── background.js    # Service Worker，負責右鍵選單、跨來源圖片讀取與實際下載
```

## 運作原理

- `background.js` 會在安裝或啟動時註冊右鍵選單項目「放大檢視照片」（僅限 Instagram／Facebook／Threads／X／Messenger 頁面），點擊後透過 `chrome.tabs.sendMessage` 通知對應分頁的 `content.js`。
- `content.js` 以 `document_idle` 注入頁面，在 `contextmenu` 事件中記錄右鍵目標與座標；收到開啟指令後透過 `platform.js` 找出對應圖片，再交由 `viewer.js` 開啟 Shadow DOM 覆蓋層，避免樣式與頁面互相干擾。
- 覆蓋層使用 `transform` 實作縮放、平移與旋轉，並限制平移範圍避免圖片被拖出畫面。
- 複製與下載時，`viewer.js` 透過 `chrome.runtime.sendMessage` 通知 `background.js`。
- `background.js` 先嘗試以 `fetch`（帶入登入 Cookie）取得圖片並轉為 data URL 後下載；若失敗則改為直接以圖片網址下載。

## 權限說明

| 權限 | 用途 |
| --- | --- |
| `downloads` | 儲存圖片至本機 |
| `contextMenus` | 在指定網站新增「放大檢視照片」右鍵選單項目 |
| `https://www.instagram.com/*` | 在 Instagram 頁面注入內容腳本 |
| `https://www.facebook.com/*`、`https://web.facebook.com/*` | 在 Facebook 頁面注入內容腳本 |
| `https://www.threads.com/*`、`https://www.threads.net/*` | 在 Threads 頁面注入內容腳本 |
| `https://x.com/*`、`https://twitter.com/*` | 在 X（Twitter）頁面注入內容腳本 |
| `https://www.messenger.com/*` | 在 Messenger 頁面注入內容腳本 |
| `https://*.cdninstagram.com/*`、`https://*.fbcdn.net/*`、`https://*.twimg.com/*` | 讀取 Instagram／Facebook／Threads／X／Messenger 圖片資源 |

## 注意事項

- 支援 Instagram、Facebook、Threads、X（Twitter）與 FB Messenger 網頁版。
- Instagram／Facebook／Threads／X／Messenger 若調整頁面結構，可能影響圖片偵測，需更新 `src/platform.js` 中的選擇邏輯。
- Messenger 聊天室中的圖片以單張檢視開啟，暫不支援同一則訊息的多圖輪播。
- 請尊重圖片著作權，下載內容僅供個人使用。

## 版本

目前版本：`1.5.0`

## 授權

本專案採用 [MIT License](LICENSE)。
