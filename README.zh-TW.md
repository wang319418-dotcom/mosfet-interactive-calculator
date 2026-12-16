# MOSFET 互動計算工具

[English](README.md) | [繁體中文](README.zh-TW.md)

**互動式半導體元件分析工具**

一個用長通道平方律（square-law）模型分析 MOSFET 直流特性的互動式網頁工具。
輸入元件參數與偏壓，即可得到工作點、工作區域、小訊號參數，以及即時繪製的
轉移特性（ID–VGS）與輸出特性（ID–VDS）曲線。另外還包含 **BJT 模式**
（NPN/PNP），有自己的計算器、曲線與動畫符號——在頁面頂部切換元件即可。

專為大學與研究所半導體元件課程設計。所有計算都在瀏覽器執行，
不需要後端、資料庫或 API。

## 功能

- **NMOS 與 PMOS** 支援，符號慣例一致且有完整說明
- **參數設定**：臨界電壓（VTH/VTP）、跨導參數 Kn/Kp（可用 A/V² 或 mA/V² 輸入）、
  通道寬度 W 與長度 L（µm，參考用）、VGS、VDS、通道長度調變 λ（V⁻¹）
- **互動式元件視覺化**：儀表板頂部的直立式動畫 MOSFET 電路符號（Gate 在左、Drain 在上、Source 在下，與 BJT 符號一致）——反轉通道隨過驅動
  電壓發光，飽和區在汲極端夾斷（pinch-off），截止區通道消失；電流粒子
  NMOS 由汲極流向源極、PMOS 由源極流向汲極，速度/亮度依 log ID 縮放。
  VGS/VDS 滑桿即時驅動（尊重 `prefers-reduced-motion`）
- **工作點計算器**：汲極電流 ID、過驅動電壓 VOV、工作區域
  （截止 / 線性 / 飽和）與判斷條件、跨導 gm、小訊號輸出電阻 ro，
  以及完整的逐步計算過程
- **轉移特性（ID–VGS）**：可設定掃描起點/終點/步距、固定 VDS 控制、
  VTH 參考線、工作點標記、hover 提示
- **輸出特性（ID–VDS）**：多組 VGS 曲線（可新增/刪除）、
  線性/飽和邊界軌跡（VDS = VOV）、工作點標記、可調掃描範圍、hover 提示
- **BJT 計算器**（頂部元件切換）：NPN/PNP，可用 IB 或 VBE 驅動，參數包含
  β、IS、Early 電壓 VA、VCE、溫度（VT = kT/q）；計算 IC / IB / IE、
  工作區域（截止 / 主動 / 飽和）、gm = IC/VT、ro = VA/IC、rπ = β/gm，
  附逐步計算過程；多組 IB 的 IC–VCE 輸出曲線、IC–VBE 轉移曲線、公式區，
  以及 IC/IB 粒子流依 log 電流縮放的動畫 BJT 符號
- **公式與學習區**：各區域方程式與物理意義
- **其他**：深色/淺色模式、響應式版面、預設範例、恢復預設、
  曲線數據 CSV 匯出、圖表 PNG 匯出、計算歷史、輸入驗證（不產生 NaN/Infinity）
- **單元測試**（Vitest）：涵蓋公式、區域邊界、PMOS/PNP 符號慣例、
  λ = 0 理想模型、單位換算與視覺化映射

## 計算模型

長通道平方律模型。NMOS 定義：

- `Kn = μn·Cox·(W/L)` [A/V²] — **W/L 已包含在 Kn 裡**，所以 UI 中的 W、L
  僅供參考，絕不會再乘第二次。要模擬幾何變化，請依 W/L 比例縮放 Kn。
- `VOV = VGS − VTH`（過驅動電壓）

| 區域 | 條件 | 汲極電流 |
| --- | --- | --- |
| 截止（Cutoff） | `VGS ≤ VTH` | `ID = 0` |
| 線性（Linear / Triode） | `0 ≤ VDS < VOV` | `ID = Kn·[VOV·VDS − VDS²/2]` |
| 飽和（Saturation） | `VDS ≥ VOV` | `ID = (Kn/2)·VOV²·(1 + λ·VDS)` |

通道長度調變 λ 只套用在飽和區。`λ = 0` 時模型恰好回到理想平方律模型。

小訊號參數：

- 飽和區：`gm = Kn·VOV·(1 + λ·VDS)`，`ro = 1/(λ·ID,ideal)`，其中
  `ID,ideal = (Kn/2)·VOV²`（等價於 `ro = (1 + λ·VDS)/(λ·ID)`）；
  `λ = 0` 時 `ro = ∞`。
- 線性區：`gm = Kn·VDS`。
- 截止區：`gm = 0`，ro 不適用。

### PMOS 符號慣例

UI 接受有號的端點電壓（PMOS 正常工作時 VGS、VDS 為負），內部轉換為大小：

- `VSG = −VGS`、`VSD = −VDS`、臨界電壓大小 `|VTP|`
- `Kp = μp·Cox·(W/L)`
- 同樣的三個區域方程式，以 (VSG, VSD, |VTP|, Kp) 取代 (VGS, VDS, VTH, Kn)
- ID 以正值大小呈現，方向為源極流向汲極
- PMOS 圖表繪製大小軸 VSG / VSD

