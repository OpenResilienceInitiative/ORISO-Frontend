# AGENTS.md

## Parent Router First

- This file is a repo-local supplement for `ORISO-Frontend`.
- In the ORISO multi-repo Cursor workspace, load the parent map at `../AGENTS.md` first.
  `PROJECT_ORISO_ROOT` is that parent directory (sibling of this repo).
- If this repository is cloned alone (no parent workspace), skip `../AGENTS.md` and use this file plus the commands below.
- Keep durable cross-project ORISO rules in the parent workspace `AGENTS.md`, `ARCHITECTURE.md`, and parent `.cursor/` skills/agents — not duplicated here.

## Orchestration

- For non-trivial tasks, or whenever the user says "loop", run the `goal-loop` skill: intake → plan → iterate think/implement/verify until acceptance criteria pass → regression-check → pr-prep.
- **New** task docs: `docs/agent-tasks/YYYY-MM-DD_short-feature-name/`. Legacy folders under `docs/cursor-orchestrator/` are historical — do not add new tasks there.
- Delegate broad exploration to the `codebase-explorer` subagent, planning to `planner`, post-implementation validation to `verifier`, and touched-scope security review to `security-auditor`.
- Stop for confirmation before: credentials, external service setup, destructive commands, and opening/updating a PR.
- Capture reusable lessons in `.learnings/LEARNINGS.md`; promote to this file only if broadly applicable.

## Context First

- Treat `dev` as the normal integration branch for ORISO feature PRs unless the task says otherwise.
- Before non-trivial changes, skim `.understand-anything/README.md` and `.understand-anything/ARCHITECTURE.md` for fast repo context. The generated graph is not committed: browse it at https://understand.oriso.org/ or fetch it as described in the README's Knowledge Graph section, and compare `gitCommitHash` in its `meta.json` with `origin/dev` before relying on it.
- Use `CONTEXT.md` for Activity Timeline and notification vocabulary; avoid inventing parallel terms.

## Frontend Rules

- Keep behavior in shared hooks/utilities when multiple screens need the same state, route, selection, or formatting logic.
- Reuse existing design tokens, Sass mixins, and component patterns. Avoid one-off hardcoded CSS for controls, active list states, focus rings, and responsive layout.
- Preserve Matrix/chat/draft privacy boundaries. Do not move plaintext previews or draft contents into server-visible state.
- UI changes need accessible focus/keyboard behavior and should not rely on color alone.
- Outlines and selection rings follow one contract: selected at rest = 1 px quiet ring (`list-group-active`), selected + focused = 2 px in `--m3-primary` (`list-group-active-focused`), same box size; a control in a bordered box's corner stays inside the line with a matching inner corner. When a story shows a ring or a control inside an outline, assert it with `.storybook/outlineAssertions.ts` (`expectSelectionRing`, `expectInsideOutline`); `src/resources/styles/outlineSelectionContract.test.ts` guards the mixins and ratchets literal ring colours and ringless `:focus-visible` (its baseline only shrinks).

## Waiting rooms: one frame, one bar, one gate

Every screen where a person waits to get in — after "Registrieren", group
invitation, self-help group, live chat, call entry — is built from the same
three parts. Do not write a fourth.

- **Frame:** `WaitingRoomFrame` (`src/components/waitingRoom/`). No
  hand-written `StageLayout` and no direct `Stage` import in a waiting room.
- **Bar:** `RegistrationFooter`. No own fixed bar, no own spacer.
- **Layout:** `WaitingRoomTemplate` (`src/components/waitingRoom/`), taken
  from the live-chat room: headline, status line, the middle (cards, or a
  waiting component such as the self-help countdown), a quiet row, the bar.
  Consent slides into the bar via `WaitingRoomConsentPanel` (waving hand,
  checkbox bound to the words, decline X). Proportions come from the live
  chat; do not re-lay a room by hand.
