#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

docker build -f frontend/Dockerfile --build-arg VITE_API_URL=/api -t eitpc/hdms-frontend:local frontend
