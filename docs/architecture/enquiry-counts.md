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

| Result | Badge behavior |
|---|---|
| Both available, with `uniqueCount` | Show the number of distinct IDs. It must be an integer between the larger feed total and the sum. An invalid value leaves the prior badge in place. |
| Both available, without `uniqueCount` | Add the feed totals for compatibility. This can double-count an overlapping guest when an older server answers or deduplication is unavailable. |
| Registered unavailable or malformed | Keep the prior value, initially unknown. |
| Anonymous unavailable or malformed | Show a positive registered subtotal. If registered is zero, keep the prior value. |
| Counts route returns HTTP 404 or 405 | Request one row from each legacy feed and apply the same rules to their totals. A legacy 204 confirms an empty feed. |
| HTTP 401 or 403 from a count or legacy feed | Clear the badge to unknown. Standard session handling still applies. |
| Neither feed can be evaluated (503), other HTTP failures, timeout, cancellation or invalid payload | Keep the prior value. Skip the lists when the count request fails this way. |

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

List, count and related room requests supply an ownership check to `fetchData`. A 401 from an obsolete request cannot sign out a newly installed account. Active requests keep the normal session handling. Room requests share a cancellation signal for the lifetime of the list. Loading the next page leaves updates to earlier rooms in flight. Replacing the list, losing access, switching accounts or unmounting cancels the pending room updates. When a list refresh overtakes a room batch, the reducer applies updates and removals only to rows that still match both session ID and Matrix room ID.

The in-memory practice sandbox owns one fictional enquiry with a reserved negative ID and a reserved Matrix room. Only its installed, active fetch can supply that exact pair. The standalone sandbox and the walkthrough use the same check. Unmounting immediately stops the exception, including while cleanup runs. A read that crosses into or out of a practice run aborts before it can mix live and practice data.

## What counsellors see

The `Anfragen` link still opens the enquiry list. Each Storybook scenario has one registered guest in the live queue. That guest previously appeared twice in the number on the link.

| Navigation | Previous number | Distinct enquiries |
|---|---|---|
| Desktop rail | [4](../storybook/issue-1959-enquiry-counts/01-before-desktop.png) | [3](../storybook/issue-1959-enquiry-counts/01-after-desktop.png) |
| Mobile bar | [13](../storybook/issue-1959-enquiry-counts/02-before-mobile.png) | [12](../storybook/issue-1959-enquiry-counts/02-after-mobile.png) |

The earlier captures use production code from `963b440d6` with the story's mocked lists and expected number adjusted for the shared guest. The current stories mock the count response for the same overlap. Screenshots show the visible result. Automated tests cover the requests and failure paths.

## Local checks

All 366 focused tests in 17 files passed on Node 22.23.3 with synthetic accounts and responses. They include seven practice flows through the real session screens. A separate local check exercised 504 combinations of offsets, window sizes and unequal feed lengths across 1,196 requests. These checks cover client behavior. They cannot establish production latency or server authorization.

| Failing checks before the change | Passing checks after the change |
|---|---|
| 42 new cases reproduced extra requests, false zeroes, stale responses, repeated rows and a missing practice route. | All 133 cases passed. Two later tests also confirmed that transport error text cannot trigger the HTTP fallback. |
| Five cases exceeded 1,000 rows per request. A quick disable and re-enable could start another request within one second. | All 53 API and 15 hook cases passed after batching and preserving the previous start time. |
| A shared guest counted twice or lost queue presence. A later 204 discarded confirmed rows or repeated offset 15. | All 243 tests in 13 files passed after the list and pagination fixes. |
| Denials and account changes left stale data visible. An obsolete 401 could sign out a new account. Malformed pages could look empty. | All 323 tests in 16 files passed after checking access, request ownership and page shape. |
| A delayed missing-room result removed its replacement. Enquiries without valid session IDs reached the merge or the legacy badge. | All 335 tests in the same 16 files passed, including a group chat without a session on the active list. |
| Positive ID validation rejected the fictional practice enquiry. A late fallback could reach a live list during unmount. | All 150 API and sandbox tests passed, including both enquiry feeds in the standalone and guarded sandbox and the legacy fallback. |
| An anonymous queue outage exposed synthetic private data in both an error and an HTTP response. | All 25 list API tests passed. The partial result still contained the registered rows and logged only the fixed diagnostic. |
| A moving window returned 2,002 rows for 2,000 conversations. A chat could replace or remove a session with the same ID. | Active and archived windows return 2,000 distinct rows at offsets 0, 1,000 and 2,000. The reducer updates and removes the intended conversation. |
| A page request cancelled an earlier room removal in both lists. | The removal now reaches both the enquiry and active lists. A full refresh still invalidates the old room signal. |
| The navigation test could time out at the same one-second boundary as the refresh. | A controlled clock verifies both the visible count just before the boundary and the disappearance of the badge and notice on the next response. |

Use the repository unit project to repeat the checks.

```sh
npm run test:unit -- --no-file-parallelism \
  src/api/apiGetConsultantEnquiryCount.test.ts src/api/apiGetConsultantSessionList.test.ts \
  src/components/app/useOpenEnquiryCount.test.tsx src/components/app/NavigationBar.enquiryCount.test.tsx \
  src/components/sessionsList/SessionsList.test.tsx src/practice/fakeRest/FakeRestBackend.test.ts \
  src/practice/PracticeSandbox.test.tsx src/api/fetchData.staleAuth.test.ts \
  src/api/fetchData.temporaryAccountDeleted.test.ts src/components/session/nextLiveChat.test.ts \
  src/components/sessionsList/liveChatQueuePresence.test.ts src/components/sessionsList/refetchEnquiryList.test.ts \
  src/globalState/provider/SessionsDataProvider.test.tsx src/components/sessionsList/listLoadRetry.test.ts \
  src/components/sessionsList/liveListRefresh.test.ts src/utils/authenticatedTenant.test.ts \
  src/practice/PracticeSandbox.integration.test.tsx
```
