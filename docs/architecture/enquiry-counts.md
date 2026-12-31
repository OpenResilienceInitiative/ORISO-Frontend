# Open enquiry badge

A counsellor's navigation badge used to request the first row of both enquiry lists just to read their totals. A successful refresh now needs one authenticated GET and transfers no session rows. Two scheduled refreshes per visible minute therefore use two requests per view, down from four. Initial loads and event-driven refreshes are additional.

## Count contract

```http
GET /service/conversations/consultants/enquiries/counts
```

```json
{
	"registered": { "available": true, "count": 3 },
	"anonymous": { "available": true, "count": 1 },
	"uniqueCount": 3
}
```

UserService owns eligibility. A registered guest with postcode `00000` can appear in both feeds. The example contains one such guest. The client accepts only explicitly available, non-negative safe integers. An unavailable feed may omit its count or return null.

| Result                                                                                             | Badge behavior                                                                                                                                      |
| -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Both available, with `uniqueCount`                                                                 | Show the number of distinct IDs. It must be an integer between the larger feed total and the sum. An invalid value leaves the prior badge in place. |
| Both available, without `uniqueCount`                                                              | Add the feed totals for compatibility. This can double-count an overlapping guest when an older server answers or deduplication is unavailable.     |
| Registered unavailable or malformed                                                                | Keep the prior value, initially unknown.                                                                                                            |
| Anonymous unavailable or malformed                                                                 | Show a positive registered subtotal. If registered is zero, keep the prior value.                                                                   |
| Counts route returns HTTP 404 or 405                                                               | Request one row from each legacy feed and apply the same rules to their totals. A legacy 204 confirms an empty feed.                                |
| HTTP 401 or 403 from a count or legacy feed                                                        | Clear the badge to unknown. Standard session handling still applies.                                                                                |
| Neither feed can be evaluated (503), other HTTP failures, timeout, cancellation or invalid payload | Keep the prior value. Skip the lists when the count request fails this way.                                                                         |

## Deployment and rollback

Ship this Frontend before enforcing the 1,000-row UserService limit. Older clients can request a larger window when refreshing a long list. Check that installed clients and external consumers can page before switching the server. Keep this client in place if the server is rolled back. Before restoring a client that sends oversized requests, restore a compatible server first.

Against an old server the badge makes three requests per refresh. It checks the counts route and then reads both feeds. A proxy that rewrites errors to 404 or 405 also triggers this fallback. The next refresh tries the new route again. The badge keeps its 30-second visible poll and combines bursts of refresh signals within one second. Hiding the tab cancels pending work. Disabling the badge also clears the last value.

## List pages

The list still requests the same offset and count from each feed. Every successful page must have a `sessions` array and a non-negative safe integer `total`, including later batches and legacy badge reads. Each live enquiry needs a positive integer session ID that JavaScript can represent exactly. The active and archived lists also accept group chats without a session.

For a shared ID, registered fields stay together with the live queue's `queuePresence`, including when the rows arrive on different pages. The returned `count` is the number of merged rows. Pagination advances by the requested page size until it reaches the larger feed total.

Room lookups omit queue presence. A partial update keeps the prior presence only for the same unassigned, open live chat. An assignment, acceptance or closure ends that carry-over. A fresh presence replaces the prior value.

An exhausted feed contributes no rows even if an old server replays its last page. A temporary anonymous outage can still show usable registered rows. That path logs a fixed message without error details, response headers or body. Without registered rows the outage is a failure, so it cannot clear a previously loaded queue. A genuine 204 while fetching more ends the scan and leaves earlier rows in place. Exact non-aligned windows and stable ordering within a feed require the updated server.

The largest fixed page size in this client is 100. Live refreshes reload every page already displayed. After 67 pages of 15, a refresh needs 1,005 rows per feed. The API accepts up to 1,000 per request. Active sessions, archives and each enquiry feed load 1,000 rows, then five more if that feed has them. The client combines these batches before merging the two enquiry feeds. Active and archived lists keep one row per conversation when rows move between batches. The first occurrence fixes its position. Later occurrences provide the current fields. A group chat and a session can have the same numeric ID. The reducer keeps them separate during updates and removals. Room IDs can still identify either kind of conversation.

The server total describes the last response. The client counts distinct returned rows and advances by the requested offset range. The batches do not share a database snapshot. A conversation that moved past a boundary before either page saw it may appear on the next refresh.

## Access changes during a read

The client checks the signed-in account and tenant before every request in a read and again before returning the result. A token refresh for the same account and tenant is allowed. A different identity, logout or cancellation ends the read with `ABORT`. A slower feed cannot start another page after its peer has already denied access.

