# #2882: "Verbindet…" opens in the call's own box

Storybook, local only, `components-call-groupcallwidget--*`, taken with
`scripts/storybook-screenshot.mjs` (desktop 1280×800, phone 390×844, scale 2).
"Before" is dev without this change; "after" is the branch head.

| Pair | Story                                           | Before                                                                  | After                                                                                         |
| ---- | ----------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 01   | `connecting`, desktop, light                    | 420×174 card with two lines of text in the top left corner of the stage | the app's loader with "Verbindet…" in the call box, at the size and place the call then fills |
| 02   | `connecting-in-dark-scheme`, desktop, dark      | the same card, dark                                                     | the same box, dark                                                                            |
| 03   | `connecting-phone`, phone, light                | the card over the top of the page                                       | the whole screen, as the call itself                                                          |
| 04   | `connecting-phone` + `scheme:dark`, phone, dark | the card over the top of the page                                       | the whole screen, dark                                                                        |

## What the images show, and what they do not

- They show the connecting state before the call's address exists: the loader
  in the call's box instead of the corner card.
- They do not show the hand-over to the running call (in Storybook the call
  never becomes ready). The tests cover it in
  `src/components/call/__storybook__/groupCallHarness.test.tsx`:
    - the box keeps its width and height when the call arrives;
    - the loader stays the same DOM node from "Verbindet…" until the call
      runs, fades out once the widget is `ready`, and then leaves the DOM;
    - with `invitationPending` the address is held back until the invitation
      is out (#2864 b).
- While the invitation is still on its way, the loader's drawing stands still
  (`paused`). A screenshot cannot show stillness: the story
  `FEEDBACK/Loading › Paused` checks that its canvas does not change over
  600 ms, and `src/components/app/Loading.paused.test.tsx` that a paused
  loader asks for no animation frames and draws on once released.
- Live timing (flashes, the ring time at 1x and 4x CPU) is measured on Dev
  with this build served through request routing and recorded in the PR,
  not in these images.
