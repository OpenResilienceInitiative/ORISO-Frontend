# ADR-024: Case handover from the search — real card, select split button, visible consent

- Status: Accepted by the product owner (Frank, 2026-12-02, grilling session); technical review pending
- Date: 2026-12-02
- Owners: ORISO Frontend; UserService for the withdraw endpoint
- Decision scope: ORISO-Frontend session list, search and case-handover pane; UserService case-handover withdraw
- Related: ADR-002 (silent membership, reveal lifecycle, reason codes) in ORISO-Docs;
  FE#1725, FE#2040, FE#2494; PR #2708; issue #2710 (history after handover)

## Context

A counsellor who covers for an absent colleague searches an agency or a person and
then requests access to several cases at once. Testing on 1–2 Dec 2026 showed:

- The "Auswählen" control sat beside Mail/Video and was cut to "Auswä…".
- The Storybook evidence drew a hand-made stand-in card (black square instead of
  the Mail icon), against the rule "no hand-drawn stand-in rows" (2026-09-21).
  The app itself already renders search hits with the real `SessionListItemComponent`.
- After an agency search there are ~20 cards and no way to say "all cases of this
  counsellor"; every case had to be ticked one by one.
- On a phone there is no right pane, so after selecting a case there was no way to
  reach the reason step.
- Before the first selection the right pane was empty, which confused people.
- "Wartet auf Freigabe" was a truncated pill, and a wrong request could not be
  withdrawn: UserService only withdraws offers (PUSH), not requests (PULL).
- Of the three client-consent modes configured per reason in the Admin panel
  (`NONE`, `OPT_IN`, `OPT_OUT`) the reason step showed only `OPT_IN`, as a long sentence.

## Decision

1. **One card.** A search hit is the real session card. Name, avatar, kind, agency
   and date stay as in the list, and so do its colours: no handover-only fill or
   border, and the person's own avatar instead of the silent-member eye (Frank,
   2 Dec 2026), so read, unread, active and the contrast modes look as everywhere
   else. The last-message line never shows content for a locked case: it says who is
   who — "Ratsuchende:r · Berater:in: ‹Name›", built from the role words the menu
   already uses (Frank, 2 Dec 2026). With an appointment that line keeps one line
   (ellipsis) and the next appointment sits in the Mail row, left of Mail, as an
   outlined appointment split button (date and kind only for now; a long date ends
   in an ellipsis). Storybook stories use `runtimeSessionCard`, never a stand-in.
2. **Select split button.** Every case the counsellor can take over gets one row
   below the text with the select split button, the same atom and size as the
   appointment split button: checkbox + label "Fall auswählen" | chevron. Outlined when
   not chosen, tonal grey when chosen. The chevron menu offers "Alle Fälle von
   ‹Berater:in› auswählen", "Alle Fälle von ‹Ratsuchende:r› auswählen" (each with
   its role underneath) and "Auswahl aufheben". "Alle Fälle von …" matches only
   cases already loaded in the list and only those that can be selected.
3. **Only where it helps.** Group chats, Gesprächskreise and internal chats found by
   the same search stay ordinary cards with their own actions (join, open). The
   select row appears only on cases that can be handed over. The type filter keeps
   narrowing the list as before.
4. **States are the same button.** "Wartet auf Freigabe" and "Zugriff erteilt" are
   the same split button in its tonal variant (no own colours), with an icon. Pending: menu "Anfrage zurückziehen"
   (works with this release; UserService withdraw extended to PULL by the requester).
   Granted: menu "Fall öffnen".
5. **No appointment circle in the search.** The outlined appointment split button in
   the Mail row replaces the round mark at every width, also on cards of 340 px or
   less (there it gets its own row above the marks). Outside the search the list keeps
   its existing narrow-card behaviour (round mark instead of the appointment row).
6. **Help instead of an empty pane.** Until the first case is chosen, the right pane
   explains the step, worded for an agency search or a person search, with a short
   demo of the select split button (two loops, a still image under reduced motion).
7. **Circle Select carries the selection.** As soon as one case is chosen, the check
   circle in the search field becomes an active button with the case-handover icon
   and the count; it opens the reason step. This is the path on a phone and works the
   same on desktop. While the open search menu has a search to confirm, the check stays
   beside the circle, so a refined search is confirmed, not swallowed by the reason
   step (Shazia's review, 2 Dec 2026). "Mehrere auswählen" in the "Zugriff anfragen" menu is removed:
   the search already starts in selection mode.
8. **Consent mode visible per reason.** Each reason shows a small round mark with the
   Admin panel's icon (switch on = consent first, switch off = immediate with
   objection, silent = no prompt); hover, focus or tap shows one short sentence. On
   wide panes one word stands beside the icon.

## Options considered

### A. Keep the stand-in card and a separate search layout

Low effort today. Every later change to the card (icons, privacy line, states) has to
be repeated, and the evidence shows things the app does not render. Rejected.

### B. Checkbox attached to the appointment button (first attempt in #2708)

One row per card, but two meanings in one control, the chevron already belongs to the
appointment, and the checkbox disappeared on narrow cards. Rejected after review.

### C. Real card + separate select row + appointment in the Mail row (chosen)

Reuses existing atoms, keeps privacy (no message text), one place per meaning.
Costs one more row on cards with an appointment.

## Trade-off analysis

C trades a little height for clarity and reuse: the counsellor reads "who, which
appointment, chosen or not" without opening anything, and the select actions sit
where the appointment actions already are. "Alle Fälle von …" over loaded results
only keeps the frontend free of a new server query; a person with more cases than
the page holds needs a second page load. Withdrawing a request needs a server
change, accepted because a wrong request otherwise stays open with the asker.

## Consequences

- Easier: one card component for list and search; consistent states; a phone can
  finish a batch handover.
- Harder: the card's batch branch grows; tests must cover candidate vs. non-candidate
  hits in one list.
- Revisit: delegating appointment management (cancel or re-propose an absent
  colleague's appointment from the search) needs a counsellor setting "who may
  manage my appointments" (default: whole agency, individuals can be deselected) —
  separate issue. Label of `ASSIGNMENT_ENDED` ("Zuordnung beendet") is unclear to
  the product owner; renaming is open.

## Action items

1. [ ] Card: hidden text (one line with an appointment), appointment split button in the Mail row, select row, no circle in search — tests first.
2. [ ] Pending/granted split button; "Anfrage zurückziehen" wired to the extended withdraw endpoint.
3. [ ] UserService: withdraw for PULL by the requester (separate PR, merged and deployed together).
4. [ ] Help pane with demo; Circle Select with count; remove "Mehrere auswählen".
5. [ ] Consent marks in the reason step with Admin icons.
6. [ ] Stories on the real card; Cypress flow search → "Alle Fälle von …" → reason → grant.
7. [ ] Issue: appointment delegation setting and cancel/re-propose from the search.
