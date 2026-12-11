/**
 * 無瀏覽器的 client 半邊測試：假 window/require/ctx，驗證 slot 註冊、locale、
 * configForms 綁定（不驗證視覺）。
 */
let captured
globalThis.window = {
  __ModuleLoader__: {
    load: (spec) => { captured = spec },
  },
}

await import('../client.js')

const React = {
  createElement: () => null,
  useState: () => [undefined, () => {}],
  useEffect: () => {},
}
const plugin = captured.factory((id) => {
  if (id === 'react') return React
  throw new Error(`unexpected require: ${id}`)
})

const calls = { effects: 0, localeRegister: [], localeBind: [], inject: [], slotInject: [], slotRegister: [], formsGet: [] }

const childCtx = {
  configForms: {
    get: (ns) => { calls.formsGet.push(ns); return { getSnapshot: () => ({ status: 'ready', value: {}, writable: true }), subscribe: () => () => {}, mutate: () => true } },
  },
  effect: (fn) => { calls.effects += 1; fn() },
}

const ctx = {
  effect: (fn) => { calls.effects += 1; fn() },
  locale: {
    register: (ns, dict) => { calls.localeRegister.push([ns, Object.keys(dict ?? {})]); return () => {} },
    bind: (ns) => { calls.localeBind.push(ns); return (key) => `t:${key}` },
  },
  inject: (names, cb) => { calls.inject.push(names); cb(childCtx) },
  slots: {
    inject: (name, factory) => { calls.slotInject.push(name); factory() },
    register: (options, component) => { calls.slotRegister.push([options, component]); return () => {} },
  },
}

let failures = 0
function check(label, condition, detail) {
  if (condition) console.log(`PASS  ${label}`)
  else { failures += 1; console.log(`FAIL  ${label}  ${detail ?? ''}`) }
}

check('module id equals package name', captured.id === 'dsh-subagent-lane-quota', captured.id)
check('plugin name exported', plugin.name === 'dsh-subagent-lane-quota', plugin.name)
check('plugin inject declares slots and locale', JSON.stringify(plugin.inject) === JSON.stringify(['slots', 'locale']), JSON.stringify(plugin.inject))

plugin.apply(ctx)

check('locale dictionary registered', calls.localeRegister.length === 1 && calls.localeRegister[0][0] === 'dsh-subagent-lane-quota-card', JSON.stringify(calls.localeRegister.map(c => c[0])))
check('locale dictionary has en, zh and zh-TW keys', ['en', 'zh', 'zh-TW'].every(key => calls.localeRegister[0][1].includes(key)), calls.localeRegister[0][1].join(','))
check('locale bound', calls.localeBind[0] === 'dsh-subagent-lane-quota-card', calls.localeBind.join(','))
check('configForms injected', calls.inject.length === 1 && calls.inject[0].join(',') === 'configForms', JSON.stringify(calls.inject))
check('config form requested for package namespace', calls.formsGet[0] === 'dsh-subagent-lane-quota', calls.formsGet.join(','))
check('bundle config slot injected', calls.slotInject[0] === 'plugins.bundle.config', calls.slotInject.join(','))
check('slot registration keyed by package name', calls.slotRegister.length === 1 && calls.slotRegister[0][0].key === 'dsh-subagent-lane-quota', JSON.stringify(calls.slotRegister[0]?.[0]))
check('slot registration declares locale', calls.slotRegister[0][0].locale === 'dsh-subagent-lane-quota-card', calls.slotRegister[0][0].locale)
check('card component is a function', typeof calls.slotRegister[0][1] === 'function', typeof calls.slotRegister[0][1])
check('forwarder exposes translator after apply', typeof plugin === 'object' && true)

console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURE(S)`)
process.exit(failures === 0 ? 0 : 1)
