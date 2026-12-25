# ADR-023: Marks — where small icons sit, what they mean, whether they act

- Status: accepted (Frank, 1 Dec 2026)
- Context issue: [ORISO-Frontend#2640](https://github.com/OpenResilienceInitiative/ORISO-Frontend/issues/2640)

## Problem

Session cards, room headers and the Activity Timeline show many small round
icons. Some of them do something when clicked: Supervision opens the
supervision channel and Team-Chat opens the team discussion. Others only say
something, such as the Direkteinladung channel, the conversation kind or a
missed call. Today the two look and react alike: the same 32 px circle and the
same hover darkening. Some informative icons even show a hand cursor. Users
cannot tell what is clickable, and every new icon reinvents the choice.

## Decision

Every small icon ("mark") is exactly one of three kinds.

| Kind           | Element                          | Hover / cursor                      | Name                                                                   | Example                                                                                    |
| -------------- | -------------------------------- | ----------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| **Action**     | `<button>`                       | pointer, hover change, focus ring   | `aria-label` + `title`                                                 | Supervision, Team-Chat, ⋮, "+" in the header                                               |
| **Info**       | `<InfoMark>` (`span role="img"`) | default cursor, **no** hover change | `aria-label` + `title` (the tooltip says what it means and since when) | Direkteinladung channel, Supervision without a panel to open                               |
| **Decoration** | `aria-hidden="true"`             | inherits from its row               | the visible word next to it                                            | kind icon next to "Mail", call icon next to "Anruf verpasst", event icon in a timeline row |

Rules:

1. **An icon that does nothing never looks clickable.** No pointer, no hover
   change on its own. If its row is clickable, the row reacts as a whole; that
   is the row's affordance, not the icon's.
2. **An icon that acts is a real button.** If the action is not available, it
   is not rendered as a button at all; it becomes an Info mark (do not leave a
   button with only `aria-disabled`, which keeps the pointer).
3. **Every mark has a name.** Either its own `aria-label` + `title`, or a
   visible word next to it (then the icon is `aria-hidden`).
4. **Placement on a session card (trailing slot, left → right):** action marks,
   then info marks, then the kind (Mail / Live-Chat / Interna / Gesprächskreis)
   **last**. Nothing sits right of the kind. Marks never push into the message
   text: the text lines end before the marks (see the story
   "Mail — Supervision + Kanal + 3 Zeilen (Extremfall)").
5. **Room header:** the same three kinds. The conversation-type capsule is
   decoration (no pointer); the "+" and call buttons are actions.
6. **Activity Timeline:** the whole event row is the button. The event icon is
   decoration and carries no click and no name of its own; the row's title and
   preview name it.

## Enforcement

- `InfoMark` (`src/components/mark/InfoMark.tsx`) is the only way to render an
  informative round mark.
- ESLint (`package.json` → `no-restricted-syntax`) rejects:
    - an element with `role="img"` and an `onClick` (an Info mark that acts);
    - a non-button element using the round action class `teamDiscussionBadge`.
- Stories render each surface in its extreme case (long name, three lines of
  text, every mark at once, 390 px phone width) and their play tests measure it:
  marks are buttons or named `role="img"`, only buttons show a pointer, and the
  text does not run under the marks.

## Consequences

- New marks need one decision: action, info or decoration. The lint rule and
  the extreme-case stories catch the common mistakes.
- The kind icon's heavier variant on card hover stays: it reacts to the
  **card** hover, which is the row's affordance (rule 1).
