#!/usr/bin/env bash
# Throwaway local Synapse for the B9 reproduction: the version Helm deploys
# (values.yaml.default: matrixdotorg/synapse:v1.158.0), SQLite, 127.0.0.1 only,
# rate limits lifted so the loops measure behaviour, not throttling.
# Never point the B9 scripts at Dev, Pre-Dev or Prod.
#   ./setup-local-synapse.sh <work-dir>      then source <work-dir>/b9.env
set -euo pipefail
W=${1:?work dir}; mkdir -p "$W"; cd "$W"
python3 -m venv venv && venv/bin/pip install -q "matrix-synapse==1.158.0"
venv/bin/python -m synapse.app.homeserver --server-name b9.local \
  --config-path homeserver.yaml --generate-config --report-stats=no >/dev/null
sed -i '/^    - ::1$/d' homeserver.yaml
# The generated file has no trailing newline.
echo >> homeserver.yaml
cat >> homeserver.yaml <<'YAML'
rc_login:
  address: {per_second: 1000, burst_count: 1000}
  account: {per_second: 1000, burst_count: 1000}
  failed_attempts: {per_second: 1000, burst_count: 1000}
rc_message: {per_second: 1000, burst_count: 1000}
rc_key_requests: {per_second: 1000, burst_count: 1000}
YAML
nohup venv/bin/python -m synapse.app.homeserver -c homeserver.yaml > synapse.out 2>&1 &
until curl -fs --noproxy '*' http://127.0.0.1:8008/_matrix/client/versions >/dev/null; do sleep 1; done
umask 077; : > b9.env
for u in b9admin alice; do
  p=$(python3 -c 'import secrets;print(secrets.token_urlsafe(18))')
  flag=--no-admin; [ "$u" = b9admin ] && flag=--admin
  venv/bin/register_new_matrix_user -c homeserver.yaml -u "$u" -p "$p" $flag http://127.0.0.1:8008 >/dev/null
  [ "$u" = b9admin ] && printf 'export B9_ADMIN=b9admin B9_ADMIN_PASSWORD=%q\n' "$p" >> b9.env
  [ "$u" = alice ] && printf 'export B9_USER=alice B9_PASSWORD=%q\n' "$p" >> b9.env
done
printf 'export B9_SYNAPSE_URL=http://127.0.0.1:8008 B9_SERVER_NAME=b9.local B9_SYNAPSE_DB=%q NO_PROXY=127.0.0.1,localhost\n' "$W/homeserver.db" >> b9.env
echo "Synapse up. source $W/b9.env"