HTTP 401 or 403 from either list clears the visible rows, queue presence and pagination. A concurrent temporary failure in the other feed cannot hide that denial. An account change notification clears the badge and list even while the role flag stays enabled.

List, count and related room requests supply an ownership check to `fetchData`. A 401 from an obsolete request cannot sign out a newly installed account. Active requests keep the normal session handling. Loading another page leaves updates to earlier rooms in flight. Losing access, switching accounts or unmounting cancels the list and the pending room updates. An enquiry refresh can overtake a room batch. The reducer applies updates and removals only to rows that still match both session ID and Matrix room ID.

### Overlapping room reads

While a replacement is loading, the displayed rows still own their room reads. A timeout leaves those reads and the displayed rows intact. A successful replacement of enquiries, active or archived conversations retires the previous room reads, including work started during the refresh. An empty first page, including HTTP 204, clears the list and resets pagination.

Rows and pagination advance together. If a newer refresh takes over while the next page is resolving, a failure leaves the previous rows and their next offset intact. The next scroll can still request the missing page.

The initial load can merge into rows already on screen. It retires earlier room reads before publishing the page. The incoming rooms get a fresh batch immediately. For a retained room outside that page, an interrupted message lookup goes back into the buffer. A fresh denial removes the retained row.

The 300 ms message buffer remembers rooms with pending notifications, unfinished batches and batches that finished while the replacement was loading. A successful refresh schedules one fresh check per affected room still present in the new list. Several messages for the same room share that check. A message before React renders the new list can only update the timestamp of an existing row. Delayed reads and the five-second group poll verify the displayed account, tenant and practice mode before sending room IDs.

If a live refresh recovers the first page, it cancels a scheduled first-page retry. A failed next page keeps its existing retry timer while the server still reports more rows. The retry stops if the queue shrinks to fit the loaded window.

The list numbers room requests in start order. A response advances the number only for rooms it resolves. An older response for A and B can therefore still update B after a newer response has updated or removed A. A pending or failed request cannot suppress a valid earlier response. A removal event also invalidates older reads and prevents a buffered message from restoring the row.

Page reads, message events and the inactive group watcher share this ordering. A recurring group can move to a new Matrix room. Its follow-up read by chat ID keeps the original request number and checks both room IDs. The watcher compares the answer to group membership at the time it arrives. Replacing the list clears its request history.

The inactive group watcher waits five seconds after loading a page. It resumes even if the previous poll finished during pagination. Each poll waits for the previous one to finish. Stopping a watcher prevents a late response from starting a second timer.

### Large room requests

The list splits encoded queries longer than 4,096 characters at room boundaries. It never splits an individual ID. It reads one part at a time and checks ownership before sending the next request. A page or group poll needs a complete answer. A failed part cannot make the other rooms look empty.

Message events are independent. Each part builds one room index. A missing match or rejected batch parameters (400 or 414) allow a fallback with up to four simultaneous single-room lookups per batch. The client keeps confirmed results from earlier parts. A denial removes the affected rooms. A timeout, overload or unavailable service stops further requests and leaves unresolved rooms in place.

Request diagnostics omit the room ID query parameter. Ordinary requests release their timeout and cancellation listener after decoding. A caller reading a raw response can still cancel the body until the request timeout.

The in-memory practice sandbox owns one fictional enquiry with a reserved negative ID and a reserved Matrix room. Only its installed, active fetch can supply that exact pair. The standalone sandbox and the walkthrough use the same check. Unmounting immediately stops the exception, including while cleanup runs. A read that crosses into or out of a practice run aborts before it can mix live and practice data.

## Returning from an archived conversation

If reopening fails, the composer shows the send error in the original chat. It keeps the draft, quotes and selected file available for another attempt. Switching chats under the same account leaves an outgoing file addressed to its original room. Only the original visit can clear the visible draft, reload the conversation or navigate after the one-second refresh delay. Leaving that visit cancels the timer.

A click checks the login before sending any quotes or files. If another tab changed it, the visible composer reports the failure and keeps the unsent file. Switching the displayed account removes the old file. Each attempt also captures a random revision. The app's login and logout paths change it when the issuer, subject or tenant changes. Renewing the same account's token leaves it alone. Tabs read the revision directly from local storage, with a session cookie as a fallback if writes are blocked. The marker contains no account information, message content or credentials.

A switch away and back cancels a pending send even if React never rendered the intermediate login. Matrix checks again before the media upload and before handing off the event, including on a token retry. The client cannot recall an event once handed to the SDK. A confirmed event remains successful. Closing the editor still permits a notification for the same login. The client skips follow-up notifications under a changed login.

