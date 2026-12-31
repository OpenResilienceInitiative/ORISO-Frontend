# Learnings

Reusable lessons from completed tasks. One concept per entry, newest first, keep each under 5 lines. Promote to AGENTS.md only if it applies to most future tasks.

Format:

```markdown
## YYYY-MM-DD <short title>

- Context: <task folder or area>
- Lesson: <what to do differently next time>
```

## 2026-12-23 — Recheck session ownership after each asynchronous login step

- A tab may change accounts during Matrix setup or a profile read. Confirm ownership again before writing or redirecting, and clear the loading screen only for the attempt that opened it. Test guest expiry with browsers that restore session cookies.

## 2026-12-22 — Focus a menu once it is visible

- A menu in a portal can mount hidden while its position is measured. Wait for visibility, then focus its first action. In a story let the menu move focus itself before sending Enter.

## 2026-12-22 — Keep the call room mounted during consent

- The call entry knows which screen owns its consent prompt. Pass that context to the callback because a passive effect can still see the previous screen when the room first mounts.
- Test the first render and a failed save followed by retry. Check the original room survives and the call only continues after the save succeeds.

## 2026-12-18 — Confirm only the submitted message

- Check the login at dispatch and on retry. Capture the account revision per attempt so a brief switch in another tab cancels the pending send while allowing a new click.
- Once Matrix accepts the event, keep its receipt. Confirming a cached event must leave text composed later intact. Exercise both the SDK handoff and the separate backend confirmation with delayed promises.
- When a page supersedes an access check, keep the access decision on the event path. The ordinary room batch enriches rows and cannot remove a denied room.

## 2026-12-18 — Reopening an archived conversation

- Context: An upload and its return to the list can outlive the current chat.
- Lesson: Bind pending sends to the account that opened the composer. Bind draft cleanup and navigation to that visit and cancel its timer on exit. Test both a silent login change and a switch away and back before the response.

## 2026-12-18 — Keep ownership through a live refresh

- Context: Conversation lists, delayed notifications and inactive groups
- Lesson: Capture the account when the list loads and check it before sending delayed room IDs. Commit rows and offsets together. When merging into existing rows, resume interrupted access checks for retained rooms outside the incoming page.

## 2026-12-18 — Recheck room reads when the list arrives

- Context: Conversation lists and Matrix message events
- Lesson: Test a room lookup that starts after the list request and finishes after its replacement. Retire old reads when replacing the rows. Apply message timestamps in the reducer so a listener cannot write back an old row.

## 2026-12-17 — Check HTTP status during API rollouts

- Context: Enquiry badge rollout and `fetchData`
- Lesson: Require an actual HTTP 404 or 405 before falling back. Match the status with `UNSUPPORTED_ROUTE_RESPONSE`, since a network error may have the same message and `CATCH_ALL_WITH_RESPONSE` would intercept normal 401 handling.

## 2026-10-08 — #1213 approved legal hierarchy reconciliation

- Context: #1213 legal hierarchy and profile modal integration.
- Lesson: Preserve the shared dialog hierarchy: own Beratungsstelle text first, then Träger text, otherwise the existing missing-text notice and configured address when available. Keep profile modal agency/topic snapshots isolated and reuse the existing raw-label legal-link provider without agency URL parameters.

## 2026-09-01 — do not un-ignore agent-task folders unless asked

- Context: #1213 (`docs/agent-tasks/` already ignored via `docs/agent-tasks/*`)
- Lesson: Leave new task folders gitignored. Do not add a `.gitignore` negation for the current task unless the user explicitly wants those docs in the PR.

## 2026-09-05 — Storybook FAIL-on-import is a disconnect, not a broken story

- Context: PR #1297 Storybook CI (`scripts/run-storybook-tests.mjs`)
- Lesson: When Chromium dies mid-collect, Vitest marks the file that was importing `.storybook/vitest.setup.ts` as FAIL (`Failed to fetch dynamically imported module`) even though every `play()` that ran passed. Treat that as infrastructure and retry. Do not latch `FAIL` / `Test Files n failed` as an assertion. The `url.pathToFileURL` Vite lines are noise on every run.

## 2026-09-04 — do not run Frontend `test:unit` and `build` together

- Context: #1194 enquiry phase (`docs/agent-tasks/2026-09-04_1194-enquiry-phase/`)
- Lesson: `test:unit` (6GB) plus `build` (8GB) in parallel can stall the last Vitest worker (TipTap `emojiInsert.test.tsx` GC thrash). Isolated, that file is 47ms. Run the two gates sequentially. Use `./node_modules/.bin/vitest`, not `npx vitest` (npx may fetch Vitest 5).

## 2026-08-31 — positional t() second args hide leftover English

