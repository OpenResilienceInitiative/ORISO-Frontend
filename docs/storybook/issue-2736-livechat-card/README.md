# #2736 Live-Chat availability card

Captured from local Storybook, story `Components/Profile/Meine Live-Chat Verfügbarkeit` → `Hell`, scheme set via the toolbar global. Before = `origin/dev` component, switch styles and German texts; after = this branch.

| File | Shows |
| --- | --- |
| 01-before-dark-desktop | Light switch and black checkbox on the dark card, switch off the label line, long text, typo "anoymen" |
| 02-before-dark-phone | Same at 390 px |
| 03/04-before-light-* | Light scheme before |
| 05-after-dark-desktop | Switch and M3 checkbox in dark scheme roles, one centre line, short text |
| 06-after-dark-phone | Same at 390 px; the label wraps, the hint follows it |
| 07/08-after-light-* | Light scheme after (unchanged look apart from text and alignment) |

The disabled state ("über Menüleiste" ticked) is covered by the story test `DunkelUeberMenueleiste`, not by a screenshot.
