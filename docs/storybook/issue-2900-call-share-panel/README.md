# #2900: the share panel looks like the call's menus

Storybook, local only, `components-call-share-call-by-link--*`, taken with
`scripts/storybook-screenshot.mjs` (desktop 1280×800 at scale 2, phone 375×812).
"Before" is dev without this change, "after" is the branch head.

| Pair | Story and globals                  | Before                                                                                      | After                                                                                                                                          |
| ---- | ---------------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 01   | `popover-default`, light           | 16px corners, 16px title, the knock switch in a bordered card with a door icon, small hints | 28px corners, a bold 17px title row, sections divided by a hairline, a flat 52px row with a 17/22 label and a 13/18 hint, as the call's ⋮ menu |
| 02   | `popover-default`, `scheme:dark`   | the panel has the canvas colour and hardly stands out                                       | a raised surface (`--m3-surface-container-high`), as the call's menu on a dark canvas                                                          |
| 03   | `popover-default`, `contrast:high` | no edge                                                                                     | the edge is drawn (`--m3-outline`), as the call's menus in medium and high contrast                                                            |
| 04   | `phone-sheet-375`, light           | the bottom sheet with the old rows                                                          | the same sections, rows and type in the bottom sheet                                                                                           |
| 05   | `phone-sheet-375`, `scheme:dark`   | the sheet in the canvas colour                                                              | the raised surface                                                                                                                             |

## What the images show, and what they do not

- They show the look. The story `Popover – default` and `Phone 375 – bottom
sheet` check it on every run (`expectCallMenuLook` in
  `CallShare.stories.tsx`): 28px corners, 17px/600 title, a row of at least
  52px with 17/22 label and 13/18 hint, three sections with a hairline, and
  the switch's focus ring in the app's red (`--m3-primary`). Against the old
  styles they fail.
- `Contrast › High Contrast` checks that every label reads and the edge is
  drawn.
- Every feature stays (link, copy, QR code, share sheet, "Anklopfen", guest
  account): the existing stories still pass unchanged.
- The popover now keeps to the room above the button and scrolls inside it,
  as the call's menus do. `Popover – QR code expanded` checks that with the
  QR code open it still ends above the toolbar;
  `CallSharePanel.resize.test.tsx` that every change of the panel's size
  places it again.
- That the button now shows where the link may create no temporary account
  is covered by `groupCallHarness.test.tsx` ("shows the share button where
  the link may create no temporary account") and `CallShareForCall.test.tsx`.
