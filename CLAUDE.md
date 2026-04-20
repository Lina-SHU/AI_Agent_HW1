# CLAUDE.md

本文件提供 Claude Code (claude.ai/code) 在此專案中工作時所需的指引。

## 常用指令

```bash
# 啟動正式環境伺服器（會先建置 CSS）
npm start

# 開發模式（分兩個終端機執行）
npm run dev:server   # 啟動 Express 伺服器，監聽 port 3001
npm run dev:css      # 監看並即時重新編譯 Tailwind CSS

# 建置 CSS（壓縮版）
npm run css:build

# 執行所有測試
npm test

# 產生 OpenAPI/Swagger 文件
npm run openapi
```

Vitest 支援指定單一測試檔執行：
```bash
npx vitest run tests/auth.test.js
```

## 架構說明

**技術棧**：Express.js + EJS（SSR）+ Vanilla JS + Tailwind CSS + SQLite（better-sqlite3）

**驗證機制**：雙模式驗證 — API 請求使用 `Authorization` 標頭傳遞 JWT Bearer Token；訪客購物車流程則透過 `x-session-id` 標頭傳遞 Session ID。`authMiddleware.js` 同時處理兩種模式並將使用者資訊掛載至 `req.user`；`adminMiddleware.js` 負責保護管理員專屬路由。

**資料庫**：單一 SQLite 檔案，由 `database.js` 管理。伺服器啟動時自動初始化並植入種子資料。測試環境使用記憶體資料庫，每次執行前重置。已啟用 WAL 模式與外鍵約束。

**路由配置** — 全部掛載於 `/api/` 之下：
- `authRoutes` → `/api/auth/*`
- `productRoutes` → `/api/products/*`
- `cartRoutes` → `/api/cart/*`
- `orderRoutes` → `/api/orders/*`
- `adminProductRoutes` → `/api/admin/products/*`
- `adminOrderRoutes` → `/api/admin/orders/*`
- `pageRoutes` → 頁面渲染（無 `/api/` 前綴）

**前端**：EJS 樣板置於 `views/`，有兩個 Layout（`front.ejs`、`admin.ejs`）。各頁面專屬的客戶端 JS 位於 `public/js/pages/`。`public/js/api.js` 是所有頁面共用的 fetch 封裝。`public/css/output.css` 為自動產生的檔案，請編輯 `input.css`，勿直接修改 `output.css`。

## 測試

測試透過 Vitest **循序執行**（非平行），執行順序由 `vitest.config.js` 固定為：auth → products → cart → orders → adminProducts → adminOrders。測試共享同一筆種子資料（8 項花卉商品 + 1 位管理員）。

`tests/setup.js` 提供的輔助工具：
- `getAdminToken()` — 以 `admin@hexschool.com` / `12345678` 登入並取得 Token
- `registerUser(overrides)` — 建立一位新的測試使用者

## 環境變數

必要的 `.env` 設定（範例值請參考 `.env`）：
- `JWT_SECRET` — 必填；缺少此值伺服器將拒絕啟動
- `ADMIN_EMAIL`、`ADMIN_PASSWORD` — 種子管理員帳號
- `BASE_URL`、`FRONTEND_URL`
- `ECPAY_*` — 綠界金流設定（僅限測試環境）

## API 文件

路由檔案中以 `@openapi` JSDoc 註解描述各端點。執行 `npm run openapi` 可從這些註解重新產生 OpenAPI 規格檔。伺服器啟動後可於 `/api-docs` 瀏覽 Swagger UI。
