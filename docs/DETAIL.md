# dsh-subagent-lane-quota

Keeps subagent work inside the capacity of the backend behind it. Each model lane has its own cap; a spawn that hits a full lane waits with jitter, then refuses with an actionable message.

## What it enforces

- **Per-lane caps**: `gufo-35b` at most 3 live children (the lead is not counted, so 4 concurrent in total), `gufo-27b` 1, `aeon` 1.
- **Host-wide counting**: children are counted across every session; a child releases its slot when it ends.
- **Fan-out policy**: `workflow` / `ralph` batch tools are denied while enabled.
- **Unknown lanes are unrestricted**: a cloud provider or a model you did not list is never blocked.

## Behaviour

- A spawn's lane comes from its `provider`/`model` arguments, else the parent agent's route, else the default lane.
- When a lane is full, the call waits up to the configured maximum (default 20 s) with exponential backoff and random delays. It admits as soon as a slot frees; otherwise it fails with the lane, current usage and the remaining quota per lane.
- Parallel spawns in one step are serialized by per-call reservations, so a burst cannot overshoot a cap.
- `subagent/start` adds a child; `subagent/end` and `agent/disposed` release it. Counters are reseeded from live agents after a reload.

## Limits

- The wait is bounded; there is no unbounded queue.
- Workflow-internal fan-out is not pre-checked while `workflow` is allowed (it is denied entirely while the fan-out policy is on).
- Counters are in memory and rebuilt on restart.

## Configuration

Open **Plugins → dsh-subagent-lane-quota**. Every key is editable there with a short explanation, and values apply live. Quota and wait values are also documented in the package README.
