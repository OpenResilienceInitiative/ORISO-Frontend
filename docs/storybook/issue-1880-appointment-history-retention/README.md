# Appointment history and retention notice — local evidence

ADR-042 §5 ([UserService#1880](https://github.com/OpenResilienceInitiative/ORISO-UserService/issues/1880), checkpoint 6). Past appointments are deleted after their retention period, so the conversation header now says when the last appointment was and how many took place, and the calendar explains why weeks older than 90 days are empty.

The folder is named after the issue in ORISO-UserService, where checkpoint 6 belongs. These are synthetic local Storybook screenshots (no Dev users, no backend). There is no "before" shot: both elements are new, not a fix of something visible.

| File                                                         | What it proves                                                                                                                    |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `01-after-local-phone-de-header-history.png`                 | Phone 390x844: the history line sits beside the topic and the next-appointment pennant and wraps instead of being cut.            |
| `01-after-local-tablet-de-header-history.png`                | Tablet 768x1024: the same line on one row, whole, inside the header.                                                              |
| `02-after-local-phone-de-calendar-retention-notice.png`      | Phone 390x844: a list period before the retention boundary shows the information banner above "Keine Termine in diesem Zeitraum". |
| `02-after-local-tablet-de-calendar-retention-notice.png`     | Tablet 768x1024: the same banner.                                                                                                 |
| `03-after-local-phone-de-dark-header-history.png`            | Phone 390x844, dark mode: the history line keeps its contrast.                                                                    |
| `03-after-local-phone-de-dark-calendar-retention-notice.png` | Phone 390x844, dark mode: the banner uses the surface tokens and stays readable.                                                  |

Not shown by a screenshot, covered by tests instead: the line stays hidden on count 0, 404 and errors (`ConversationAppointmentHistory.test.tsx`); the 90-day boundary on the Berlin day (`appointmentRetention.test.ts`); the removal of ended local reminders (`appointmentReminder.test.ts`).

```text
Captured with: npm run storybook:screenshot (scripts/storybook-screenshot.mjs), Storybook 127.0.0.1:6006
Node 22.23.3; local only, no Dev deployment
Globals: scheme:dark for the 03 shots. The phone story asserts at 375 px; the shots use the script's phone preset (390 px)
Stories: components-session-sessionheader--appointment-history-{phone,tablet}
         templates-calendar-meine-termine--older-than-retention
```
