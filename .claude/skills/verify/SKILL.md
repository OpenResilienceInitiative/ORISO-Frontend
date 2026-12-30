---
name: verify
description: Verify an ORISO-Frontend change or QA-internal issue end to end before claiming it works. Use after any code change here, before opening or updating a PR, and when testing an issue on Dev.
---

# Verify ORISO-Frontend

Goal: evidence that the behaviour in the issue's **Goal** happens, not only that tests are green.

## 1. Pick the levels

Run every level your change reaches, cheapest first. Say in the PR which ones ran.

| Change | Levels |
| --- | --- |
| Logic, hooks, API mapping | 2 |
| Anything visible | 2, 3, 4 |
| Login, routing, registration, live chat, anything needing real data | 2, 4, 5 |
| QA-internal check without a code change | 5 |

## 2. Unit tests

```bash
npm ci --legacy-peer-deps            # once
npx vitest run --project unit <changed test files>
```

For a bug, write the test first and watch it fail without the fix.
Before a PR: `npm run test:unit && npm run lint:scripts && npm run lint:style && npm run build`.

## 3. Storybook (component behaviour and pictures)

```bash
export PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers   # only in Claude cloud sessions
npm run generate:icon-catalog
npx vitest run --project storybook <changed stories>
```

- `Failed to fetch dynamically imported module` on the first run is a cold cache: run it again.
- `generate:icon-catalog` rewrites `src/components/IconCatalog/iconCatalog.generated.json`; do not commit that unless you changed icons.
- Pictures: `npm run storybook` in the background, then `npm run storybook:screenshot -- <story-id> out.png [--viewport phone] [--globals scheme:dark]`.

## 4. Your build inside the real Dev site

Tests an unmerged change against the real Dev backend. Nothing is deployed: only your browser gets your files.
Several agents on one machine need their own `git worktree` each: `build/` is shared otherwise.


```bash
REACT_APP_BUILD_COMMIT=$(git rev-parse HEAD) npm run build      # again after every edit
node .claude/skills/verify/dev-overlay.mjs /login /tmp/after.png --expect "<text of your change>"
node .claude/skills/verify/dev-overlay.mjs /login /tmp/before.png --live
```

Exit code 0 is required, but it is not the proof: read both pictures. `notes` lists 4xx answers and console errors; explain any your change touches.

Signed in (one command, so the file path is not lost between calls):

```bash
out=$(cd /tmp && timeout 150 test-access session open oriso/dev/<account> | tail -1) &&
state=$(node -p 'JSON.parse(process.argv[1]).storageState' "$out") &&
node .claude/skills/verify/dev-overlay.mjs <path> /tmp/after.png --state "$state"; rm -rf "$(dirname "${state:?}")"
```

- `test-access list` shows accounts; take `provisioningStatus: ready`. The session lasts 15 minutes.
- The state file is a credential: never print, copy or commit it.
- Accounts are shared by many sessions working at the same time. Never change their password, second factor or settings for good, put your issue number into data you create, and remove it afterwards.
- `machine gateway returned invalid JSON` means this session cannot reach the broker's per-account routes. That is not a product bug: ask a session where it works, or report NOT VERIFIED.

For clicks, copy the script next to itself, add Playwright steps before the screenshot, and do not commit the copy. For two roles use one browser context per account.

The overlay cannot verify security headers (CSP, framing, referrer) or service workers: report those as NOT VERIFIED.

## 5. QA internal: check what Dev serves

Dev (`https://dev.oriso.org`) serves merged `dev`, but not necessarily the newest commit. `--live` prints the deployed commit as `buildCommit` (also the label on the login page).

```bash
git fetch origin dev <deployed-sha>
git merge-base --is-ancestor <merge-sha-of-the-fix> <deployed-sha>; echo $?
```

`0`: deployed. `1`: report "not yet on Dev", not FAIL. Anything else: the check itself failed (shallow clone: `git fetch --deepen 500 origin dev`).
This says nothing about the backend services; if the behaviour depends on one and you cannot confirm its version, say so.
Then follow the issue's Goal step by step with `--live`, once per acceptance criterion, for each role it names.

## 6. Report

In the PR (or the issue for QA): each acceptance criterion with PASS, FAIL or NOT VERIFIED, where it ran (unit, Storybook, local build on Dev backend, Dev), and pictures.
Commit pictures under `docs/storybook/issue-<nr>-<slug>/` (see `AGENTS.md`), show them in the chat before pushing.

Never write PASS for something you did not watch. A skipped or blocked check is NOT VERIFIED.

## Cannot be verified from a cloud session

Push notifications to real devices, native iOS/Android behaviour, real camera or microphone quality, delivery to real mail providers, anything on Pre-Dev or production (needs Frank's explicit go-ahead).
