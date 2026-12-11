# dsh-subagent-lane-quota

本地算力多智能體協作的線路配額外掛。DSH 的內建 `maxActiveSubagents` 是「每棵子代理樹一個總數、不分模型」；本外掛補上 **per-model lane 配額** 與 **派發前有界等待**。

## 行為

1. **派發前檢查**：`subagent` 呼叫時，依 `provider/model`（省略則用父代理 route）判斷 lane；該 lane 存活子代理數 ≥ 配額時，先做「有界等待 + 全抖動指數退避」（上限 `waitMaxMs`），等到空位就放行，逾時才回傳 deny（訊息含配額摘要）。
2. **計數口徑**：host-wide（跨 session），以 `subagent/start` 加入、`subagent/end`／`agent/disposed` 釋放；插件熱載入時用 `ctx.agents.list()` 補種。活著但閒置的 continuable 子代理也佔名額——任務完成後請結束隊員。
3. **批次扇出政策**：`disableWorkflow` 開啟時，`workflow`／`ralph` 工具直接 deny（本地算力不適合一次噴 N 個代理）。
4. **總數安全網**：bundle patch 同時把內建 `subagent.maxActiveSubagents` 設為 5（3+1+1worst case）、`maxDepth` 設 1。

## 參數（設定頁可改，不需重啟）

| 參數 | 預設 | 說明 |
|---|---|---|
| `quota35b` | 3 | gufo-35b 線路存活子代理上限（root 不計） |
| `quota27b` | 1 | gufo-27b 線路上限（審核／二次意見） |
| `quotaAeon` | 1 | aeon 線路上限（GB10 叢集長上下文） |
| `waitMaxMs` | 20000 | 派發前最長等待；0 = 額滿直接拒絕 |
| `waitBaseMs` | 500 | 退避基數：第 n 次等待上限 = base × 2^n，再取隨機值 |
| `waitCapMs` | 8000 | 單次等待上限 |
| `disableWorkflow` | true | 停用 workflow / ralph 批次扇出 |
| `countRoots` | false | 是否把頂層 root 會話也計入 lane |
| `defaultLane` | `gorgon-halo-litellm/gufo-35b` | 子代理未指定 route 時的 lane |

設定頁位置：**Plugins → dsh-subagent-lane-quota**（bundle 詳情頁的設定卡）。值寫入外掛列 `Config`，`Volatile` 欄位即時生效。

## 必知限制

- **不排隊**：等待是有界的，逾時仍 deny；與 DSH 原生 `ACTIVATION_LIMIT_REACHED` 的「重試」語意一致，但多了抖動等待。
- **workflow 內部 fan-out 不預檢**：被 `disableWorkflow` 擋住時不會發生；若之後恢復 workflow，內部並行仍只受 `maxActiveSubagents` 總數限制。
- **並發競態**：同一 step 的多個 spawn 呼叫在檢查與 `subagent/start` 之間有微小窗口，極端情況下可能超出 1 個；總數安全網與 LiteLLM 端 cap 仍是最後防線。
- **多 session**：lane 計數是全 host 的（不是 per-tree），多會話同時協作時共享配額——這是物理後端的正確口徑。
- **路由授權**：bundle patch 會開啟 `subagent-model-selection-settings` 並授權 gufo-35b/27b/aeon；policy 在 session 建立時取樣，**改完要開新 session** 才生效。

## 檔案

- `index.js` — Host 外掛（`tools/pre-execute` 攔截、`subagent/start|end` 計數、`Config` schema）
- `client.js` — 設定卡（slot `plugins.bundle.config`，`configForms.get(NS)` 讀寫）
- `cordis.patch.yml` — 插入外掛列 + 覆寫 `subagent` / `subagent-model-selection-settings`
- `locale/en.json`、`locale/zh.json` — 顯示名稱與描述
