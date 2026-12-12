# AGENTS.md

Guidance for AI maintainers. The owner delegates changes to agents; follow these rules so a
later session can pick the repository up without breaking what already works.

## Before every push

1. Run both suites and make sure they pass:

   ```
   node tests/test-lane-quota.mjs   # host logic (17 checks)
   node tests/test-client.mjs       # client registration wiring (13 checks)
   ```

   CI runs the same two files on Node 22 and 24 for every push and pull request. CI is a
   second pair of eyes, not a substitute: a red run after you push means `main` is broken.

2. Syntax-check the runtime files: `node --check index.js` and `node --check client.js`.

3. If behaviour, configuration keys, or locales changed, update `CHANGELOG.md` in the same
   commit.

## Identity strings (breaking when changed)

These are all `dsh-subagent-lane-quota` and must stay identical:

- `package.json` `name`
- `cordis.patch.yml` row `id` and `name`
- `client.js` `NS`, `window.__ModuleLoader__.load({ id })`, slot registration `key`
- the settings namespace the card reads (`configForms.get(NS)`)

The card's locale namespace is `dsh-subagent-lane-quota-card`. Changing any of these breaks
already-saved settings or the card's slot registration.

## Locale rules

- Keep `locale/{en,zh,zh-TW}.json` and `docs/DETAIL{, .zh, .zh-TW}.md` in sync:
  `en` = English, `zh` = Simplified Chinese (DSH's `zh` / `zh-CN`), `zh-TW` = Traditional
  Chinese (language packs). Any other language falls back to English through the locale
  chain (`zh-TW` → `zh` → `en`).
- The card dictionaries in `client.js` (`DICT`) use the same three ids, and every id must
  carry the same key set. Add a key to all three, not one.
- `Config` field `.description()` strings are schema text and are not localized; keep them
  short and factual.

## Working on DSH

- The bundle is installed from this directory as a `link:` into the profile. Host changes
  apply on plugin reload; **client changes need a DSH restart** because the browser module
  is cached per process.
- Install with `plugin_manager install_bundle` (asks for approval). Never hand-edit the
  profile's `package.json` or `cordis.patch.yml`.
- The bundle patch also sets `subagent.maxActiveSubagents = 5`, `maxDepth = 1`, and enables
  model-selection routes for `gufo-35b` / `gufo-27b` / `aeon`. Do not remove those without
  asking the owner; they are the safety net behind the lane quotas.

## Release

1. Bump `package.json` `version`.
2. Move the `CHANGELOG.md` entries under a new version heading.
3. Commit `chore(release): vX.Y.Z`.
4. `git tag -a vX.Y.Z -m "dsh-subagent-lane-quota vX.Y.Z"`, then push `main` and tags.
5. Create the GitHub Release from the tag with the changelog entry as its body.

Never commit secrets or tokens; pushes use a deploy key scoped to this repository.
