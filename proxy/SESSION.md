# App sign-in on shared devices

Use this mode with the matching App and proxy, after checking the deployment
[runbook](https://github.com/OpenResilienceInitiative/ORISO-Helm/pull/783).
Existing releases default to off. The mode applies to a whole origin.

## Scope

Password and OTP login, registration login, magic links and redeemed guests
still use their established grant endpoints. In active mode the App hands an
accepted grant to the same-origin proxy and confirms the browser accepted
its private cookie. The initial grant passes through JavaScript once.
The App still needs an access token in memory for bearer APIs. The issuer
controls its lifetime. Verify that lifetime before enabling the mode. An
earlier scheduled renewal does not change the expiry of a signed token.
Code executing in the page can still act as the current user. This does not
replace script restrictions, independent API authorization or a future
authorization code flow. Recovery re-authentication, Admin, Matrix devices,
message keys and draft storage have separate lifecycles.

New protected logins do not persist either Keycloak token in cookies or
Web Storage. Existing browser sessions retain their previous lifetime until
sign-out. Sign out of an existing test profile before comparing modes.
The legacy counselling tools integration depends on a separate refresh
flow. Keep that installation in its previous mode until the handoff is
compatible. Check any test harness that expects browser-readable tokens.
A selector is never identity evidence.

## Runtime settings

| Setting | Contract |
|---|---|
| `APP_SESSION_MODE` | `off` (default), `drain` or `active`. Only this setting enters browser config. |
| `APP_SESSION_ORIGIN` | Canonical HTTPS App origin without a trailing slash. |
| `APP_SESSION_ISSUER` | Exact public HTTPS Keycloak realm URL. The client must be `app`, with signed RS256 bearer tokens containing the session ID. |
| `APP_SESSION_REDIS_URL` | Secret reference at deployment. Authenticated TLS Redis, dedicated named user and key space, no URL parameters. |

The proxy uses the platform trust store. Keep Redis ephemeral. Restrict its
user to `oriso:app-session:v1:*` and GET, EVAL, SET and DEL. Never log the
URL, headers, grant, provider reply or stored data. Keep requests same-origin
and preserve Host, Origin and fetch metadata. Do not cache the session routes
or runtime config.

Roll the compatible image out first. Configure drain on every replica before
active. Watch for refused admission while replicas converge. A temporary
outage can refuse a login or require a reload without putting credentials
in browser storage. A failed store loses its sessions. For rollback, first
drain on all replicas for the full lifetime of the last admitted login.
The absolute ceiling is eight hours. New logins in drain use the previous
path. Keep the compatible off handler available for dormant tabs.

## Review on synthetic accounts

- Verify same-subject, same-client, same-session and same-tenant renewal. A
  change of consultant role requires a new sign-in. Test large role lists and
  an unavailable store. Reopen two tabs and sign out during a refresh.
- The readable selector chooses one login. A server-set host-only HttpOnly
  cookie is required to open its encrypted record. A different login never
  shares its cookie name. A compare-and-set binds refresh, expiry and logout to
  one shared record. Logout also asks Keycloak to end the session. Previously
  issued access tokens can remain valid until expiry under the API's policy.
- Only a confirmed live-chat guest may obtain a separate return cookie. Its
  validity is at most 15 minutes from activity, bounded by the provider's
  lifetime. The server verifies the account again on return. A reload alone
  does not extend the window. An open tab has two minutes to finish signing
  out after inactivity. An expired window cannot refresh. Verify a converted
  account and a different guest on the same device.
- Suspend a tab until its access expires with a valid provider session.
  On return, confirm that pending App requests wait for the same renewal.
  Switch accounts during the wait. Verify cancellation before submission.
  Recheck legacy integrations before changing any realm lifetime.
- Test OTP, registration, magic link, invitation, permission refusal, provider
  failure and revocation without real cases. Retain only outcomes and build
  references.

Run the App's unit and build gates, `node --test scripts/docker-entrypoint.test.mjs`,
and `npm test` from this proxy directory. With a local `redis-server` available,
run `ORISO_TEST_REDIS=1 npm test` for the cross-replica checks on a private
Unix socket. This fixture never uses a configured store.
