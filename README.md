# Antigravity 台灣繁體中文介面與用量分析擴充（agy-zh-tw）

專為 Windows 版 Google Antigravity 打造的**零依賴**台灣繁體中文（`zh-TW`）介面修補與本機 Token 用量分析工具。直接修補 Antigravity 的 `app.asar`，不需安裝任何額外執行環境即可使用。

---

## 功能特色

- **台灣繁體中文介面（完整 Settings 覆蓋）**：
  - 涵蓋應用程式頂部選單（`dist/menu.js`）與前端 DOM / Shadow DOM 即時翻譯，內建 **1,043 筆精確詞彙**與 **62 條正規表達式規則**，深入覆蓋 Antigravity **Settings（設定）** 各分頁標題、選項標籤、狀態徽章與說明文字。
  - 支援智慧正規化比對（合併多餘空白、不分大小寫回退、自動處理結尾標點如 `:` / `...` / `.`），並保留 `/` 斜線指令名稱（如 `/btw`、`plan`、`compact` 等，僅翻譯後方說明），同時自動略過程式碼區塊、Monaco 編輯器、終端機、輸入框與 AI 對話訊息內容，避免誤譯技術內容。
- **側邊欄獨立「用量分析」按鈕**：自動偵測側邊欄垂直列容器，在 **Plugins（外掛程式）** 下方建立獨立滿版列（`#agy-zh-usage-nav-row`）並取樣原生視覺樣式，確保不與 Plugins 擠在同一列或被壓縮截斷，點擊即可開啟儀表板。
- **輸入框流光邊框（5 種可選樣式）**：
  - 當代理程式正在生成回答／處理任務時，對話輸入框外緣會自動呈現 GPU 加速的流光動畫；閒置時零額外消耗。
  - 可於「用量分析 → ⚙ 工具 ▾」內即時切換 **全框極光 / 極簡呼吸 / 雙軌細光 / 冰藍掃描 / 霓虹彩光** 並預覽 5 秒，或隨時開關。
- **實用快速鍵**：
  - `Ctrl+Shift+U`：開啟 / 關閉「用量分析」儀表板（按 `Esc` 亦可關閉）
  - `Ctrl+Shift+L`：即時切換繁體中文 / 英文原始介面（偏好設定自動記憶於本機）
- **本機資料不外傳**：完全離線運作，僅由本機主程序讀取 `%USERPROFILE%\.gemini\antigravity\brain\<conversation-id>\.system_generated\logs\transcript.jsonl` 進行統計，不會上傳或傳送任何對話與用量資料至外部網路。

---

## 環境需求與安裝方式

### 環境需求
- **作業系統**：Windows（使用系統內建 PowerShell 5.1 與 .NET Framework）
- **零外部依賴**：**無需安裝 Node.js、Python 或任何第三方套件**
- **目標路徑**：預設為 `%LOCALAPPDATA%\Programs\Antigravity\resources\app.asar`

### 安裝步驟
1. **先完全關閉 Antigravity**（請確認工作列與背景處理程序皆已結束，避免 `app.asar` 檔案鎖定；安裝腳本亦會自動檢查並阻擋未關閉的處理程序）。
2. 雙擊專案根目錄的 **`install.bat`**（或在 PowerShell 執行 `.\scripts\patch.ps1 -Action install`）。
3. 首次安裝時，腳本會自動將官方原始檔案備份為 `app.asar.bak`，接著寫入繁體中文模組與選單修補。
4. 視窗顯示 `[OK] Successfully patched ...` 後按任意鍵關閉，重新啟動 Antigravity 即可生效。

---

## 檢查狀態與一鍵還原

### 一鍵還原官方原版
1. **完全關閉 Antigravity**。
2. 雙擊執行 **`restore.bat`**，腳本會自動將 `app.asar.bak` 還原為 `app.asar`。

