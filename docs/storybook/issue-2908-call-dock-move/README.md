# #2908: move the minimised call, call glass

Stories: `Components/Call/Call states` (Minimized Moved, Minimized Moved Phone 390,
Minimized Keyboard Move, Minimized Glass Dark, Minimized Glass High Contrast) and
the docs page `Call/Glass` (`src/components/designTokens/CallGlass.mdx`).
Import: `MinimizedCallDock` from `src/components/call/states/MinimizedCallDock.tsx`
(via `DockedCall`); glass via `@include call-glass` from
`src/resources/styles/_callGlass.scss`.

| Before (base bb730235e)    | After                             |
| -------------------------- | --------------------------------- |
| `before-rest-desktop.png`  | `after-rest-desktop.png`          |
| `before-rest-phone390.png` | `after-rest-phone390.png`         |
| `before-dark-desktop.png`  | `after-dark-desktop.png`          |
| (could not be moved)       | `after-moved-desktop.png`         |
| (could not be moved)       | `after-moved-phone390.png`        |
| (white, not glass)         | `after-high-contrast-desktop.png` |

Checks run locally:

- `MinimizedCallDock.move.test.tsx` (9) and `dockPosition.test.ts` (5): drag, snap,
  threshold, place kept per call and clamped to a smaller screen, keyboard move
  mode (arrows, Shift, Enter, Escape), screen-reader announcement.
- Storybook play tests, all 36 call-state stories plus `Call/Glass`: 44 px hit area
  across the grip (also on a 390 px phone, where the grip is drawn 20 px wide),
  86% glass veil with `blur(24px)`, 2 px active ring while held, opaque with a
  1 px edge in high contrast. Accessibility: no violations.
- Red first: the move tests failed before the hook existed; the keyboard story
  caught the slide-in replaying after a drop; the phone hit-area check failed
  until the grip sat above the avatar.

Not checked here: a real touch device, and the Element Call proof page itself
(`harness/callGlass.html` is added by CI from ORISO-ElementCall; locally the story
shows how to add it).
