# History-key fan-out benchmark (B10)

Measures what the Frontend sends after a login when it asks other devices for
a conversation's earlier keys (`org.oriso.room_history_key_request`). It runs
the real `MatrixRoomHistoryKeyTransfer` and the real Rust crypto in Chromium
against a **local** Synapse. It never touches Dev; `lib.mjs` refuses any
non-localhost URL. All accounts are synthetic and created by `setup.mjs`.

## What it builds

- one counsellor `me`, one colleague, one advice seeker per room
- 20 encrypted rooms; rooms 1-3 hold a message `me` cannot decrypt
- every peer has N devices with uploaded keys and no sync afterwards, like
  the orphaned browser sessions an account collects

## Run

```sh
# Local Synapse with registration_shared_secret, rate limits off (any version
# with the admin register endpoint). Then, from the repo root:
BENCH_REGISTRATION_SECRET=... BENCH_PREFIX=d20 BENCH_DEVICES=20 \
  BENCH_OUT=/tmp/bench-d20.json node scripts/historyKeyFanoutBench/setup.mjs

# Serve the page (own Vite cache, so two checkouts can run side by side)
npx vp dev --config scripts/historyKeyFanoutBench/vite.config.mjs \
  --host 127.0.0.1 --port 9011 --strictPort

# One run: dataset, dev|prototype, browse|stay|call, seconds, output
BENCH_CHROMIUM=/path/to/chromium node scripts/historyKeyFanoutBench/run.mjs \
  /tmp/bench-d20.json prototype stay 300 /tmp/out.json

# CPU profile of a "call" run, by rust-crypto operation
node scripts/historyKeyFanoutBench/profile-summary.mjs /tmp/out.cpuprofile
```

`mode` picks which SessionStream behaviour the page mirrors: `dev` asks on
every conversation opening and on every refresh that sees an unreadable event;
`prototype` asks only with the failed sessions in hand (`failedSessionKeys`).

## Scenarios

- `browse`: open all 20 conversations, 300/20 s each; the advice seeker writes
  every 10 s; in room 2 the person writes a reason (history ask card).
- `stay`: stay in room 1 (unreadable); the advice seeker writes every 10 s.
- `call`: `stay` plus a media key every 20 s (as `OrisoWidgetDriver` sends
  it), a new advice-seeker device every 30 s (logged out again at the end),
  one own chat message, 4x CPU slowdown and a CPU profile.
- `probe`: open six conversations right after login, one per second, and
  encrypt a media key (1 user, 1 device) every 0.5 s. Its
  `encryptToDeviceMessages` waits on the SDK's Olm-session lock
  (`KeyClaimManager`) like the history-key requests, so its latency shows the
  wait a call's first key would see.

Before each run the runner deletes the devices earlier runs left on `me` and
posts a fresh Megolm message from a session nobody receives into each
unreadable room (the reader gets `MEGOLM_UNKNOWN_INBOUND_SESSION_ID`), so
every run starts from the same state.
