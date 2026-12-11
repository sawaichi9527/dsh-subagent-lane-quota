/**
 * dsh-subagent-lane-quota — browser half.
 *
 * 形態：自包含單檔，無 import/export、無 JSX。以 `__ModuleLoader__.load` 註冊
 * 一個 lazy factory；id 逐字＝包名（宿主以包名判定 settings 命名空間）。
 *
 * 設定卡落在 Plugins → 本 bundle 詳情頁（slot `plugins.bundle.config`，鍵＝包名），
 * 讀寫外掛列的 Config：`ctx.configForms.get(NS)` → `getSnapshot()/mutate(ops, revision)`。
 * 卡片拿不到 apply 的 ctx，故透過 `Card.forwarder` 這個穩定對象每代發布最新
 * 的 form holder 與翻譯函式。
 */

window.__ModuleLoader__.load({
  id: 'dsh-subagent-lane-quota',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect } = React

    /** 包名＝settings 命名空間名。 */
    const NS = 'dsh-subagent-lane-quota'
    /** 本卡片專屬的 locale 命名空間。 */
    const LOCALE = 'dsh-subagent-lane-quota-card'
    /** Plugins 頁的 bundle 設定槽。 */
    const SLOT = 'plugins.bundle.config'
    /** 樣式元素 id（冪等判據）。 */
    const STYLE_ID = 'dsh-subagent-lane-quota-style'

    /** 可調參數：key、型別、群組、最小值（數字欄位）。 */
    const FIELDS = [
      { key: 'quota35b', kind: 'number', group: 'lanes', min: 1 },
      { key: 'quota27b', kind: 'number', group: 'lanes', min: 1 },
      { key: 'quotaAeon', kind: 'number', group: 'lanes', min: 1 },
      { key: 'waitMaxMs', kind: 'number', group: 'wait', min: 0 },
      { key: 'waitBaseMs', kind: 'number', group: 'wait', min: 50 },
      { key: 'waitCapMs', kind: 'number', group: 'wait', min: 100 },
      { key: 'disableWorkflow', kind: 'boolean', group: 'policy' },
      { key: 'countRoots', kind: 'boolean', group: 'policy' },
      { key: 'defaultLane', kind: 'text', group: 'policy' },
    ]
    const GROUP_TITLES = { lanes: 'group.lanes', wait: 'group.wait', policy: 'group.policy' }

    // ─── 翻譯 ─────────────────────────────────────────────────────
    const DICT = {
      zh: {
        'title': '本地算力线路配额',
        'subtitle': '限制同时存活子代理数；派发前有界等待，逾时拒绝。',
        'group.lanes': '模型线路配额',
        'group.wait': '等待与退避',
        'group.policy': '工具与路由政策',
        'field.quota35b.label': 'gufo-35b 上限',
        'field.quota35b.hint': '本地 C4：root 之外最多 3 个子代理，合计 4 并发。',
        'field.quota27b.label': 'gufo-27b 上限',
        'field.quota27b.hint': '审核／二次意见用的单并发线路，通常设 1。',
        'field.quotaAeon.label': 'aeon 上限',
        'field.quotaAeon.hint': 'GB10 集群长上下文任务，单并发，通常设 1。',
        'field.waitMaxMs.label': '最长等待（毫秒）',
        'field.waitMaxMs.hint': '派发时 lane 满了先等；等不到才拒绝。0 = 不等，直接拒绝。',
        'field.waitBaseMs.label': '退避基数（毫秒）',
        'field.waitBaseMs.hint': '第 n 次等待上限 = 基数 × 2^n，再取随机值（全抖动，避免同时惊醒）。',
        'field.waitCapMs.label': '单次等待上限（毫秒）',
        'field.waitCapMs.hint': '随机等待递增到这里封顶。',
        'field.disableWorkflow.label': '停用 workflow / ralph',
        'field.disableWorkflow.hint': '本地算力不适合一次扇出多个代理；需要批量并行时再关闭。',
        'field.countRoots.label': '计入顶层会话',
        'field.countRoots.hint': '多个会话同时协作时，把 root 也算进 lane（更保守）。',
        'field.defaultLane.label': '默认线路',
        'field.defaultLane.hint': '子代理没指定 provider/model 时视为哪条 lane，格式 provider/model。',
        'status.ready': '可编辑',
        'status.readonly': '只读',
        'status.loading': '读取中',
        'status.unavailable': '设置通道未接上',
        'btn.save': '保存',
        'btn.discard': '舍弃修改',
        'notice.saved': '已保存（立即生效）',
        'notice.rejected': '未保存：被更高优先层覆写或值未通过验证',
        'notice.error': '保存失败：',
        'notice.invalid': '请先修正字段：',
        'unit.agents': '个',
        'unit.ms': 'ms',
      },
      'zh-TW': {
        'title': '本地算力線路配額',
        'subtitle': '限制同時存活子代理數；派發前有界等待，逾時拒絕。',
        'group.lanes': '模型線路配額',
        'group.wait': '等待與退避',
        'group.policy': '工具與路由政策',
        'field.quota35b.label': 'gufo-35b 上限',
        'field.quota35b.hint': '本地 C4：root 之外最多 3 個子代理，合計 4 併發。',
        'field.quota27b.label': 'gufo-27b 上限',
        'field.quota27b.hint': '審核／二次意見用的單併發線路，通常設 1。',
        'field.quotaAeon.label': 'aeon 上限',
        'field.quotaAeon.hint': 'GB10 叢集長上下文任務，單併發，通常設 1。',
        'field.waitMaxMs.label': '最長等待（毫秒）',
        'field.waitMaxMs.hint': '派發時 lane 滿了先等；等不到才拒絕。0 = 不等，直接拒絕。',
        'field.waitBaseMs.label': '退避基數（毫秒）',
        'field.waitBaseMs.hint': '第 n 次等待上限 = 基數 × 2^n，再取隨機值（全抖動，避免同時驚醒）。',
        'field.waitCapMs.label': '單次等待上限（毫秒）',
        'field.waitCapMs.hint': '隨機等待遞增到這裡封頂。',
        'field.disableWorkflow.label': '停用 workflow / ralph',
        'field.disableWorkflow.hint': '本地算力不適合一次扇出多個代理；需要批次平行時再關閉。',
        'field.countRoots.label': '計入頂層會話',
        'field.countRoots.hint': '多個會話同時協作時，把 root 也算進 lane（更保守）。',
        'field.defaultLane.label': '預設線路',
        'field.defaultLane.hint': '子代理沒指定 provider/model 時視為哪條 lane，格式 provider/model。',
        'status.ready': '可編輯',
        'status.readonly': '唯讀',
        'status.loading': '讀取中',
        'status.unavailable': '設定通道未接上',
        'btn.save': '儲存',
        'btn.discard': '捨棄修改',
        'notice.saved': '已儲存（立即生效）',
        'notice.rejected': '未儲存：被更高優先層覆寫或值未通過驗證',
        'notice.error': '儲存失敗：',
        'notice.invalid': '請先修正欄位：',
        'unit.agents': '個',
        'unit.ms': 'ms',
      },
      en: {
        'title': 'Local compute lane quotas',
        'subtitle': 'Caps live subagents per model lane; spawn waits with jitter before it is refused.',
        'group.lanes': 'Model lane quotas',
        'group.wait': 'Wait and backoff',
        'group.policy': 'Tool and route policy',
        'field.quota35b.label': 'gufo-35b cap',
        'field.quota35b.hint': 'Local C4: up to 3 subagents besides the root, 4 concurrent in total.',
        'field.quota27b.label': 'gufo-27b cap',
        'field.quota27b.hint': 'Single-concurrency lane for review or second opinions; usually 1.',
        'field.quotaAeon.label': 'aeon cap',
        'field.quotaAeon.hint': 'Long-context tasks on the GB10 cluster; single concurrency, usually 1.',
        'field.waitMaxMs.label': 'Max wait (ms)',
        'field.waitMaxMs.hint': 'When the lane is full, spawn waits up to this long before refusing. 0 refuses immediately.',
        'field.waitBaseMs.label': 'Backoff base (ms)',
        'field.waitBaseMs.hint': 'Attempt n caps at base × 2^n, then a random share (full jitter) avoids thundering herds.',
        'field.waitCapMs.label': 'Per-wait cap (ms)',
        'field.waitCapMs.hint': 'The random wait stops growing at this ceiling.',
        'field.disableWorkflow.label': 'Disable workflow / ralph',
        'field.disableWorkflow.hint': 'Local compute cannot absorb a batch fan-out; enable when you need it again.',
        'field.countRoots.label': 'Count root sessions',
        'field.countRoots.hint': 'Count the top-level session toward its lane too (safer when several sessions collaborate).',
        'field.defaultLane.label': 'Default lane',
        'field.defaultLane.hint': 'Lane assumed when a subagent names no provider/model, as provider/model.',
        'status.ready': 'Editable',
        'status.readonly': 'Read-only',
        'status.loading': 'Loading',
        'status.unavailable': 'Configuration channel unavailable',
        'btn.save': 'Save',
        'btn.discard': 'Discard',
        'notice.saved': 'Saved (applied immediately)',
        'notice.rejected': 'Not saved: overridden by a higher layer or rejected by validation',
        'notice.error': 'Save failed: ',
        'notice.invalid': 'Fix these fields first: ',
        'unit.agents': 'agents',
        'unit.ms': 'ms',
      },
    }

    // ─── 表單存取（forwarder）──────────────────────────────────────
    const forwarder = { holder: undefined, t: (key) => key }
    function currentForm() {
      return forwarder.holder?.get?.()
    }
    function snapshotOf(form) {
      if (typeof form?.getSnapshot !== 'function') return undefined
      try {
        const raw = form.getSnapshot()
        if (raw === null || typeof raw !== 'object') return undefined
        const status = ['loading', 'ready', 'unavailable'].includes(raw.status) ? raw.status : 'loading'
        const value = raw.value !== null && typeof raw.value === 'object' && !Array.isArray(raw.value)
          ? raw.value : undefined
        return {
          status,
          value,
          revision: typeof raw.revision === 'number' ? raw.revision : undefined,
          writable: raw.writable === true,
        }
      } catch {
        return undefined
      }
    }

    /** 訂閱 form holder 的 hook（holder 每代可能在 apply 裡換掉）。 */
    function useFormSnapshot() {
      const [, force] = useState(0)
      useEffect(() => {
        const holder = forwarder.holder
        if (holder === undefined) return undefined
        const off = holder.subscribe?.(() => force(value => value + 1))
        return () => { off?.() }
      }, [forwarder.holder])
      const form = currentForm()
      return { form, snapshot: snapshotOf(form) }
    }

    // ─── 樣式 ─────────────────────────────────────────────────────
    const STYLE = `
.dsh-lq-card { display:flex; flex-direction:column; gap:14px; padding:16px; border:1px solid var(--dsw-alias-border-l2); border-radius:10px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); font-size:13px; line-height:1.5; }
.dsh-lq-head { display:flex; align-items:baseline; gap:10px; flex-wrap:wrap; }
.dsh-lq-title { margin:0; font-size:15px; font-weight:600; }
.dsh-lq-sub { color:var(--dsw-alias-label-tertiary); font-size:12px; }
.dsh-lq-pill { margin-left:auto; padding:2px 8px; border-radius:999px; font-size:11px; border:1px solid var(--dsw-alias-border-l3); color:var(--dsw-alias-label-secondary); }
.dsh-lq-pill.ok { color:var(--dsw-alias-state-success-primary); border-color:var(--dsw-alias-state-success-primary); }
.dsh-lq-pill.warn { color:var(--dsw-alias-state-error-primary); border-color:var(--dsw-alias-state-error-primary); }
.dsh-lq-group { border:1px solid var(--dsw-alias-border-l2); border-radius:8px; padding:12px; background:var(--dsw-alias-bg-layer-2); display:flex; flex-direction:column; gap:10px; }
.dsh-lq-group-title { margin:0; font-size:12px; font-weight:600; color:var(--dsw-alias-label-secondary); letter-spacing:.02em; }
.dsh-lq-row { display:grid; grid-template-columns: minmax(160px,1fr) minmax(200px,320px) minmax(200px,1.3fr); gap:10px; align-items:center; }
.dsh-lq-row.single { grid-template-columns: minmax(160px,1fr) minmax(200px,1.4fr); }
.dsh-lq-label { font-weight:500; }
.dsh-lq-hint { color:var(--dsw-alias-label-tertiary); font-size:12px; }
.dsh-lq-input { width:100%; box-sizing:border-box; padding:6px 8px; border:1px solid var(--dsw-alias-border-l3); border-radius:6px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); font-size:13px; }
.dsh-lq-input:focus { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:-1px; }
.dsh-lq-input:disabled { opacity:.6; }
.dsh-lq-switch { display:inline-flex; align-items:center; gap:8px; cursor:pointer; }
.dsh-lq-switch[aria-checked="true"] .dsh-lq-track { background:var(--dsw-alias-state-success-primary); }
.dsh-lq-track { width:34px; height:18px; border-radius:999px; background:var(--dsw-alias-border-l3); position:relative; transition:background .15s; }
.dsh-lq-knob { position:absolute; top:2px; left:2px; width:14px; height:14px; border-radius:50%; background:var(--dsw-alias-bg-layer-1); transition:transform .15s; }
.dsh-lq-switch[aria-checked="true"] .dsh-lq-knob { transform:translateX(16px); }
.dsh-lq-foot { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
.dsh-lq-btn { padding:6px 14px; border-radius:6px; border:1px solid var(--dsw-alias-border-l3); background:transparent; color:var(--dsw-alias-label-primary); font-size:13px; cursor:pointer; }
.dsh-lq-btn.primary { background:var(--dsw-alias-button-primary-fill); border-color:var(--dsw-alias-button-primary-fill); color:var(--dsw-alias-label-primary-foreground); }
.dsh-lq-btn.primary:hover { background:var(--dsw-alias-button-primary-hover); }
.dsh-lq-btn:disabled { opacity:.5; cursor:not-allowed; }
.dsh-lq-notice { font-size:12px; color:var(--dsw-alias-label-secondary); }
.dsh-lq-notice.bad { color:var(--dsw-alias-state-error-primary); }
.dsh-lq-notice.good { color:var(--dsw-alias-state-success-primary); }
`

    function ensureStyle() {
      try {
        if (document.getElementById(STYLE_ID) !== null) return
        const node = document.createElement('style')
        node.id = STYLE_ID
        node.textContent = STYLE
        document.head.appendChild(node)
      } catch {
        /* SSR/測試環境沒有 document：樣式缺席不影響功能 */
      }
    }

    // ─── 卡片 ─────────────────────────────────────────────────────
    function FieldRow(props) {
      const { t, field, value, disabled, invalid, onChange } = props
      const label = t(`field.${field.key}.label`)
      const hint = t(`field.${field.key}.hint`)
      const unit = field.key.startsWith('wait') ? t('unit.ms') : field.kind === 'number' ? t('unit.agents') : ''
      const control = field.kind === 'boolean'
        ? h('button', {
            type: 'button',
            className: 'dsh-lq-switch',
            role: 'switch',
            'aria-checked': value === true ? 'true' : 'false',
            disabled,
            onClick: () => onChange(!(value === true)),
          },
        h('span', { className: 'dsh-lq-track' }, h('span', { className: 'dsh-lq-knob' })),
        h('span', null, value === true ? 'on' : 'off'))
        : h('input', {
            className: 'dsh-lq-input',
            type: field.kind === 'number' ? 'number' : 'text',
            min: field.min,
            step: 1,
            value: value === undefined ? '' : String(value),
            title: value === undefined ? undefined : String(value),
            disabled,
            'aria-invalid': invalid ? 'true' : 'false',
            onChange: (event) => onChange(event.target.value),
          })
      return h('div', { className: field.kind === 'boolean' ? 'dsh-lq-row single' : 'dsh-lq-row' },
        h('span', { className: 'dsh-lq-label' }, label),
        h('span', null, control, unit === '' ? null : h('span', { className: 'dsh-lq-hint' }, ` ${unit}`)),
        h('span', { className: 'dsh-lq-hint' }, hint))
    }

    function Card() {
      ensureStyle()
      const { form, snapshot } = useFormSnapshot()
      const [staged, setStaged] = useState({})
      const [notice, setNotice] = useState(undefined)
      const t = (key) => forwarder.t(key)

      const value = snapshot?.status === 'ready' ? snapshot.value : undefined
      const canWrite = snapshot?.status === 'ready' && snapshot.writable === true
      const readonly = !canWrite || value === undefined

      const baseline = (key) => value?.[key]
      const draft = (key) => (Object.prototype.hasOwnProperty.call(staged, key) ? staged[key] : baseline(key))
      const setDraft = (key, next) => setStaged(previous => ({ ...previous, [key]: next }))

      const statusText = snapshot === undefined
        ? t('status.unavailable')
        : snapshot.status === 'loading'
          ? t('status.loading')
          : canWrite ? t('status.ready') : t('status.readonly')
      const statusClass = snapshot === undefined || snapshot.status === 'unavailable'
        ? 'warn' : canWrite ? 'ok' : ''

      const commit = () => {
        if (readonly || typeof form?.mutate !== 'function') return
        const ops = []
        const bad = []
        for (const field of FIELDS) {
          if (!Object.prototype.hasOwnProperty.call(staged, field.key)) continue
          const base = baseline(field.key)
          const raw = staged[field.key]
          if (field.kind === 'number') {
            const parsed = Number.parseInt(String(raw), 10)
            if (!Number.isSafeInteger(parsed) || parsed < (field.min ?? 0)) {
              bad.push(t(`field.${field.key}.label`))
              continue
            }
            if (parsed !== base) ops.push({ op: 'set', path: [field.key], value: parsed })
          } else if (field.kind === 'boolean') {
            if (raw !== base) ops.push({ op: 'set', path: [field.key], value: raw === true })
          } else {
            const text = String(raw ?? '').trim()
            if (text === '') { bad.push(t(`field.${field.key}.label`)); continue }
            if (text !== base) ops.push({ op: 'set', path: [field.key], value: text })
          }
        }
        if (bad.length > 0) {
          setNotice({ kind: 'bad', text: t('notice.invalid') + bad.join('、') })
          return
        }
        if (ops.length === 0) return
        form.mutate(ops, snapshot?.revision)
          .then((saved) => {
            setNotice(saved === true
              ? { kind: 'good', text: t('notice.saved') }
              : { kind: 'bad', text: t('notice.rejected') })
            if (saved === true) setStaged({})
          })
          .catch((error) => setNotice({ kind: 'bad', text: t('notice.error') + String(error?.message ?? error) }))
      }

      const groups = ['lanes', 'wait', 'policy']
      return h('div', { className: 'dsh-lq-card' },
        h('div', { className: 'dsh-lq-head' },
          h('h3', { className: 'dsh-lq-title' }, t('title')),
          h('span', { className: 'dsh-lq-sub' }, t('subtitle')),
          h('span', { className: `dsh-lq-pill ${statusClass}` }, statusText)),
        ...groups.map(group => h('section', { className: 'dsh-lq-group', key: group },
          h('h4', { className: 'dsh-lq-group-title' }, t(GROUP_TITLES[group])),
          ...FIELDS.filter(field => field.group === group).map(field => h(FieldRow, {
            key: field.key,
            field,
            t,
            disabled: readonly,
            value: draft(field.key),
            onChange: (next) => setDraft(field.key, next),
          })))),
        h('div', { className: 'dsh-lq-foot' },
          h('button', { type: 'button', className: 'dsh-lq-btn primary', disabled: readonly, onClick: commit }, t('btn.save')),
          h('button', {
            type: 'button',
            className: 'dsh-lq-btn',
            disabled: readonly,
            onClick: () => { setStaged({}); setNotice(undefined) },
          }, t('btn.discard')),
          notice === undefined ? null : h('span', { className: `dsh-lq-notice ${notice.kind === 'bad' ? 'bad' : 'good'}` }, notice.text)))
    }

    // ─── 外掛面 ───────────────────────────────────────────────────
    function apply(ctx) {
      ctx.effect(() => {
        const off = ctx.locale.register(LOCALE, DICT)
        return () => { off?.() }
      }, 'dsh-subagent-lane-quota: locale')

      let bound = (key) => key
      ctx.effect(() => {
        const translate = ctx.locale.bind(LOCALE)
        bound = (key) => {
          try { return translate(key) } catch { return key }
        }
        return () => { bound = (key) => key }
      }, 'dsh-subagent-lane-quota: translate')

      forwarder.t = (key) => bound(key)

      ctx.inject(['configForms'], (child) => {
        const forms = child?.configForms
        if (typeof forms?.get !== 'function') return
        child.effect(() => {
          const form = forms.get(NS)
          forwarder.holder = {
            get: () => form,
            subscribe: (listener) => {
              if (typeof form?.subscribe !== 'function') return () => {}
              const off = form.subscribe(() => { try { listener() } catch {} })
              return () => { off?.() }
            },
          }
          return () => { forwarder.holder = undefined }
        }, 'dsh-subagent-lane-quota: config form')
      })

      ctx.slots.inject(SLOT, () => ctx.slots.register({
        name: SLOT,
        key: NS,
        locale: LOCALE,
      }, Card))
    }

    return { name: NS, inject: ['slots', 'locale'], apply }
  },
})
