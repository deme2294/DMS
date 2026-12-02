#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

: "${GITHUB_SHA:?Commit SHA required}"
: "${REGISTRY_USERNAME:?Registry username required}"
: "${REGISTRY_PASSWORD:?Registry password required}"

REGISTRY_HOST="${REGISTRY_HOST:-gitea.sandbox.eitpc}"
REGISTRY_OWNER="$(printf '%s' "${REGISTRY_OWNER:-demishu.terefe}" | tr '[:upper:]' '[:lower:]')"
export REGISTRY_HOST REGISTRY_OWNER

export DOCKER_CONFIG="$(mktemp -d)"
trap 'rm -rf "$DOCKER_CONFIG"' EXIT

python3 - <<'PY'
import base64
import json
import os
from pathlib import Path

auth = base64.b64encode(
    (os.environ['REGISTRY_USERNAME'] + ':' + os.environ['REGISTRY_PASSWORD']).encode()
).decode()
p = Path(os.environ['DOCKER_CONFIG']) / 'config.json'
p.write_text(json.dumps({'auths': {os.environ['REGISTRY_HOST']: {'auth': auth}}}))
p.chmod(0o600)
PY

mkdir -p .ci-output

BE_IMG="${REGISTRY_HOST}/${REGISTRY_OWNER}/hdms-backend"
FE_IMG="${REGISTRY_HOST}/${REGISTRY_OWNER}/hdms-frontend"

# Build and push application images (database uses pinned deme22/dms:database-1.0.0@sha256:...)
buildctl --addr tcp://127.0.0.1:1234 build --frontend dockerfile.v0 \
  --local context=backend --local dockerfile=backend \
  --opt filename=Dockerfile \
  --output "type=image,\"name=${BE_IMG}:${GITHUB_SHA},${BE_IMG}:latest\",push=true" \
  --metadata-file ".ci-output/backend.json"

buildctl --addr tcp://127.0.0.1:1234 build --frontend dockerfile.v0 \
  --local context=frontend --local dockerfile=frontend \
  --opt filename=Dockerfile \
  --opt build-arg:VITE_API_URL=/api \
  --opt "build-arg:VITE_WS_URL=${VITE_WS_URL:-}" \
  --opt "build-arg:VITE_ICE_SERVERS=${VITE_ICE_SERVERS:-}" \
  --output "type=image,\"name=${FE_IMG}:${GITHUB_SHA},${FE_IMG}:latest\",push=true" \
  --metadata-file ".ci-output/frontend.json"

python3 - <<'PY'
import json
import os
from pathlib import Path

registry_host = os.environ['REGISTRY_HOST']
registry_owner = os.environ['REGISTRY_OWNER']
images = {}
for f in Path('.ci-output').glob('*.json'):
    if f.name == 'images.json':
        continue
    digest = json.loads(f.read_text())['containerimage.digest']
    assert digest.startswith('sha256:'), f'Invalid digest for {f.stem}: {digest}'
    images[f.stem] = f'{registry_host}/{registry_owner}/hdms-{f.stem}@{digest}'

assert set(images) == {'backend', 'frontend'}, f'Unexpected images: {set(images)}'
Path('.ci-output/images.json').write_text(json.dumps(images, indent=2))
PY