- **Button:** `HandoverGateButton`. Its fill shows real progress only — for
  the registration handover that is `handoverProgress` milestones. Never a
  timer, never a fixed value.
- **Proof:** every waiting-room story runs `expectWaitingRoomLayout`
  (`waitingRoomLayoutContract.ts`). If it fails, fix the layout, not the
  contract. Change the contract only with the product owner's approval and
  say so in the PR.
- **After "Registrieren"** the person sees one screen on both sides of the
  document load (#1219). Keep the load — it is how browsers offer to save the
  password (#1208) — and keep both sides identical instead.

## Notices in a chat: one info card, nothing new

A fact the platform reports inside a conversation — a call started or ended,
a redaction removed, an asker deleted — is one component. Do not design a
fifth notice.

- **Platform notice:** `ChatSystemMessageCard` (`src/components/message/`):
  the ordinary incoming-message anatomy with the round info icon. Title =
  what happened, subtitle "von <Name>", one short sentence in the bubble.
  Examples: `CallTimelineSystemMessage`, `DeletedAskerNotice`.
- **An appointment is the counsellor's message, not a platform notice**
  (product owner, 2 Dec 2026, #2733). `AppointmentNoticeMessage` uses the
  same card with the author's avatar (`avatar` prop) instead of the info
  icon: the counsellor who set, moved or cancelled it sees it on their own
  side (right, no "von"); everyone else sees it from that counsellor (left,
  their avatar, "von <Name>").
- **Carimat** (`CarimatMessageFrame`, `ErstantwortSequence`) is the chatbot:
  guides, onboarding, step by step. Never for a platform fact.
- **`SystemMessage`** is the skeleton and icon source behind the card, not a
  design for new notices. No reply quotes, custom cards or banners as notices.
- **Before building:** Storybook "Chat/System messages/Inventory". Product
  owner's decision, 24 Nov 2026 (#2494 \*9).

## Session cards: one card, no context colours

A conversation shows up as a session card wherever it is listed — the session
list, the handover search, supervision, a picker. It is one card. A context
changes what the card says or which button it carries, never how it looks.

- **Card:** every context renders the real `SessionListItemComponent` (in
  stories: `RuntimeSessionCard`, `src/components/sessionsListItem/__storybook__/`).
  No hand-built copy from `SessionCardBody` and class names.
- **No context colours:** no own fill, border, text colour or avatar for a mode.
  The card takes the list's colour for its state (read, unread, open). A locked
  or searched case is still an ordinary card. The one exception, until #2721
  lands: the silent-member eye (ADR-002) in the avatar slot.
- **Buttons:** only through `SplitButton` variants (`outlined`, `tonal`,
  `primary`). Do not repaint a segment; fade a control only when it is disabled.
- **Text:** every line ends in an ellipsis inside the card; nothing overlaps
  the action, the marks or a button.
- **Proof:** every story that shows cards in a special mode runs
  `expectOrdinarySessionCard` (`.storybook/sessionCardContract.ts`). If it
  fails, fix the card, not the contract.
- **Before building:** look at the card in Storybook ("Components/Session/List/
  SessionListItem"); the mode you need is usually there already.

## Error messages: one pop-up, nothing new

A failed action is reported in exactly one way (Frank, 9 Dec 2026, #2322).

- **Pop-up:** `errorSnackbarEntry` (`src/components/m3Snackbar/`) on
  `appSnackbarStack`: the M3 snackbar with `tone="error"`, title, one short
  sentence, outline glyph, close ✕. It stays until dismissed and is an alert.
- **Never:** the legacy notification toast (`NOTIFICATION_TYPE_ERROR`, the
  filled magenta X from `icons/x.svg`), a filled error glyph, or an own error
  box (`<Alert severity="error">`, a red card in the page).
- **Gate:** `npm run test:error-surfaces` (part of `lint:scripts`) counts the
  old designs per file; the baseline `scripts/error-surface-baseline.json`
  only shrinks. After replacing old ones run `npm run lint:error-surfaces:update`.
- **Before building:** Storybook "Design principles/Error messages".

## Call moments and notices: one card, one handset

Someone rings, waits, knocks or is turned away: that is a call moment, and it
has one design (product owner, 11 Dec 2026, FE#2926). Do not design another.

- **Rules first:** Storybook "Design principles/Call moments"
  (`src/designPrinciples/CallMoments.mdx`). It lists every moment, its
  component and its story.
- **Decision = handset:** `CallFab` (`src/components/call/callFab/`).
  `answer` = handset on `--m3-on-surface` (yes, let in, knock again);
  `hangup` = handset turned down on `--m3-error-container` (no, stop
  waiting). Never a text link for a call decision. In a `M3Dialog` footer:
  an action with `call: 'hangup' | 'answer'`.
- **Ground:** `--m3-surface-container-high` for every call card and pop-up
  notice. Dark mode comes from the tokens only.
- **Icons:** only from `src/resources/img/icons/` (`call.svg`,
  `modality-video.svg`, `modality-chat.svg`, `case_handover_200_24px.svg`, …).
- **Short confirmations** ("Gespeichert", a short error) go to `M3Snackbar`;
  pop-up notices (`Notification.tsx`) are for things that need attention.
- **New moment?** Reuse the card layout (head with label and quiet pill,
  person row with handsets right, optional foot and body) and add a row to
  the table on the rules page in the same PR. Stories in light and dark.

## UI baselines set by the product owner

- **Waiting-room step cards are a carousel with arrows and dots** (registration,
  live chat, self-help group information; `HandoverCarousel`). Do not convert
  them to a static grid or size them so all cards fit side by side without the
  product owner. Baseline and rules: Storybook "Design principles/Card
  carousel" (`src/designPrinciples/CardCarousel.mdx`): 1.5 cards at 1440,
  same size on screen at any zoom (`vw`), width fixed and height adapts
  (picture cropped, never text), no dead white above the bar.

## Validation

- Prefer red-green TDD for behavior changes: add or update the smallest test that would fail without the fix, then implement.
- Useful commands (CI Node **18**; install with `npm ci --legacy-peer-deps`):
    - `npm run test:unit`
    - `npm run lint:scripts`
    - `npm run lint:style`
    - `npm run build`
- From this repository root (multi-repo workspace only):
  `REPO=ORISO-Frontend ../scripts/harness/verify-fast.sh` (or `verify-full.sh`).
- From `PROJECT_ORISO_ROOT`:
  `REPO=ORISO-Frontend ./scripts/harness/verify-fast.sh`.
- Standalone Frontend clone: use the `npm run …` commands above (no workspace harness).
- **Hard gate before opening a PR:** `npm run test:unit`, `npm run lint:scripts`, `npm run lint:style`, and `npm run build` must pass. A PR without this passing output is not done.
- For changes that need a running backend, use the canonical repo integration tests plus any workspace e2e flow that actually exists — do not cite `make verify` unless a real Makefile is added.
- The narrowest-relevant-command shortcut applies to intermediate iterations only. If the final gate is blocked by pre-existing unrelated failures, state the blocker precisely in the PR body.

## Review Expectations

- Cursor should compare PRs against `origin/dev` for normal ORISO feature work.
- CodeRabbit is optional/manual and should not be treated as the primary automated reviewer.
- Automated review should flag missing tests, duplicated UI architecture, unsafe privacy changes, and mergeability risks.
- Only auto-fix issues that are clearly scoped and testable. Leave architectural or ambiguous changes as review comments.

## AI agent delivery rules

Binding for every AI coding agent working in this repository. Canonical text and
rationale: `ORISO-Docs/oriso-platform/coding-standards.mdx` (section "AI agent
delivery rules"). Summary:

- **An agent never merges its own pull request.** Not on green CI, not on "finish
  it", not for chores or test-only changes. Delivery ends at: verified → PR open
  with evidence and a reviewer test plan → reviewers requested → issue
  `In review`. Merge only on an explicit, per-PR instruction naming that PR.
- **Request reviewers in the same step that opens the PR.** A PR without
  requested reviewers is not open for review.
- **Branches:** open PRs against `dev`; `main` is the release branch, and agents
  never target it (releases are done by Hassan). `ORISO-E2E` also opens PRs
  against `dev`, and its end-to-end tests run against the Dev environment and
  in the nightly runs (Frank, 2 Dec 2026; this replaced "integrates into
  `pre-dev`").
- **Pre-Dev changes need explicit authorization.** Deploying images, mutating
  config or data on the Pre-Dev server only happens with an explicit per-task
  instruction from Frank that names Pre-Dev. Read-only inspection is fine.
- **Restore what you borrowed.** Record image reference _and_ `imagePullPolicy`
  before swapping anything on Pre-Dev, put both back before reporting done, and
  say so in the report.
- **State where it was verified** in every PR body — environment and image, or
  plainly "local only".
- **Attach visual proof of what you did to the issue and the PR.** Any change a
  reviewer could look at — UI, layout, copy, icons, states — ships with
  screenshots, not just a prose claim. Capture them from Storybook when the
  changed components have stories (no backend needed, and it is reproducible by
  the reviewer); use the running app only when the change needs live data.
  Commit the images under `docs/storybook/issue-<number>-<slug>/` following the
  existing `NN-before-*.png` / `NN-after-*.png` convention, put them in the PR
  body (embedded, or linked to the committed files where the environment cannot
  embed images), and post the same evidence as an issue comment. Include a
  **before** shot whenever the change fixes something visible — an "after"
  alone does not show that anything was wrong. Label each image with what it
  actually proves, and do not imply a screenshot demonstrates behaviour it
  cannot show; say which parts are covered by tests instead.
- **Take Storybook screenshots only with `scripts/storybook-screenshot.mjs`;
  never send an error page.** `npm run storybook:screenshot -- <story-id>
<out.png> --viewport phone --globals scheme:dark` waits for the story and its
  play function, and exits non-zero without writing a file when Storybook shows
  its red error page, "No Preview" or an empty root. It retries after a reload
  to ride out HMR while you are still editing. On failure, fix the cause (often
  a `Foo.ts` next to `Foo.tsx` — Vite takes `.ts` first, `test:ts-tsx-pairs`
  blocks new pairs — or a missing provider); do not shoot around it.
- **Never claim a job is done on evidence you did not produce.** If a job needs a
  live environment you cannot reach, say so plainly in the PR and the issue, and
  leave a runnable verification script for a human instead of a completion tick.
- **Translations: always add new UI text to every locale yourself** (de, en,
  fr, ru, tr, ti; `de@informal` only when it differs). Never ask whether or who
  translates; native review comes later (Frank, 2 Dec 2026).
- **Show progress in the chat, before you push:** every visual change goes
  into the chat with the person as screenshots, desktop and mobile, each with
  one or two sentences on what it shows and how it behaves (what a click does,
  what differs between desktop and mobile). A multi-step flow gets one
  screenshot per step (a short video where the environment allows). Push only
  after the person has seen them. The PR and issue still get the images (rule
  above), but a link there does not replace the chat: cloud sessions cannot
  embed images in GitHub text (Frank, 2 Dec 2026).
- **Build on the newest design, never overwrite it.** Before you change a
  screen, list the open PRs that touch the same files
  (`gh api repos/<owner>/<repo>/pulls?state=open`, then their files). If one is
  not merged yet, base your branch on it (merge it in) instead of on `dev`.
  Never take an older story or component from `dev` as the template when a
  newer one is in an open PR; on a conflict keep the newer design and add your
  change on top. Name the PR you built on in your PR (Frank, 2 Dec 2026).

## Writing issues and pull requests

Binding for every AI agent. These rules govern _where_ text goes and _whose_
text may be changed. They do not relax the delivery rules above.

- **Machine detail belongs in fenced code blocks, and gets redacted first.**
  Scanner output, dependency trees, stack traces, failing job logs, resolved
  versions, config excerpts: put them inside a fenced block. Strip credentials,
  tokens, connection strings, personal data and anything else sensitive before
  pasting — a fenced block controls formatting, not disclosure. A human skimming
  the ticket must be able to skip the block and still understand the point.
  Prose outside the block stays short and in plain language.
- **Write findings into the description, not into another comment.** A comment
  is for a decision or a question that needs a person. Analysis, cause, status
  and evidence belong in the issue or pull request description, where the next
  reader finds them without scrolling a thread. Prefer updating the description
  over adding a third, fourth, fifth comment.
  The visual-proof rule above is the one exception: screenshots go in the pull
  request body _and_ as an issue comment, because that is where reviewers look
  for them.
- **Lead with the business or end-user effect.** Before any technical detail,
  two or three plain sentences: what does not work for whom, and what that
  costs. Write it so a non-engineer stakeholder can act on it. English, short.
- **You may edit descriptions — but not everyone's.**

    | Description author                                  | May an agent rewrite it?                                                        |
    | --------------------------------------------------- | ------------------------------------------------------------------------------- |
    | `Storypapst`, `kiodreambau`                         | Yes — rewrite, restructure, correct, extend                                     |
    | `BjoernLudwig`, `HelenaSKloeckner`, any other human | No — leave their wording untouched; append a clearly separated section below it |

- **Adding an analysis to someone's bug report** — the ticket says "X is
  broken" and you found out why:
    1. Keep the original report as written.
    2. Add the plain-language cause, two or three sentences.
    3. Put the technical evidence under it, in a code block.
    4. Link the pull request, run or ticket that proves it.
       If the description was corrected rather than extended, say so in one line
       so the change is not silent.
- **Link the ticket you found.** If an issue already covers the problem,
  reference it rather than restating it, and add your findings there.
- **Duplicates: decide, never leave both drifting.** Name in the description
  which ticket survives. A ticket that came back from Caritas — raised by
  `BjoernLudwig` or `HelenaSKloeckner` — is the one that stays open. Close the
  agent-created duplicate against it and link the survivor.

## Agent skills

For Matt Pocock engineering workflows, apply the **Parent Router First** rules above. In a multi-repo workspace, load `../AGENTS.md` first, then resolve `~/.config/agent-routing/paths.env` (if it exists) and follow `${PROJECT_ORISO_ROOT}/AGENTS.md`. In a standalone clone, skip `../AGENTS.md` and `paths.env` and use the local adapters below directly. Reuse shared installed skills; load these adapters on demand.

### Issue tracker

GitHub Issues in `OpenResilienceInitiative/ORISO-Frontend`. See `docs/agents/issue-tracker.md`.

### Triage labels

Reuse existing labels; leave unmapped roles unchanged. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context; shared knowledge stays in the project Core. See `docs/agents/domain.md`.

<!-- BEGIN:storybook-skills -->
<!-- Storybook updates this section on upgrade. Remove both markers to keep your own edits. -->

## Storybook

For every change to how the UI looks (you create, change, or delete a component, story, style, theme, or design token), follow these steps in order. Each step has a Storybook skill. First invoke the skills of all the steps, before you edit any file. Then follow each skill at its step.

1. `component-docs`: look up the components to reuse, with their props and usage examples, before you edit any file. Also when the user asks about a component's props, API, or usage.
2. `write-stories`: every component you create or change gets stories.
3. `test-stories`: run the story tests after every change, the way this skill says, never with a `package.json` test script, and fix what fails. Also when the user asks to run or fix story tests.
4. `ui-review`: publish a review that shows the user what changed, as your last step. Also when the user asks to see components or stories.

<!-- END:storybook-skills -->
