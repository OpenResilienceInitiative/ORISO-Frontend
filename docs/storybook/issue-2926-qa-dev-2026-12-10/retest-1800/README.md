# Re-test after the Dev redeploy (10 Dec 2026, ~18:00–18:30 UTC)

Dev at the time: Frontend `61dd3af4`, UserService `d0b4143d` (Helm rev 32). The screenshots show Dev test accounts only.

| File | Proves |
|---|---|
| 10, 11 | FE#2870: the calendar more than 90 days back shows "Ältere Termine werden aus Datenschutzgründen gelöscht." (desktop, phone) |
| 12 | FE#2870: the header history line stays hidden (US#1884 is not deployed; the summary endpoint answers 405) |
| 20–22 | FE#2928: colleagues' chosen avatars (owl, stork) in the picker, in side by side and in the phone search; initials for colleagues without a pick |
| 30, 31 | US#1881: Herb's November statistics are unchanged (15 held) on the new build and stay 15 after session 46 is reassigned |
| 40–42 | US#1885: the previous owner is listed, receives the offer back and accepts; the request path lists the case |
| 43 | US#1885, informational: the seeker sees a "planned absence" card with a username (owned by the P0 Fallübergabe session) |
| 50 | US#1893: the dry run of the ended draft; nothing confirmed |
