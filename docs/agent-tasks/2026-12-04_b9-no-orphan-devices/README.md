# B9: no orphaned Matrix device after an expired session

## The problem in one paragraph

Someone comes back the next day; their Keycloak session has expired. Before
any Matrix client starts, the auth guard tears the old session down and drops
the browser's Matrix device id, but nothing signs that device out on the
homeserver. The next sign-in creates a new device, and the old one stays on
the server for good. Every room key, history-key request and first call key
for that person is still sent to it. Each such day adds one device per
browser.

## Root cause

- `src/components/auth/auth.ts:264` (`handleTokenRefresh`) and `:81`
  (`expireScheduledSession`) call `teardownLocalSession()` when both Keycloak
  tokens have expired.
- `src/components/logout/logout.ts` `teardownLocalSession()` signs a device
  out only through a _running_ client (`getMatrixClientService()?.logout()`).
  On a fresh page load none runs yet. It then removes `matrix_access_token`
  and `matrix_device_id` (`LEGACY_MATRIX_LOCAL_STORAGE_KEYS`).
- `src/components/sessionCookie/getMatrixAccessToken.ts`
  `getOrCreateRequestedDeviceId()` finds no id and asks UserService for a new
  device (`matrixTokenUrl`); `MatrixSynapseService.loginBrowserDevice` creates
  it.
- Synapse has no `session_lifetime` (Helm `templates/matrix/matrix-configmaps.yaml`),
  so the leftover token is still valid. Nothing used it.

## The fix in this branch

`teardownLocalSession()` ends the device behind the persisted Matrix token
(`revokePersistedMatrixDevice()` in
`src/components/sessionCookie/revokeMatrixToken.ts`) before it forgets the
token and the device id, but only once no valid Keycloak session is left. The
token goes only to the configured homeserver's `/logout`, the request the
running client makes on an explicit sign-out. While a Keycloak session is
still valid nothing is sent: on an explicit sign-out the running client ends
its own device, and a stale tab must not end the device of a session another
tab has just signed in. The next sign-in still gets a fresh device, as before
(#551 is untouched: no device id is reused).

## Reproduce

Never point these scripts at Dev, Pre-Dev or Prod.

```bash
# 1. Local throwaway Synapse 1.158.0 (Helm's version), users in <dir>/b9.env
docs/agent-tasks/2026-12-04_b9-no-orphan-devices/setup-local-synapse.sh /tmp/b9
source /tmp/b9/b9.env

# 2. Devices over 5 "expire → reload → sign in" cycles, real Frontend modules
npx vp test run --config docs/agent-tasks/2026-12-04_b9-no-orphan-devices/vitest.synapse.config.mts
#    (B9_OUT=<file> writes the table to a file, B9_LABEL names the run)

# 3. One room-key share to a person with N devices
node docs/agent-tasks/2026-12-04_b9-no-orphan-devices/roomKeyFanout.mjs 1
node docs/agent-tasks/2026-12-04_b9-no-orphan-devices/roomKeyFanout.mjs 20
```

The unit tests that guard the fix run in CI without a homeserver:
`src/components/auth/expiredSessionMatrixDevice.test.ts` and
`src/components/logout/teardownLocalSession.test.ts`.

## Results (local, 4 Dec 2026)

```text
Synapse 1.158.0 (SQLite, 127.0.0.1), Frontend dev 41f6dfeb9 vs this branch

Devices of one account, one browser profile, 5 cycles
                         before (dev)   after (fix)
after cycle 1..5         2,3,4,5,6      1,1,1,1,1
orphans added per cycle  +1             +0

One Megolm room-key share to a person (rust crypto 15.3.0, first message)
devices  /keys/claim targets  to-device messages  to-device bytes  left queued on Synapse
1        1                    1                   2,106            1
20       20                   20                  41,323           20
68       68                   68                  140,395          68
166      166                  166                 342,734          166
```

Local timings are tiny on an idle SQLite Synapse and are not a proxy for Dev.
The counts are what scale.