反向汲極偏壓（NMOS 的 VDS < 0、PMOS 的 VSD < 0）不在此一階模型範圍內，
會回傳 ID = 0 並顯示警告。

### BJT 模型

一階教學模型，採大小慣例（PNP：VEB = −VBE、VEC = −VCE；電流皆為正值大小）。
VT = kT/q，300 K 時約 25.85 mV。

| 區域 | 條件 | 集極電流 |
| --- | --- | --- |
| 截止（Cutoff） | IB ≤ 0（或 VBE ≤ 0） | `IC = 0` |
| 主動（Active） | `VCE ≥ VCE,sat` | `IC = β·IB·(1 + VCE/VA)` = `IS·exp(VBE/VT)·(1 + VCE/VA)` |
| 飽和（Saturation） | `VCE < VCE,sat ≈ 0.2 V` | `IC < β·IB`，以 `β·IB·(VCE/VCE,sat)` 近似 |

小訊號：`gm = IC/VT`、`ro = VA/IC`（VA ≤ 0 表示無 Early 效應，ro = ∞）、
`rπ = β/gm`、`IE = IC + IB`。飽和區採用固定近似 VCE,sat 與其下 IC 線性上升
的教學近似，並非 Ebers–Moll 模型。

## 技術架構

- [React 18](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/)
- [Vite](https://vitejs.dev/) 建置工具
- [Tailwind CSS](https://tailwindcss.com/) 樣式（class-based 深色模式）
- [Recharts](https://recharts.org/) 圖表
- [Lucide](https://lucide.dev/) 圖示
- [Vitest](https://vitest.dev/) 單元測試

## 開始使用

需求：Node.js 18+ 與 npm。

```bash
# 安裝相依套件
npm install

# 啟動開發伺服器（http://localhost:5173）
npm run dev

# 執行單元測試
npm test

# 正式建置到 dist/
npm run build

# 預覽正式建置
npm run preview
```

## 使用方式

1. 在頂部選擇 **MOSFET** 或 **BJT**；MOSFET 再選 **NMOS** / **PMOS**
   （符號會自動翻轉以保持等效工作點），BJT 選 **NPN** / **PNP** 與
   IB / VBE 驅動方式。
2. 編輯元件參數與偏壓——結果、動畫元件與曲線即時更新；也可以直接拖
   VGS/VDS（或 IB/VCE）滑桿。Kn/Kp 可用單位按鈕在 mA/V² 與 A/V² 間切換。
3. 讀取工作區域徽章、ID / VOV / gm / ro（BJT 為 IC / IB / IE / gm / ro / rπ）
   卡片與逐步計算過程。
4. 調整轉移掃描（起點/終點/步距、固定偏壓）與輸出曲線（新增/刪除曲線、
   掃描範圍）。Hover 圖表可看精確數值。
5. 匯出曲線 CSV 或圖表 PNG；把結果存進計算歷史；試試預設範例。

## 部署到 GitHub Pages

此 repo 附有 GitHub Actions workflow（`.github/workflows/deploy.yml`），
會自動建置並部署網站。Vite 設定 `base: './'`，建置結果可在任何 repo 路徑下運作。

1. 把專案推上 GitHub repo。
2. 在 repo 的 **Settings → Pages** 把 **Source** 設為 **GitHub Actions**。
3. Push 到 `main` 分支（或在 **Actions** 分頁手動執行 workflow）。
   網站會發布在 `https://<username>.github.io/<repository>/`。

手動部署：執行 `npm run build`，把 `dist/` 內容發布到任何靜態主機
（或 `gh-pages` 分支）。

## 專案結構

```
├── .github/workflows/deploy.yml   # GitHub Pages 部署
├── public/favicon.svg
├── src/
│   ├── lib/
│   │   ├── mosfet.ts              # MOSFET 平方律核心（純函式，有測試）
│   │   ├── bjt.ts                 # BJT 模型核心（純函式，有測試）
│   │   ├── bjt.test.ts
│   │   ├── mosfet.test.ts         # Vitest 單元測試
│   │   ├── visual.ts              # ID/VOV → 發光與夾斷映射（有測試）
│   │   └── visual.test.ts
│   ├── components/
│   │   ├── MosfetDevice.tsx       # 直立式動畫 MOSFET 電路符號（Gate 在左、Drain 在上、Source 在下，與 BJT 符號一致）（SVG）
│   │   ├── BjtDevice.tsx          # 動畫 BJT 符號（SVG）
│   │   ├── BjtSection.tsx         # BJT 儀表板區塊
│   │   └── ui.tsx                 # 共用卡片/欄位/匯出
│   ├── App.tsx                    # 儀表板 UI、圖表、匯出
│   ├── main.tsx
│   └── index.css                  # Tailwind 入口
├── index.html
├── vite.config.ts                 # base './' 供 GitHub Pages 使用
└── tailwind.config.js
```

## 限制

- 僅一階模型：MOSFET 不含次臨界導通、基體效應、速度飽和、遷移率退化；
  BJT 飽和為固定 VCE,sat 近似（無 Ebers–Moll、基極寬度/基極電阻或崩潰效應）。
  不能取代 SPICE。
- λ 只套用在飽和區（依專案規格）。

## 授權

[MIT](LICENSE)