The first enquiry has a separate confirmation step. If it fails after Matrix accepts the text, a retry can confirm the stored event ID. The composer remembers which draft went out in memory for that submission only. Confirming an older event leaves a newer draft in place. The retry record in browser storage contains only the event ID.

## What counsellors see

The `Anfragen` link still opens the enquiry list. Each Storybook scenario has one registered guest in the live queue. That guest previously appeared twice in the number on the link.

| Navigation   | Previous number                                                   | Distinct enquiries                                               |
| ------------ | ----------------------------------------------------------------- | ---------------------------------------------------------------- |
| Desktop rail | [4](../storybook/issue-1959-enquiry-counts/01-before-desktop.png) | [3](../storybook/issue-1959-enquiry-counts/01-after-desktop.png) |
| Mobile bar   | [13](../storybook/issue-1959-enquiry-counts/02-before-mobile.png) | [12](../storybook/issue-1959-enquiry-counts/02-after-mobile.png) |

The earlier captures use production code from `963b440d6` with the story's mocked lists and expected number adjusted for the shared guest. The current stories mock the count response for the same overlap. Screenshots show the visible result. Automated tests cover the requests and failure paths.

## Local checks

The first command covers 476 tests in 19 files on Node 22.23.3 with synthetic accounts and responses, including seven practice flows through the real session screens. The second covers the two Matrix contract cases and 53 composer cases. The third covers first enquiries, login changes and both Matrix service layers. A separate local check exercised 504 combinations of offsets, window sizes and unequal feed lengths across 1,196 requests.

A local UserService with MariaDB and Redis received the same 1,001 synthetic room IDs from both clients. The old 30,937-character query failed with HTTP 400 before it reached the database. The new client sent eight queries of 3,810 to 3,889 characters. All returned HTTP 200. The client received all 1,000 permitted rooms once and no restricted room. Proxy and header limits may differ in production.

