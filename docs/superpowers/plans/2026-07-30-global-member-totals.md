# Global Member Totals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 讓所有登入會員看到全體誦經與叩首總數，同時維持個人明細的 RLS 隱私。

**Architecture:** Supabase `SECURITY DEFINER` RPC 在伺服器端彙總所有紀錄，只授權 `authenticated` 執行。React 前端獨立載入並正規化 RPC 結果，不因總數查詢失敗而清除會員可見的明細。

**Tech Stack:** React 19、Vite 8、Supabase JS 2、PostgreSQL、Node.js built-in test runner

## Global Constraints

- 未登入訪客不能取得全體總數。
- 一般會員不能讀取其他會員的逐筆紀錄。
- 現有 `records` RLS 政策保持不變。
- 資料庫遷移必須先於前端部署。
- 不增加新的 npm 套件。

---

### Task 1: RPC 結果正規化

**Files:**
- Create: `src/practiceTotals.js`
- Create: `test/practiceTotals.test.js`
- Modify: `package.json`

**Interfaces:**
- Consumes: Supabase RPC 回傳的陣列或空值。
- Produces: `normalisePracticeTotals(payload): { scripture: number, prostration: number }`。

- [ ] **Step 1: 寫入失敗測試**

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { normalisePracticeTotals } from '../src/practiceTotals.js'

test('normalises bigint strings from the RPC response', () => {
  assert.deepEqual(normalisePracticeTotals([
    { scripture_total: '12', prostration_total: '34' },
  ]), { scripture: 12, prostration: 34 })
})

test('uses zero for empty, null, negative, or invalid values', () => {
  assert.deepEqual(normalisePracticeTotals([]), { scripture: 0, prostration: 0 })
  assert.deepEqual(normalisePracticeTotals([
    { scripture_total: null, prostration_total: 'invalid' },
  ]), { scripture: 0, prostration: 0 })
})
```

- [ ] **Step 2: 驗證測試因模組不存在而失敗**

Run: `npm test`
Expected: FAIL with `ERR_MODULE_NOT_FOUND`.

- [ ] **Step 3: 寫入最小實作並加入測試指令**

```js
const toCount = (value) => {
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number : 0
}

export const normalisePracticeTotals = (payload) => {
  const totals = Array.isArray(payload) ? payload[0] : null
  return {
    scripture: toCount(totals?.scripture_total),
    prostration: toCount(totals?.prostration_total),
  }
}
```

在 `package.json` scripts 加入 `"test": "node --test"`。

- [ ] **Step 4: 驗證測試通過**

Run: `npm test`
Expected: 2 tests pass.

- [ ] **Step 5: 提交**

```powershell
git add package.json src/practiceTotals.js test/practiceTotals.test.js
git commit -m "Test global totals normalisation"
```

### Task 2: 安全的全體彙總 RPC

**Files:**
- Create: `supabase/migrations/20260730_add_global_practice_totals.sql`

**Interfaces:**
- Consumes: `public.records.scripture_count` 與 `prostration_count`。
- Produces: `public.get_global_practice_totals()`，回傳一列 `scripture_total bigint`、`prostration_total bigint`。

- [ ] **Step 1: 寫入遷移**

```sql
create or replace function public.get_global_practice_totals()
returns table (scripture_total bigint, prostration_total bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(sum(records.scripture_count), 0)::bigint,
    coalesce(sum(records.prostration_count), 0)::bigint
  from public.records as records;
$$;

revoke all on function public.get_global_practice_totals() from public;
grant execute on function public.get_global_practice_totals() to authenticated;
```

- [ ] **Step 2: 靜態檢查安全條件**

Run: `rg -n "security definer|set search_path = ''|revoke all|to authenticated" supabase/migrations/20260730_add_global_practice_totals.sql`
Expected: 四項條件全部出現。

- [ ] **Step 3: 提交**

```powershell
git add supabase/migrations/20260730_add_global_practice_totals.sql
git commit -m "Add authenticated global totals RPC"
```

### Task 3: 前端顯示全體總數

**Files:**
- Modify: `src/App.jsx`

**Interfaces:**
- Consumes: `supabase.rpc('get_global_practice_totals')` 與 `normalisePracticeTotals`。
- Produces: 兩張全體累計卡及獨立的總數錯誤提示。

- [ ] **Step 1: 匯入正規化函式並建立狀態**

```js
import { normalisePracticeTotals } from './practiceTotals'

const [globalTotals, setGlobalTotals] = useState({ scripture: 0, prostration: 0 })
```

移除由 `records.reduce` 計算個人總數的 `useMemo`。

- [ ] **Step 2: 在 `loadData` 獨立查詢 RPC**

```js
const totalsResult = await supabase.rpc('get_global_practice_totals')
if (totalsResult.error) {
  setError(`全體總數載入失敗：${totalsResult.error.message}`)
} else {
  setGlobalTotals(normalisePracticeTotals(totalsResult.data))
}
```

明細與個人資料成功時照常更新；RPC 失敗不清空明細或既有總數。

- [ ] **Step 3: 更新畫面與匯出**

將卡片標籤改為「全體誦經累計」、「全體叩首累計」，數字與管理員匯出總計改用 `globalTotals`。

- [ ] **Step 4: 執行完整驗證**

Run: `npm test`
Expected: all tests pass.

Run: `npm run lint`
Expected: exit code 0.

Run: `npm run build`
Expected: Vite production build succeeds.

- [ ] **Step 5: 提交**

```powershell
git add src/App.jsx
git commit -m "Show global totals to signed-in members"
```

### Task 4: 發布與人工驗收

**Files:**
- Verify: `supabase/migrations/20260730_add_global_practice_totals.sql`

**Interfaces:**
- Consumes: 已通過驗證的提交與 Supabase SQL Editor。
- Produces: 資料庫函式與已部署的 GitHub Pages 前端。

- [ ] **Step 1: 在 Supabase SQL Editor 執行遷移**

整份貼上並執行 `supabase/migrations/20260730_add_global_practice_totals.sql`，確認成功且沒有 SQL 錯誤。

- [ ] **Step 2: 推送並建立 PR**

```powershell
git push -u origin agent/global-member-totals
gh pr create --draft --title "Show global totals to signed-in members" --body "Adds an authenticated aggregate RPC while preserving record-level privacy."
```

- [ ] **Step 3: 合併並監看部署**

PR 通過後標記 ready、squash merge，等待 GitHub Pages workflow 成功。

- [ ] **Step 4: 瀏覽器驗收**

用兩個一般會員確認相同總數、不同個人明細；新增、更改、刪除後確認總數同步；登出後確認無法取得總數。