- Context: `docs/agent-tasks/2026-08-30_issue-1154-i18n-consistency/` (#1154 audit)
- Lesson: After dropping `t(key, 'literal')`, still search for `t(key, variable)` whose variable holds DE/EN (preset labels, `phase.charAt(0)…`). A SLICE_FILES scan that only matches quoted literals will call the platform clean while those fallbacks still snap the UI.

## 2026-08-30 — Storybook retry must drain pipes before `close`

## 2026-12-22 — Check a missing live-chat name choice at each boundary

- Exercise an invite where the landing tenant allows typing and the invite tenant has no setting. Check the original generated name still works. Keep test fixtures explicit about which tenant enabled a feature.

## 2026-08-02 — PR screenshots need a non-ignored docs path

- Context: #834 Threads list plain preview (`docs/agent-tasks/` is covered by `docs/*` ignore)
- Lesson: Put PR-attached screenshots under an allowed path such as `docs/storybook/…` (or add a gitignore negation for the task folder) so raw GitHub image URLs work in the PR body.

## 2026-08-02 — Element Call warm-up must release parent MediaStream

- Context: `docs/cursor-orchestrator/2026-08-02_camera-activation-bug/` (gitignored under `docs/*`)
- Lesson: If SessionMenu/`getUserMedia` warms permissions for Element Call, stop tracks immediately. Do not leave `__preRequestedMediaStream` for FloatingCallWidget when `usesElementCall` is always true — that orphans live tracks and breaks re-join after leave/refresh.

## 2026-07-28 — cutover guards must scan auxiliary frontend surfaces

- Context: `docs/cursor-orchestrator/2026-07-28_remove-storybook-rocketchat/`
- Lesson: Provider-removal contracts must include Storybook, fixtures, and tracked backup files; production-source scans alone can leave retired runtime assumptions behind.

## 2026-07-14 — orchestration docs must match git-workflow base

- Context: `docs/cursor-orchestrator/2026-07-14_pr-385-review-cursor-docs/` (PR #385 review)
- Lesson: Keep `goal-loop`, `pr-prep`, `AGENTS.md`, and `git-workflow.mdc` on the same base (`dev`). (Corrected 2026-10-28: `pre-dev` is the Pre-Dev _server's_ branch, never a PR base; `.github/workflows/pr-base-check.yml` enforces it.) If orchestration writes under `docs/cursor-orchestrator/`, add a `.gitignore` negation or the trail cannot be committed.

## 2026-07-14 — Storybook Vite + MUI `styled_default`

Blank Storybook canvas with `styled_default is not a function` is a Vite prebundle race around `@emotion/styled` / `@mui/material`. Fix: early `import '@mui/material/styles/styled'` in `.storybook/preview.tsx`, `optimizeDeps.include` for emotion/MUI in `.storybook/main.ts`, and clear `node_modules/.cache/storybook` after changing those.

## 2026-07-10 — JS-driven widget size vs CSS min-height

When a call (or other) widget sets `width`/`height` via inline styles for resize/auto-fit, a stylesheet `min-height` on the same element can silently win and break aspect ratio. Prefer `min-height: 0` (or matching the JS min) when size is state-driven.

## 2026-07-11 — CallManager.endCall reentrancy

`matrixCall.hangup()` can synchronously emit `state: ended`, which calls `endCall()` again. Clearing `currentCall` only at the end lets the outer frame read `null.matrixCall`. Snapshot the call, set `currentCall = null` first, then hang up / tear down using the snapshot.

## 2026-07-12 — TipTap empty composer vs HTML trim

TipTap empty docs are markup like `<p></p>`. Using `!composerText.trim()` for “empty” blocks edit-last and similar guards. Prefer plain-text extraction (`textContent` / shared strip helpers).

## 2026-07-12 — Browser shortcut conflicts need capture phase

App handlers for Cmd/Ctrl+F, Cmd/Ctrl+Shift+N, Cmd/Ctrl+K must listen in the capture phase and `preventDefault()` before the browser’s default Find / New Window / etc. Bubble-phase listeners are too late. Also set `activeInTextInput: true` when the action must work with the composer focused.

## 2026-07-08 — matrix-js-sdk production logging

`matrix-js-sdk` defaults child loggers to `DEBUG`, so `FetchHttpApi` sync lines appear even when app `console.log` calls are removed. Call `logger.setLevel('error')` at startup and patch `getChild` so child namespaces inherit the same level; pass `logger` into every `createClient` call.

## 2026-10-09 — memory-only practice status

A persisted step marker cannot reconstruct a fictional case that lives only in memory. Offer a truthful fresh-start state after interruption unless both the case and progress can be restored safely; leave ordinary tutorial resume semantics separate.
