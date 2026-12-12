# AGENTS.md（繁體中文）

給 AI 維護者的規則。擁有者把修改交給代理；請遵守以下規則，讓之後的對話能無痛接手這個 repo。

## 每次 push 前

1. 跑兩個測試並確認通過：

   ```
   node tests/test-lane-quota.mjs   # host 邏輯（17 項）
   node tests/test-client.mjs       # client 註冊接線（13 項）
   ```

   CI 會在每次 push／PR 用 Node 22 與 24 跑同樣兩支。CI 是第二雙眼睛，不是替代品：
   push 後紅燈就代表 `main` 壞了。

2. 語法檢查：`node --check index.js`、`node --check client.js`。

3. 若改了行為、設定鍵或語言，同一個 commit 內更新 `CHANGELOG.md`。

## 身分字串（改了就會壞）

以下一律是 `dsh-subagent-lane-quota`，必須保持一致：

- `package.json` 的 `name`
- `cordis.patch.yml` 的 row `id` 與 `name`
- `client.js` 的 `NS`、`window.__ModuleLoader__.load({ id })`、slot 註冊 `key`
- 卡片讀取的 settings namespace（`configForms.get(NS)`）

卡片的 locale namespace 是 `dsh-subagent-lane-quota-card`。任一變更都會讓已存設定失效，
或讓卡片的 slot 註冊失敗。

## 語言規則

- `locale/{en,zh,zh-TW}.json` 與 `docs/DETAIL{, .zh, .zh-TW}.md` 要同步：
  `en` = 英文、`zh` = 簡中（DSH 的 `zh` / `zh-CN`）、`zh-TW` = 繁中。
  其他語言沿 locale chain（`zh-TW` → `zh` → `en`）回落英文。
- `client.js` 的 `DICT` 用同樣三個 id，且每個 id 的 key 集合必須一致；加 key 要三個都加。
- `Config` 欄位的 `.description()` 是 schema 文案，不做多語；保持簡短。

## 在 DSH 上工作

- bundle 以 `link:` 安裝到 profile。host 變更在插件重載時生效；**client 變更需要重啟 DSH**
  （瀏覽器模組按進程快取）。
- 用 `plugin_manager install_bundle` 安裝（需核准）；不要手改 profile 的 `package.json`
  或 `cordis.patch.yml`。
- bundle patch 也會設 `subagent.maxActiveSubagents = 5`、`maxDepth = 1`，並開啟三條 lane 的
  model-selection routes。未經擁有者同意不要移除；它們是 lane 配額背後的安全網。

## 發版

1. 更新 `package.json` 的 `version`。
2. 把 `CHANGELOG.md` 的條目移到新版本標題下。
3. commit `chore(release): vX.Y.Z`。
4. `git tag -a vX.Y.Z -m "dsh-subagent-lane-quota vX.Y.Z"`，push `main` 與 tags。
5. 由該 tag 建立 GitHub Release，body 用 changelog 條目。

不要提交密鑰或 token；push 使用只綁此 repo 的 deploy key。
