# dsh-subagent-lane-quota

[![tests](https://github.com/sawaichi9527/dsh-subagent-lane-quota/actions/workflows/test.yml/badge.svg)](https://github.com/sawaichi9527/dsh-subagent-lane-quota/actions/workflows/test.yml)

Per-model **lane quotas** for subagents in [DeepSeek Harness](https://github.com/deepseek-ai/dsh) (DSH).
Born from running multi-agent work on a single local machine: a 4-way backend (C4) cannot absorb an
unbounded number of parallel agents, but DSH's built-in `maxActiveSubagents` is one number per subagent
tree and does not know which model each child uses.

This bundle adds:

1. **Per-lane caps** — e.g. `gufo-35b ≤ 3`, `gufo-27b ≤ 1`, `aeon ≤ 1`, keyed by `provider/model`.
2. **Bounded admission with full jitter** — a spawn that hits a full lane waits with exponential
   backoff and random delays, then admits as soon as a slot frees; it refuses only after
   `waitMaxMs` (default 20 s) with an actionable error.
3. **Optional fan-out policy** — denies `workflow` / `ralph` batch fan-out while enabled.
4. **Host-wide counting** — active children are counted across every session, not per tree, which is
   the physical view of the backend. Idle (finished) children release their slot.

## Install

The package is a DSH bundle (`dsh.bundle.patch`). Install it from a local directory in the Plugins page
(**Plugins → Add plugin → absolute path**), or:

```
plugin_manager install_bundle  target = <absolute path to this directory>
```

The bundle patch also:

- sets `subagent.maxActiveSubagents = 5` and `maxDepth = 1` (3 + 1 + 1 worst-case children), and
- enables `subagent-model-selection-settings` with the three routes `gufo-35b`, `gufo-27b`, `aeon`
  so a child can actually be routed to a lane.

Model-selection policy is captured **when a session is created** — after installing, open a new
session for explicit `provider`/`model` child routes to be allowed.

## Configuration

All tunables live in the row `Config`; the card on **Plugins → dsh-subagent-lane-quota** edits them and
values apply live (`Volatile` fields).

| Key | Default | Meaning |
|---|---|---|
| `quota35b` | `3` | Live children allowed on the `gufo-35b` lane (root not counted) |
| `quota27b` | `1` | Live children on the `gufo-27b` lane |
| `quotaAeon` | `1` | Live children on the `aeon` lane |
| `defaultLane` | `gorgon-halo-litellm/gufo-35b` | Lane assumed when a spawn names no route |
| `disableWorkflow` | `true` | Deny `workflow` / `ralph` tools (batch fan-out) |
| `waitMaxMs` | `20000` | Max wait before refusing; `0` refuses immediately |
| `waitBaseMs` | `500` | Backoff base: attempt *n* waits at most `base × 2^n`, then a random share |
| `waitCapMs` | `8000` | Per-wait ceiling |
| `countRoots` | `false` | Also count top-level sessions toward their lane |

Unknown lanes (e.g. a cloud provider/model) are **unrestricted**: the plugin only guards lanes you name.

## Behaviour

- A `subagent` call resolves its lane from `provider`/`model` arguments, falling back to the parent
  agent's route and then `defaultLane`.
- If `live children + in-flight admissions ≥ quota`, the call waits with jitter until a slot frees or
  `waitMaxMs` elapses; then it returns a failed tool result such as:

  ```
  lane gorgon-halo-litellm/gufo-35b 已達上限 3（使用中 3，已等待 20 秒仍滿）。
  請先用 list_agents 檢查並結束不需要的子代理，或改派其他 lane。
  目前配額：gufo-35b 3/3、gufo-27b 0/1、aeon 0/1。
  ```

- `subagent/start` adds a child, `subagent/end` and `agent/disposed` release it. On hot reload the
  counters are reseeded from `ctx.agents.list()`.
- Parallel spawns in one step are serialized by per-call reservations (`tools/post-execute` releases),
  so a burst cannot overshoot the quota.

## Limitations

- The wait is bounded; there is no unbounded queue.
- `workflow`-internal fan-out is not pre-checked (it is denied while `disableWorkflow` is on; otherwise
  the total is still bounded by `maxActiveSubagents`).
- Counting is in-memory and host-wide; it is rebuilt on restart.
- The settings card needs the host's `configForms` service; without it the card is read-only and the
  quota logic still works.

## Languages

The bundle ships display metadata, the plugin detail document, and the settings-card copy in three languages, aligned with the DSH language setting:

| Language | Locale id | Files |
|---|---|---|
| English | `en` | `locale/en.json`, `docs/DETAIL.md` |
| Simplified Chinese | `zh` | `locale/zh.json`, `docs/DETAIL.zh.md` |
| Traditional Chinese | `zh-TW` | `locale/zh-TW.json`, `docs/DETAIL.zh-TW.md` |

Any other language falls back to English through the locale chain (`zh-TW` → `zh` → `en`); language packs that add their own ids (for example the `dsh-locale-multilingual` bundle) are honoured by the same chain.

## Development

```
node tests/test-lane-quota.mjs   # host logic with a fake ctx/config (17 checks)
node tests/test-client.mjs       # client registration wiring without a browser (13 checks)
```

Both suites run in `.github/workflows/test.yml` on every push to `main` and every pull
request, on Node 22 and 24. Neither one calls a model or touches DSH: they exercise the
quota/backoff logic and the client registration against fakes, so they finish in under a
second.

## License

MIT
