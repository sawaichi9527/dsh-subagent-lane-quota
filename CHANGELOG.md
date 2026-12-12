# Changelog

All notable changes to this project are documented here. Versions follow SemVer;
a tag `v<version>` marks a release.

## 1.0.0 — 2026-12-12

First stable release.

- Per-model lane quotas for subagents: `gufo-35b` 3, `gufo-27b` 1, `aeon` 1 (plus a
  `defaultLane` for unrouted spawns). Unknown lanes (cloud providers) stay unrestricted.
- Host-wide counting across sessions; a child releases its slot on `subagent/end` or
  `agent/disposed`, and counters are reseeded from live agents after a reload.
- Bounded admission with full-jitter exponential backoff: a spawn waits up to
  `waitMaxMs` (default 20 s), then fails with the lane, current usage and the remaining
  quota per lane.
- Parallel spawns in one step are serialized by per-call reservations so a burst cannot
  overshoot a cap.
- Optional `workflow` / `ralph` fan-out denial (`disableWorkflow`, on by default).
- Settings card on the Plugins page with a short explanation per parameter; values are
  `Volatile` and apply without a restart.
- Bundle patch: `subagent.maxActiveSubagents = 5`, `maxDepth = 1`, and model-selection
  routes for the three lanes.
- Locales: English, Simplified Chinese (`zh`) and Traditional Chinese (`zh-TW`) metadata,
  detail documents and card copy; other languages fall back through the locale chain.
- Tests: 17 host checks and 13 client-wiring checks (`node tests/*.mjs`).