### 檢查目前修補狀態
可於 PowerShell 執行以下命令檢視 `app.asar` 版本、修補狀態與備份是否存在：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File ".\scripts\patch.ps1" -Action status
```

---

## 用量分析面板功能

按下 `Ctrl+Shift+U` 或點擊側邊欄「用量分析」即可開啟儀表板（自動適應深色 / 淺色主題），提供以下功能：

- **非同步增量快取（`usage-cache.json`）**：主程序採用 `fs.promises` 非同步讀寫，並為每個對話記錄 `mtimeMs + size` 指紋快取；舊對話未異動時直接跳過重讀，長期累積大量對話依然能瞬開不卡頓。
- **精簡頂部工具列**：採分段膠囊篩選（**今天 / 7 天 / 30 天 / 全部**）、**↻ 重新整理**、**🌐 繁中/EN 切換**與收納於 **⚙ 工具 ▾** 下拉選單的進階功能。
- **核心摘要 KPI**：顯示主要對話數 / 用戶訊息數、總 Token 用量（含模型與工具呼叫次數）、輸入 / 快取讀取 Token 與快取命中率（%），以及輸出 Token 數。
- **近 12 週活動熱力圖（Activity Heatmap）**：呈現最近 84 天（12 週 × 7 天）的每日活躍密度與 5 階用量強度，滑鼠懸停可查看當日總 Token 與模型呼叫次數。
- **每日 Token 趨勢圖**：以堆疊長條圖呈現最近最多 21 天的每日用量，區分輸入、快取讀取與輸出比例，滑鼠懸停可查看當日明細。
- **模型用量分佈與常用工具 Top 12**：依總 Token 消耗排序各模型使用佔比，並統計最常呼叫的前 12 項工具。
- **近期對話用量明細（僅主要對話，前 25 筆）**：自動識別並排除蜂群 Worker（`swarm/members.json`）與子代理（`subagents/`），只列出你的主要對話摘要、模型、回合數與 Token 數據（總 Token 指標仍計入完整消耗）。
- **⚙ 工具 ▾ 選單功能**：
  - **熱重載字典**：免重啟 Antigravity，即時重新載入內建字典與本機自訂字典並刷新畫面翻譯。
  - **掃描畫面未翻譯**：立即重新掃描當前畫面（最長擷取 220 字元內的設定說明或標籤），更新數量並自動同步寫入專案根目錄的 `untranslated.json`。
  - **匯出未翻譯詞彙**：顯示目前偵測到的未翻譯詞條數量，點擊可另行下載 `agy-untranslated-strings.json`。
  - **匯出用量 JSON**：將目前時間範圍的完整統計（含 `heatmap`）匯出為 `agy-usage-<range>.json`。
  - **流光樣式 / ✨ 預覽目前流光 / 輸入框流光邊框**：一鍵切換 5 種光效樣式並預覽 5 秒，或開關輸入框流光效果。

---

## 自訂與擴充翻譯字典（支援免重啟熱重載）

### 方式一：AI 自動讀寫雙向同步（推薦，免匯出 / 免重啟）
主程序會自動把畫面上偵測到的未翻譯詞彙同步至專案根目錄的 **`untranslated.json`**，並持續監聽 **`custom-zh-tw.json`**（以及 `%USERPROFILE%\.gemini\antigravity\agy-zh-custom.json`）的變更（**UTF-8 無 BOM** 編碼），優先權高於內建字典：

```text
%USERPROFILE%\.gemini\antigravity\scratch\agy-zh-tw\untranslated.json  （自動收集未翻譯詞彙）
%USERPROFILE%\.gemini\antigravity\scratch\agy-zh-tw\custom-zh-tw.json  （自訂熱重載字典，AI 或你可直接寫入）
```

1. 在 Antigravity 逛過你想翻譯的頁面（例如 Settings 各分頁），系統會在背景自動（約 2.5 秒防抖）把未翻譯字串寫入 `untranslated.json`；也可以在「用量分析」面板點 **「掃描畫面未翻譯」** 立即同步。
2. 直接跟 AI 說：**「幫我讀取 `untranslated.json` 並翻譯寫入 `custom-zh-tw.json`」**。
3. `custom-zh-tw.json` 一旦存檔，主程序偵測到變更會**自動推播並即時重載畫面翻譯**，不需任何點擊也不用重啟 Antigravity（也可以手動點面板上的 **「熱重載字典」**）。
   ```json
   {
     "exact": {
       "Some Untranslated Setting": "某個未翻譯的設定"
     },
     "regex": [
       { "pattern": "^(\\d+)\\s+items?$", "flags": "i", "replace": "$1 個項目" }
     ]
   }
   ```
   - `exact` 會自動進行不分大小寫覆寫，**請勿放入僅大小寫不同的重複鍵名**。
   - `regex` 中的自訂規則會優先於內建規則套用；`menu` 頂部原生選單詞彙修改後需重新執行 `install.bat` 並重啟生效。

### 方式二：直接修改內建字典並重新套用
若想永久納入打包字典，可編輯專案內的 **`src/agy-zh/zh-tw.json`**（包含 `"exact"`、`"regex"`、`"menu"` 三個區塊，需保持 **UTF-8 無 BOM** 且無大小寫重複鍵名），關閉 Antigravity 後**重新執行 `install.bat`** 即可（重複執行為冪等操作，不會損壞檔案，亦會保留原有的 `.bak` 備份）。

---

## 官方自動更新後的處理方式

當 Antigravity 執行官方自動更新後，新版官方 `app.asar` 會覆蓋先前的修補內容：

1. 完全關閉更新後的 Antigravity。
2. **再次雙擊執行 `install.bat`**。
3. 腳本會檢查 `app.asar` 內是否已存在修補模組；當偵測到目前為未修補的新版官方 `app.asar` 時，會**自動用新版更新 `app.asar.bak` 備份**，再重新套用繁體中文與用量分析修補，避免還原時誤回舊版程式（你的 `agy-zh-custom.json` 位於使用者目錄下，不受官方更新影響）。

---

## 專案結構

```text
agy-zh-tw/
├── install.bat              # 一鍵安裝 / 重新套用修補（雙擊執行）
├── restore.bat              # 一鍵還原官方 app.asar（雙擊執行）
├── scripts/
│   └── patch.ps1            # 零依賴 PowerShell + C# ASAR 讀寫與修補腳本
└── src/agy-zh/
    ├── zh-tw.json           # 台灣繁體中文翻譯字典（exact / regex / menu）
    ├── bootstrap.js         # 渲染程序入口與快速鍵註冊
    ├── composer-enhance.js  # 對話輸入框 5 種流光邊框效果
    ├── dom-translator.js    # DOM / Shadow DOM 即時翻譯與熱重載引擎
    ├── usage-ipc.js         # 主程序 IPC（本機用量、84 天熱力圖與字典合併）
    └── usage-panel.js       # 側邊欄獨立列按鈕注入與用量分析儀表板 UI
```