| Failing checks before the change                                                                                                       | Passing checks after the change                                                                                                                                                            |
| -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 42 new cases reproduced extra requests, false zeroes, stale responses, repeated rows and a missing practice route.                     | All 133 cases passed. Two later tests also confirmed that transport error text cannot trigger the HTTP fallback.                                                                           |
| Five cases exceeded 1,000 rows per request. A quick disable and re-enable could start another request within one second.               | All 53 API and 15 hook cases passed after batching and preserving the previous start time.                                                                                                 |
| A shared guest counted twice or lost queue presence. A later 204 discarded confirmed rows or repeated offset 15.                       | All 243 tests in 13 files passed after the list and pagination fixes.                                                                                                                      |
| Denials and account changes left stale data visible. An obsolete 401 could sign out a new account. Malformed pages could look empty.   | All 323 tests in 16 files passed after checking access, request ownership and page shape.                                                                                                  |
| A delayed missing-room result removed its replacement. Enquiries without valid session IDs reached the merge or the legacy badge.      | All 335 tests in the same 16 files passed, including a group chat without a session on the active list.                                                                                    |
| Positive ID validation rejected the fictional practice enquiry. A late fallback could reach a live list during unmount.                | All 150 API and sandbox tests passed, including both enquiry feeds in the standalone and guarded sandbox and the legacy fallback.                                                          |
| An anonymous queue outage exposed synthetic private data in both an error and an HTTP response.                                        | All 25 list API tests passed. The partial result still contained the registered rows and logged only the fixed diagnostic.                                                                 |
| A moving window returned 2,002 rows for 2,000 conversations. A chat could replace or remove a session with the same ID.                | Active and archived windows return 2,000 distinct rows at offsets 0, 1,000 and 2,000. The reducer updates and removes the intended conversation.                                           |
| A page request cancelled an earlier room removal in both lists.                                                                        | The removal now reaches both the enquiry and active lists. A full refresh still invalidates the old room signal.                                                                           |
| An old response overwrote new room fields or restored a removed conversation. A watcher could miss a change while waiting.             | Deferred responses cover both arrival orders across pages, messages, removals and recurring groups. An obsolete group response cannot sign out the current account.                        |
| A room read started during a list refresh could undo its result, even for a recurring group.                                           | Once the list is replaced, both the room read and its follow-up by chat ID are obsolete. A timeout preserves valid work.                                                                   |
| An older message lookup replaced a fresh first-page row. Cancelling it could lose a check for a different retained room.               | Deferred responses verify that the fresh fields survive and that the retained room disappears after HTTP 403.                                                                              |
| A superseded page still appended a row when a live refresh failed.                                                                     | The previous list survives the failure. The next scroll repeats offset 15 and appends the row exactly once.                                                                                |
| A slow room read could overwrite a new enquiry. Cancelling a message in flight could lose its update.                                  | Deferred reads cover work that finishes before and after the replacement. Only retained rooms receive another lookup.                                                                      |
| A silent account change could expose previous room IDs to a later poll. A live refresh could cancel the retry for a missing next page. | Controlled clocks verify the account check at 300 ms and five seconds, and the retry with a growing or shrinking queue.                                                                    |
| HTTP 204 left old conversations visible. After an empty response the next refresh still fetched two pages.                             | HTTP 200 with zero rows and HTTP 204 both reset the first request to 15 rows.                                                                                                              |
| An event before React rendered the replacement could restore an old row. Dropping the entire buffer lost messages for retained rooms.  | A message updates the current timestamp only. The next batch contains only retained rooms.                                                                                                 |
| Matching 100 reversed results read 5,050 room IDs. With two rooms, a failed refresh made two additional requests.                      | A linear lookup stays within 200 reads. Timeouts and HTTP 429 or 503 cause no extra requests. Tests retain the fallback for HTTP 400 and 414.                                              |
| A missing batch could start 25 simultaneous lookups. A later denied batch could affect earlier or unread rooms.                        | The fallback allows at most four at a time. Tests cover cancellation, empty parts, partial failures and account changes.                                                                   |
| Completed requests left listeners or timers behind. Diagnostics retained room IDs.                                                     | Tests cover success, errors, cancellation, slow JSON decoding, raw bodies and diagnostic URLs.                                                                                             |
| Pagination could stop group polling or start an immediate duplicate read.                                                              | A controlled clock verifies one restart after the delay and no second timer from the old poll.                                                                                             |
| The navigation test could time out at the same one-second boundary as the refresh.                                                     | A controlled clock verifies both the visible count just before the boundary and the disappearance of the badge and notice on the next response.                                            |
| A pending access check could disappear when the first page already contained that room.                                                | The event lookup checks the interrupted ID once, also on retry. A 403 removes the room. A 503 retains it. The ordinary batch handles the remaining rooms.                                  |
| Reopening could fail silently. A login change could let quotes go out before the file check.                                           | Tests exercise failed reopening, explicit retries, account changes between renders and a new thread under a stale login.                                                                   |
| A pending upload could continue after a brief account switch. Confirming an earlier enquiry could delete later text.                   | Tests check the sender during device sync, encryption, upload, SDK retry and notification. A failed confirmation can be retried without resending the event or clearing a different draft. |
| A delayed redirect ran after the screen had closed. Changing account, room or thread could update the wrong draft or screen.           | Controlled promises and timers cover desktop and mobile redirects, unmount, silent login changes, the practice environment, and switching conversations before and during an upload.       |
| The Matrix contract check looked for a query string literal in the API file after that code moved to a helper.                         | The test now inspects the outgoing GET parameters for a direct lookup, including a plus sign in a room ID. The list tests also check encoding and order across multiple requests.          |

Use the repository unit project to repeat the checks.

```sh
npm run test:unit -- --no-file-parallelism \
  src/api/apiGetConsultantEnquiryCount.test.ts src/api/apiGetConsultantSessionList.test.ts \
  src/components/app/useOpenEnquiryCount.test.tsx src/components/app/NavigationBar.enquiryCount.test.tsx \
  src/components/sessionsList/SessionsList.test.tsx src/practice/fakeRest/FakeRestBackend.test.ts \
  src/practice/PracticeSandbox.test.tsx src/api/fetchData.staleAuth.test.ts src/utils/requestCollector.test.ts src/hooks/useWatcher.test.tsx \
  src/api/fetchData.temporaryAccountDeleted.test.ts src/components/session/nextLiveChat.test.ts \
  src/components/sessionsList/liveChatQueuePresence.test.ts src/components/sessionsList/refetchEnquiryList.test.ts \
  src/globalState/provider/SessionsDataProvider.test.tsx src/components/sessionsList/listLoadRetry.test.ts \
  src/components/sessionsList/liveListRefresh.test.ts src/utils/authenticatedTenant.test.ts \
  src/practice/PracticeSandbox.integration.test.tsx
npm run test:unit -- --no-file-parallelism \
  src/api/matrixApiContract.test.ts src/components/messageSubmitInterface/messageSubmitInterface.pendingQuotes.test.tsx
npm run test:unit -- --no-file-parallelism \
  src/components/messageSubmitInterface/messageSubmitInterface.enquiryTypingDuringSend.test.tsx \
  src/components/messageSubmitInterface/messageEncryptionMode.test.ts \
  src/components/sessionCookie/accessSessionCookie.test.ts \
  src/services/chatTransportService.test.ts src/services/matrixClientService.test.ts
```
