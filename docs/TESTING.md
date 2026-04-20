# TESTING.md

## 測試架構

- **框架**：Vitest 2.x
- **HTTP 測試**：supertest 7.x（直接呼叫 Express app，無需啟動伺服器）
- **資料庫**：SQLite 記憶體模式（`:memory:`），每次執行測試從零建立
- **執行模式**：循序（Sequential），不可並行

---

## 測試檔案

| 檔案 | 涵蓋功能 | 測試案例數（約） |
|------|----------|-----------------|
| `tests/auth.test.js` | 註冊、登入、取得個人資料 | 6 |
| `tests/products.test.js` | 商品列表分頁、商品詳情 | 4 |
| `tests/cart.test.js` | 購物車 CRUD（Session 模式 + JWT 模式） | 6 |
| `tests/orders.test.js` | 建立訂單、查詢訂單、模擬付款 | 7 |
| `tests/adminProducts.test.js` | 後台商品 CRUD、權限檢查 | 7 |
| `tests/adminOrders.test.js` | 後台訂單列表篩選、詳情、權限檢查 | 5 |
| `tests/setup.js` | 輔助函式（非測試案例） | — |

---

## 執行順序與依賴關係

測試必須按照以下順序執行（`vitest.config.js` 的 `sequence.files` 強制設定）：

```
auth.test.js
  └── 建立普通使用者（供後續測試引用）
products.test.js
  └── 讀取種子商品（無寫入）
cart.test.js
  └── 需要有效的 Session ID 或 JWT Token
      └── 需要種子商品存在（productId）
orders.test.js
  └── 需要 JWT Token（來自 auth.test.js 建立的使用者）
      └── 需要種子商品（建立訂單 → 扣庫存）
      └── 會消耗庫存！影響後續測試的庫存數量
adminProducts.test.js
  └── 需要 admin JWT Token（getAdminToken()）
      └── 會新增、修改、刪除商品
adminOrders.test.js
  └── 需要 admin JWT Token
      └── 依賴 orders.test.js 建立的訂單
```

> **重要**：`orders.test.js` 建立訂單時會**真正扣除庫存**，若 `adminProducts.test.js` 的商品刪除測試先跑，可能導致 `orders.test.js` 庫存不足失敗。切勿更改執行順序。

---

## 輔助函式（tests/setup.js）

### `getAdminToken()`

```javascript
async function getAdminToken()
// 用途：以預設管理員帳號登入並取得 JWT Token
// 帳號：process.env.ADMIN_EMAIL || 'admin@hexschool.com'
// 密碼：process.env.ADMIN_PASSWORD || '12345678'
// 回傳：string（JWT Token）
// 用於：所有需要 admin 的測試（adminProducts、adminOrders）
```

### `registerUser(overrides)`

```javascript
async function registerUser(overrides = {})
// 用途：快速建立一個測試用一般使用者
// 預設值：{ email: 'test@example.com', password: 'password123', name: '測試用戶' }
// overrides：可覆蓋任一欄位（例如指定特定 email 避免衝突）
// 回傳：{ token: string, user: { id, email, name, role } }
// 注意：每個測試檔案若需要獨立使用者，應使用不同 email
```

---

## 撰寫新測試的步驟

### 1. 建立測試檔案

```javascript
// tests/newFeature.test.js
import request from 'supertest';
import app from '../app.js';
import { getAdminToken, registerUser } from './setup.js';

describe('新功能', () => {
  let token;
  let adminToken;

  beforeAll(async () => {
    const { token: t } = await registerUser({ email: 'newfeature@test.com' });
    token = t;
    adminToken = await getAdminToken();
  });

  it('應該成功執行某操作', async () => {
    const res = await request(app)
      .post('/api/new-feature')
      .set('Authorization', `Bearer ${token}`)
      .send({ key: 'value' });

    expect(res.status).toBe(200);
    expect(res.body.error).toBeNull();
    expect(res.body.data).toBeDefined();
  });
});
```

### 2. 將測試檔加入執行順序

編輯 `vitest.config.js`，在 `sequence.files` 陣列末尾加入新檔案：

```javascript
sequence: {
  files: [
    'tests/auth.test.js',
    'tests/products.test.js',
    'tests/cart.test.js',
    'tests/orders.test.js',
    'tests/adminProducts.test.js',
    'tests/adminOrders.test.js',
    'tests/newFeature.test.js',  // 加在這裡
  ]
}
```

### 3. 常用斷言模式

**測試成功回應：**
```javascript
expect(res.status).toBe(200);
expect(res.body.error).toBeNull();
expect(res.body.data).toBeDefined();
expect(res.body.message).toBe('成功');
```

**測試錯誤回應：**
```javascript
expect(res.status).toBe(400);
expect(res.body.error).toBe('VALIDATION_ERROR');
expect(res.body.data).toBeNull();
```

**測試 Session 模式（購物車）：**
```javascript
const sessionId = 'test-session-' + Date.now();

const res = await request(app)
  .post('/api/cart')
  .set('X-Session-Id', sessionId)
  .send({ productId: 'some-product-id', quantity: 1 });
```

**取得商品 ID（測試用）：**
```javascript
const productsRes = await request(app).get('/api/products');
const productId = productsRes.body.data.products[0].id;
```

---

## 執行測試

```bash
# 執行所有測試
npm test

# 執行單一測試檔
npx vitest run tests/auth.test.js

# 監看模式（開發時使用）
npx vitest tests/auth.test.js --watch

# 顯示詳細輸出
npx vitest run --reporter=verbose
```

---

## 常見陷阱

### 1. 資料庫狀態污染

測試共享同一個記憶體資料庫實例（在 `database.js` 模組載入時建立）。若某個測試修改了種子資料（例如扣除庫存），後續測試會看到被修改後的狀態。

- **解法**：需要特定庫存數量的測試，應先查詢當前庫存後再計算，而非假設庫存為種子值。

### 2. Email 衝突

`registerUser()` 預設使用 `test@example.com`，若多個 `describe` 區塊各自呼叫 `registerUser()` 且未指定不同 email，第二次呼叫會因 `UNIQUE` 約束失敗。

- **解法**：每個需要獨立使用者的 describe 區塊，傳入不同 email：
  ```javascript
  await registerUser({ email: 'cart-test@example.com' });
  ```

### 3. 商品 ID 硬編碼

種子商品的 UUID 每次執行測試都相同（寫死在 `database.js`），但若之後有人修改種子資料，硬編碼的 ID 會失效。

- **解法**：透過 GET /api/products 動態取得商品 ID，而非硬編碼。

### 4. 測試執行順序相依

`adminOrders.test.js` 依賴 `orders.test.js` 建立的訂單存在。若單獨執行 `adminOrders.test.js`，資料庫中可能沒有訂單，導致某些測試失敗。

- **解法**：若需單獨測試後台訂單，在 `beforeAll` 中手動建立測試訂單（加入購物車 → 建立訂單流程）。

### 5. `fileParallelism: false` 不能拿掉

測試使用單一共享資料庫實例，並行執行會導致 race condition。這個設定是必要的，不可移除。
