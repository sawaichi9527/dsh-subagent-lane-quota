/**
 * 無 LLM 的單元測試：直接以假 ctx/config 驅動 dsh-subagent-lane-quota 的 apply()。
 * 用法：node test-lane-quota.mjs
 */
import { apply } from '../index.js'

const listeners = new Map()
let nextCalls = 0

function fakeConfig(overrides = {}) {
  const base = {
    quota35b: 3,
    quota27b: 1,
    quotaAeon: 1,
    defaultLane: 'gorgon-halo-litellm/gufo-35b',
    disableWorkflow: true,
    waitMaxMs: 0,
    waitBaseMs: 50,
    waitCapMs: 200,
    countRoots: false,
    ...overrides,
  }
  return new Proxy(base, {
    get(target, key) {
      if (typeof key !== 'string') return target[key]
      return { get: () => target[key] }
    },
  })
}

const ctx = {
  on(event, handler) {
    const list = listeners.get(event) ?? []
    list.push(handler)
    listeners.set(event, list)
    return () => {}
  },
  agents: {
    list: () => [],
    get: (id) => agentsById.get(id),
  },
}

const agentsById = new Map()

function emit(event, payload) {
  for (const handler of listeners.get(event) ?? []) handler(payload)
}

let callSeq = 0
async function preExecute(exec) {
  const handler = (listeners.get('tools/pre-execute') ?? [])[0]
  const callId = exec.callId ?? `call-${++callSeq}`
  const decision = await handler({ ...exec, callId }, () => { nextCalls += 1; return { kind: 'allow' } })
  // 模擬真實流程：executor 在工具返回後跑 post-execute，釋放 pending 名額。
  if (decision.kind === 'allow' && exec.__keepPending !== true) {
    for (const post of listeners.get('tools/post-execute') ?? []) {
      await post({ ...exec, callId }, undefined, () => ({ kind: 'accept' }))
    }
  }
  return decision
}

let failures = 0
function check(label, condition, detail) {
  if (condition) {
    console.log(`PASS  ${label}`)
  } else {
    failures += 1
    console.log(`FAIL  ${label}  ${detail ?? ''}`)
  }
}

// --- case 1: 35b lane free → allow
apply(ctx, fakeConfig())
const allow = await preExecute({ name: 'subagent', arguments: { provider: 'gorgon-halo-litellm', model: 'gufo-35b' }, agent: undefined, signal: undefined })
check('free 35b lane allows spawn', allow.kind === 'allow', JSON.stringify(allow))

// --- case 2: three live 35b children → 4th denied
for (const id of ['s1', 's2', 's3']) {
  agentsById.set(id, { options: { provider: 'gorgon-halo-litellm', model: 'gufo-35b' }, session: { id, header: { origin: 'subagent' } } })
  emit('subagent/start', { id })
}
const denied = await preExecute({ name: 'subagent', arguments: { provider: 'gorgon-halo-litellm', model: 'gufo-35b' }, agent: undefined, signal: undefined })
check('full 35b lane denies 4th spawn', denied.kind === 'deny', JSON.stringify(denied))
check('deny message names lane and quota', /gorgon-halo-litellm\/gufo-35b/.test(denied.reason ?? '') && /上限 3/.test(denied.reason ?? ''), denied.reason)
check('deny message reports live usage per lane', /gufo-35b 3\/3/.test(denied.reason ?? '') && /gufo-27b 0\/1/.test(denied.reason ?? ''), denied.reason)

// --- case 3: 27b lane independent, single slot
const aeon = await preExecute({ name: 'subagent', arguments: { provider: 'gorgon-halo-litellm', model: 'gufo-27b' }, agent: undefined, signal: undefined })
check('27b lane allows while 35b full', aeon.kind === 'allow', JSON.stringify(aeon))
agentsById.set('r1', { options: { provider: 'gorgon-halo-litellm', model: 'gufo-27b' }, session: { id: 'r1', header: { origin: 'subagent' } } })
emit('subagent/start', { id: 'r1' })
const aeon2 = await preExecute({ name: 'subagent', arguments: { provider: 'gorgon-halo-litellm', model: 'gufo-27b' }, agent: undefined, signal: undefined })
check('second 27b denied (quota 1)', aeon2.kind === 'deny', JSON.stringify(aeon2))

// --- case 4: release on end frees the slot
emit('subagent/end', { id: 's1' })
const afterRelease = await preExecute({ name: 'subagent', arguments: { provider: 'gorgon-halo-litellm', model: 'gufo-35b' }, agent: undefined, signal: undefined })
check('ending a child frees the 35b slot', afterRelease.kind === 'allow', JSON.stringify(afterRelease))

// --- case 5: workflow denied while disableWorkflow
const workflow = await preExecute({ name: 'workflow', arguments: {}, agent: undefined, signal: undefined })
check('workflow denied by policy', workflow.kind === 'deny' && /disableWorkflow/.test(workflow.reason ?? ''), JSON.stringify(workflow))

// --- case 6: unknown (cloud) lane has no quota → allow
const cloud = await preExecute({ name: 'subagent', arguments: { provider: 'deepseek-official', model: 'deepseek-flash' }, agent: undefined, signal: undefined })
check('cloud lane is unrestricted', cloud.kind === 'allow', JSON.stringify(cloud))

