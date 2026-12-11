/**
 * dsh-subagent-lane-quota — per-model lane quotas for local-compute multi-agent work.
 *
 * 目的：本機只有一條 gufo-35b（C4）、一條 gufo-27b（C1）、一條 aeon（C1）。
 * 本外掛在派發（spawn）前做三件事：
 *   1. 依目標模型的 lane 檢查配額；額滿時先做「有界等待 + 全抖動指數退避」，
 *      等到空位就放行，逾時才 deny（模型看到的失敗訊息含配額摘要）。
 *   2. 可選擇停用 workflow / ralph 這類批次扇出工具（本地算力不適合一次噴 N 個）。
 *   3. 以 host-wide 計數（跨 session）計入所有存活子代理，比內建 per-tree 池嚴格。
 *
 * 計數口徑：subagent/start（含 workflow 內部產生的孩子）→ 加入；
 * subagent/end / agent/disposed → 釋放。插件重載時用 ctx.agents.list() 補種。
 */

import { createRequire } from 'node:module'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/**
 * 解析宿主 profile 的 `@deepseek-ai/schemastery`。
 *
 * 外掛以 `link:`（symlink）安裝時，Node 從**真實路徑**（workspace）向上找套件，
 * 找不到 profile 的 node_modules；因此先試裸匯入（一般安裝），再依序：
 * ① `DSH_NODE_MODULES`；② `DSH_PROFILE_DIR/node_modules`；
 * ③ `DSH_HOME/profiles/$DSH_PROFILE/node_modules`；④ `DSH_HOME/profiles/node_modules`；
 * ⑤ 最後探測 `~/.dsh/profiles/<name>/node_modules`（本機只有一個 profile 時足夠）。
 */
async function loadSchemastery() {
  try {
    const mod = await import('@deepseek-ai/schemastery')
    return mod.default ?? mod
  } catch {
    /* 繼續走定位鏈 */
  }
  const env = process.env
  const tiers = [
    env.DSH_NODE_MODULES,
    env.DSH_PROFILE_DIR === undefined ? undefined : join(env.DSH_PROFILE_DIR, 'node_modules'),
    env.DSH_HOME === undefined || env.DSH_PROFILE === undefined
      ? undefined
      : join(env.DSH_HOME, 'profiles', env.DSH_PROFILE, 'node_modules'),
    env.DSH_HOME === undefined ? undefined : join(env.DSH_HOME, 'profiles', 'node_modules'),
  ]
  const profilesRoot = join(homedir(), '.dsh', 'profiles')
  if (existsSync(profilesRoot)) {
    try {
      for (const name of readdirSync(profilesRoot)) tiers.push(join(profilesRoot, name, 'node_modules'))
    } catch {
      /* 讀不到就略過 */
    }
  }
  for (const dir of tiers) {
    if (typeof dir !== 'string' || dir === '' || !existsSync(join(dir, '@deepseek-ai', 'schemastery'))) continue
    try {
      const require = createRequire(join(dir, 'entry.cjs'))
      const mod = require('@deepseek-ai/schemastery')
      return mod.default ?? mod
    } catch {
      /* 換下一級 */
    }
  }
  throw new Error(
    'dsh-subagent-lane-quota: 找不到 @deepseek-ai/schemastery（looked in: '
    + [...tiers.filter(Boolean), 'bare import'].join(', ') + '）',
  )
}

const z = await loadSchemastery()

export const name = 'dsh-subagent-lane-quota'

export const inject = ['tools', 'agents', 'subagents']

/** 依模型 id 對應的配額欄位。 */
const MODEL_QUOTA_KEYS = {
  'gufo-35b': 'quota35b',
  'gufo-27b': 'quota27b',
  aeon: 'quotaAeon',
}

const SLEEP_MIN_MS = 50