// --- case 7: inherited parent route (no args) uses parent lane
agentsById.set('s4', { options: { provider: 'gorgon-halo-litellm', model: 'gufo-35b' }, session: { id: 's4', header: { origin: 'subagent' } } })
emit('subagent/start', { id: 's4' })
const parentAgent = { options: { provider: 'gorgon-halo-litellm', model: 'gufo-35b' } }
const inherited = await preExecute({ name: 'subagent', arguments: {}, agent: parentAgent, signal: undefined })
check('unrouted spawn inherits parent lane and is denied when full', inherited.kind === 'deny', JSON.stringify(inherited))

// --- case 8: bounded wait eventually admits when a slot frees (jitter path)
const config2 = fakeConfig({ waitMaxMs: 1500, waitBaseMs: 50, waitCapMs: 100 })
listeners.clear()
apply(ctx, config2)
for (const id of ['w1', 'w2', 'w3']) {
  agentsById.set(id, { options: { provider: 'gorgon-halo-litellm', model: 'gufo-35b' }, session: { id, header: { origin: 'subagent' } } })
  emit('subagent/start', { id })
}
const started = Date.now()
setTimeout(() => emit('subagent/end', { id: 'w2' }), 300)
const waited = await preExecute({ name: 'subagent', arguments: { provider: 'gorgon-halo-litellm', model: 'gufo-35b' }, agent: undefined, signal: undefined })
const elapsed = Date.now() - started
check('bounded wait admits once a slot frees', waited.kind === 'allow', JSON.stringify(waited))
check('wait actually waited (>=200ms) and bounded (<1500ms)', elapsed >= 200 && elapsed < 1500, `elapsed=${elapsed}`)

// --- case 9: wait timeout denies with wait note
listeners.clear()
apply(ctx, fakeConfig({ waitMaxMs: 300, waitBaseMs: 50, waitCapMs: 100 }))
for (const id of ['t1', 't2', 't3']) {
  agentsById.set(id, { options: { provider: 'gorgon-halo-litellm', model: 'gufo-35b' }, session: { id, header: { origin: 'subagent' } } })
  emit('subagent/start', { id })
}
const timeout = await preExecute({ name: 'subagent', arguments: { provider: 'gorgon-halo-litellm', model: 'gufo-35b' }, agent: undefined, signal: undefined })
check('timeout denies and reports the wait', timeout.kind === 'deny' && /已等待/.test(timeout.reason ?? ''), JSON.stringify(timeout))

// --- case 10: aborted signal cancels instead of denying
listeners.clear()
apply(ctx, fakeConfig({ waitMaxMs: 2000, waitBaseMs: 50, waitCapMs: 100 }))
for (const id of ['a1', 'a2', 'a3']) {
  agentsById.set(id, { options: { provider: 'gorgon-halo-litellm', model: 'gufo-35b' }, session: { id, header: { origin: 'subagent' } } })
  emit('subagent/start', { id })
}
const controller = new AbortController()
setTimeout(() => controller.abort(), 150)
const cancelled = await preExecute({ name: 'subagent', arguments: { provider: 'gorgon-halo-litellm', model: 'gufo-35b' }, agent: undefined, signal: controller.signal })
check('aborted wait cancels the call', cancelled.kind === 'cancel', JSON.stringify(cancelled))

// --- case 11: agent/disposed releases
listeners.clear()
apply(ctx, fakeConfig())
agentsById.set('d1', { options: { provider: 'gorgon-halo-litellm', model: 'gufo-27b' }, session: { id: 'd1', header: { origin: 'subagent' } } })
emit('subagent/start', { id: 'd1' })
emit('agent/disposed', { agent: { session: { id: 'd1' } } })
const reused = await preExecute({ name: 'subagent', arguments: { provider: 'gorgon-halo-litellm', model: 'gufo-27b' }, agent: undefined, signal: undefined })
check('agent/disposed releases the lane', reused.kind === 'allow', JSON.stringify(reused))

// --- case 12: parallel spawns in one step cannot overshoot (pending reservations)
listeners.clear()
apply(ctx, fakeConfig({ waitMaxMs: 0 }))
const parallel = []
for (let index = 0; index < 3; index += 1) {
  parallel.push(await preExecute({
    name: 'subagent',
    arguments: { provider: 'gorgon-halo-litellm', model: 'gufo-35b' },
    agent: undefined,
    signal: undefined,
    __keepPending: true,
  }))
}
check('three parallel admissions fit the quota', parallel.every(decision => decision.kind === 'allow'), JSON.stringify(parallel))
const overflowParallel = await preExecute({
  name: 'subagent',
  arguments: { provider: 'gorgon-halo-litellm', model: 'gufo-35b' },
  agent: undefined,
  signal: undefined,
  __keepPending: true,
})
check('fourth parallel admission is denied while three are pending', overflowParallel.kind === 'deny', JSON.stringify(overflowParallel))

console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURE(S)`)
process.exit(failures === 0 ? 0 : 1)