export const Config = z.object({
  quota35b: z.number().step(1).min(1).default(3).volatile()
    .description('gufo-35b 線路最多幾個存活子代理（root 不計）。本地 C4，建議 root+3=4。'),
  quota27b: z.number().step(1).min(1).default(1).volatile()
    .description('gufo-27b 線路最多幾個存活子代理（審核／二次意見，單併發）。'),
  quotaAeon: z.number().step(1).min(1).default(1).volatile()
    .description('aeon 線路最多幾個存活子代理（GB10 叢集，長上下文任務，單併發）。'),
  defaultLane: z.string().default('gorgon-halo-litellm/gufo-35b').volatile()
    .description('子代理未指定 provider/model 時視為哪條 lane（通常繼承父代理 route）。'),
  disableWorkflow: z.boolean().default(true).volatile()
    .description('停用 workflow/ralph 批次扇出工具；本地算力模式下建議開啟。'),
  waitMaxMs: z.number().step(1).min(0).default(20000).volatile()
    .description('派發前最多等待幾毫秒；0 = 不等待、額滿直接拒絕。'),
  waitBaseMs: z.number().step(1).min(50).default(500).volatile()
    .description('退避基數（毫秒）：第 n 次等待上限 = base × 2^n，再取隨機值（全抖動）。'),
  waitCapMs: z.number().step(1).min(100).default(8000).volatile()
    .description('單次等待上限（毫秒）：遞增到這裡封頂，避免等太久。'),
  countRoots: z.boolean().default(false).volatile()
    .description('是否把頂層 root 會話也計入 lane（多會話並行時更保守）。'),
})

/** 子代理沒有 route 時的 lane 判斷。 */
function laneOf(provider, model) {
  if (typeof provider !== 'string' || typeof model !== 'string') return undefined
  if (provider === '' || model === '') return undefined
  return `${provider}/${model}`
}

function laneModel(lane) {
  if (typeof lane !== 'string') return undefined
  const index = lane.lastIndexOf('/')
  return index < 0 ? lane : lane.slice(index + 1)
}

function sleep(signal, ms) {
  return new Promise((resolve) => {
    if (signal?.aborted === true) {
      resolve(false)
      return
    }
    let settled = false
    const finish = (value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener?.('abort', onAbort)
      resolve(value)
    }
    const onAbort = () => finish(false)
    const timer = setTimeout(() => finish(true), Math.max(0, ms))
    signal?.addEventListener?.('abort', onAbort, { once: true })
  })
}

export function apply(ctx, config) {
  const quotaOf = (lane) => {
    const key = MODEL_QUOTA_KEYS[laneModel(lane)]
    return key === undefined ? undefined : config[key].get()
  }

  /** lane -> Set<sessionId> */
  const lanes = new Map()
  /** sessionId -> lane */
  const where = new Map()
  /** callId -> lane：已放行但尚未回報結果的派發（堵住同一步驟的平行競態） */
  const pending = new Map()

  const pendingOf = (lane) => {
    let total = 0
    for (const value of pending.values()) if (value === lane) total += 1
    return total
  }

  const hold = (id, lane) => {
    if (id === undefined || lane === undefined) return
    const previous = where.get(id)
    if (previous !== undefined) lanes.get(previous)?.delete(id)
    let set = lanes.get(lane)
    if (set === undefined) {
      set = new Set()
      lanes.set(lane, set)
    }
    set.add(id)
    where.set(id, lane)
  }

  const release = (id) => {
    const lane = where.get(id)
    if (lane === undefined) return
    where.delete(id)
    lanes.get(lane)?.delete(id)
  }

  const count = (lane) => lanes.get(lane)?.size ?? 0

  const agentLane = (agent) => laneOf(agent?.options?.provider, agent?.options?.model)
    ?? config.defaultLane.get()

  const isChild = (agent) => agent?.session?.header?.origin === 'subagent'

  // 啟動補種：插件被熱載入時，已經活著的子代理（與可選的 root）也要計入。
  for (const agent of ctx.agents.list()) {
    if (isChild(agent) || config.countRoots.get()) hold(agent.session.id, agentLane(agent))
  }

  ctx.on('subagent/start', (info) => {
    const child = ctx.agents.get(info.id)
    hold(info.id, agentLane(child))
  })

  ctx.on('subagent/end', (info) => {
    release(info.id)
  })

  ctx.on('agent/disposed', ({ agent }) => {
    release(agent.session.id)
  })

  if (config.countRoots.get()) {
    ctx.on('agent/created', ({ agent }) => {
      if (isChild(agent)) return
      hold(agent.session.id, agentLane(agent))
    })
  }

  const summary = () => {
    const parts = []
    for (const [model, key] of Object.entries(MODEL_QUOTA_KEYS)) {
      const lane = [...lanes.keys()].find(candidate => laneModel(candidate) === model)
      parts.push(`${model} ${lane === undefined ? 0 : count(lane)}/${config[key].get()}`)
    }
    return parts.join('、')
  }

  /** 可用名額：存活子代理 + 已放行但尚未回報的派發。 */
  const available = (lane, quota) => count(lane) + pendingOf(lane) < quota

  /** 有界等待：回傳 true=放行、false=逾時、'cancelled'=呼叫端已取消。 */
  const admit = async (lane, quota, signal) => {
    if (available(lane, quota)) return true
    const maxWait = config.waitMaxMs.get()
    if (maxWait <= 0) return false
    const started = Date.now()
    let attempt = 0
    while (Date.now() - started < maxWait) {
      if (signal?.aborted === true) return 'cancelled'
      const cap = Math.max(SLEEP_MIN_MS, Math.min(config.waitCapMs.get(), config.waitBaseMs.get() * 2 ** attempt))
      const delay = Math.max(SLEEP_MIN_MS, Math.floor(Math.random() * cap))
      const remaining = maxWait - (Date.now() - started)
      if (remaining <= 0) break
      const alive = await sleep(signal, Math.min(delay, remaining))
      if (!alive) return 'cancelled'
      if (available(lane, quota)) return true
      attempt += 1
    }
    return false
  }

  const denyReason = (lane, quota, waitedMs) => {
    const waited = waitedMs > 0 ? `，已等待 ${Math.round(waitedMs / 1000)} 秒仍滿` : ''
    return `lane ${lane} 已達上限 ${quota}（使用中 ${count(lane)}${waited}）。`
      + `請先用 list_agents 檢查並結束不需要的子代理，或改派其他 lane。`
      + `目前配額：${summary()}。`
  }

  ctx.on('tools/pre-execute', async (exec, next) => {
    const toolName = exec.name

    if ((toolName === 'workflow' || toolName === 'ralph') && config.disableWorkflow.get()) {
      return {
        kind: 'deny',
        reason: `本地算力模式停用 ${toolName} 批次扇出（dsh-subagent-lane-quota disableWorkflow）。`
          + `請改成逐個 subagent 派發；若確實需要大量平行任務，請到 Plugins → dsh-subagent-lane-quota 設定頁關閉此政策。`,
      }
    }

    if (toolName !== 'subagent') return next()

    const args = exec.arguments !== null && typeof exec.arguments === 'object' ? exec.arguments : {}
    const parent = exec.agent
    const providedLane = laneOf(args.provider, args.model)
    const lane = providedLane ?? laneOf(parent?.options?.provider, parent?.options?.model)
      ?? config.defaultLane.get()
    const quota = quotaOf(lane)
    if (quota === undefined) return next()

    const started = Date.now()
    const outcome = await admit(lane, quota, exec.signal)
    if (outcome === true) {
      // 先佔住名額，直到這次呼叫回報結果（tools/post-execute）——
      // 否則同一 step 的多個 spawn 會在 subagent/start 之前一起通過檢查。
      pending.set(exec.callId, lane)
      return next()
    }
    if (outcome === 'cancelled') return { kind: 'cancel' }
    return { kind: 'deny', reason: denyReason(lane, quota, Date.now() - started) }
  })

  ctx.on('tools/post-execute', async (exec, result, next) => {
    pending.delete(exec.callId)
    return next()
  })
}
