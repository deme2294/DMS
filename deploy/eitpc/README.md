# EITPC HDMS deployment

Read [STATUS.md](STATUS.md) for current configuration state and remaining release gates.

## Separation of Environments (No Conflicts)
- **Gitea CI/CD & EITPC Kubernetes (`hdms`)**: `.gitea/workflows/hdms.yaml`, `.ci/`, and `deploy/eitpc/` build and deploy **`hdms`** (`eitpc-hdms`, `hdms.sandbox.eitpc`, `gitea.sandbox.eitpc/demishu.terefe/hdms-*`, `eitpc/hdms-*:local`, volumes `hdms_db_data` / `hdms_uploads`).
- **Docker Hub / Docker Compose (`dms`)**: `docker-compose.yml`, `docker-compose.deploy.yml`, `.env.example`, and `deployment.yaml` remain reserved for your Docker Hub **`dms`** images (`dms/frontend`, `dms/backend`, `dms/database` / `deme22/dms:*`, volumes `dms_db_data` / `dms_uploads`) without Gitea registry prefixes.

## Access
Connect Ethio-Guard. Map this hostname to `10.20.1.20` in your DNS or Windows hosts file:

```text
10.20.1.20 hdms.sandbox.eitpc
```

Trust the existing EITPC CA. Open `https://hdms.sandbox.eitpc`. Credentials are not included in this repository.

## Services & Images
- `database`: uses pinned image `deme22/dms:database-1.0.0@sha256:61983b508f6c6ac25cac38bbb7419964502faac4330b3ef612e536cb1990276a` (MariaDB 10.11 LTS + `docker/database/my.cnf` + `backend/sql/database.sql`), service name `db`, port `3306`.
- `backend`: initial/local pinned image `deme22/dms:backend-1.0.0@sha256:d30b564632ffd51d5091a5bcfd594238c7468948b0245b1c33d6e9b9c5bcd7f0` (built from `./backend/Dockerfile`, Node.js 20 Alpine, `node start.cjs`, port `5005`, `/api/health`, uploads `/usr/src/app/uploads`); updated on Gitea push via `gitea.sandbox.eitpc/demishu.terefe/hdms-backend@sha256:...`.
- `frontend`: initial/local pinned image `deme22/dms:frontend-1.0.0@sha256:61983b508f6c6ac25cac38bbb7419964502faac4330b3ef612e536cb1990276a` (built from `./frontend/Dockerfile`, `VITE_API_URL=/api`, Nginx 1.27 Alpine, ports `80` / `5173`); updated on Gitea push via `gitea.sandbox.eitpc/demishu.terefe/hdms-frontend@sha256:...`.

## Local containers (EITPC HDMS)
With private environment files under `~/.config/eitpc-hdms` (`db.env` and `backend.env`):

```bash
bash deploy/eitpc/build.sh
docker compose -f deploy/eitpc/compose.local.json up -d
docker compose -f deploy/eitpc/compose.local.json ps
```

Never use `down -v`: that deletes `hdms_db_data` and `hdms_uploads` volumes. Private database backups and credentials remain outside Git in `~/.config/eitpc-hdms`.

## Delivery flow
Repository: `https://gitea.sandbox.eitpc/demishu.terefe/HDMS`

Push `main` or `master` → exact-commit checkout → build `backend` and `frontend` images from `backend/Dockerfile` and `frontend/Dockerfile` → publish immutable `@sha256` digests to `gitea.sandbox.eitpc/demishu.terefe/hdms-{backend,frontend}` → back up MariaDB (`db`) using `deme22/dms:database-1.0.0@sha256:61983b508f6c6ac25cac38bbb7419964502faac4330b3ef612e536cb1990276a` to `migration-backups` PVC → roll out `backend` and `frontend` deployments with those built `hdms` images (backend executes `runAutoMigrations()` on startup before `/api/health` becomes ready) → verify `https://hdms.sandbox.eitpc/` and `/api/health`. An application rollout failure restores the previous `backend` and `frontend` images; it does not automatically reverse database changes.

## Required Gitea & Kubernetes Configuration
1. **Gitea Actions Workflow**: `.gitea/workflows/hdms.yaml` (`HDMS build and deployment`) runs on `eitpc-hdms` runner label.
2. **Gitea Secrets & Variables**:
   - Secrets: `REGISTRY_USERNAME`, `REGISTRY_PASSWORD`
   - Variable: `DEPLOY_ENABLED=true` (enable only after cluster secrets, PVCs, and runner are provisioned)
3. **Kubernetes Namespace & Secrets (`eitpc-hdms`)**:
   - `gitea-registry` imagePullSecret
   - `hdms-db` secret: `MYSQL_ROOT_PASSWORD`, `MYSQL_DATABASE=help_desk`, `MYSQL_USER=dms_app`, `MYSQL_PASSWORD`
   - `backend-env` secret: `PORT=5005`, `NODE_ENV=production`, `DB_TARGET=production`, `DB_HOST=db`, `DB_PORT=3306`, `DB_NAME=help_desk`, `DB_USER=dms_app`, `DB_PASSWORD`, `FRONTEND_URL=https://hdms.sandbox.eitpc`, `CORS_ORIGINS=https://hdms.sandbox.eitpc`, `JWT_SECRET`, `SESSION_SECRET`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` (plus optional `JWT_ACCESS_EXPIRES`, `JWT_REFRESH_EXPIRES`, `EMAIL_*`, `RECAPTCHA_SECRET_KEY`, `MAX_LOGIN_ATTEMPTS`, `LOCKOUT_MINUTES`, and runtime WebRTC ICE/TURN config `WEBRTC_ICE_SERVERS`, `WEBRTC_STUN_URLS`, `WEBRTC_TURN_URL`, `WEBRTC_TURN_USERNAME`, `WEBRTC_TURN_CREDENTIAL`).
   - Note: Real-time notifications, live chat, and WebRTC signaling are routed over `/socket.io` (with `timeout: 0s` in Istio `VirtualService` and WebSocket upgrade/86400s timeouts in Nginx) and verified post-rollout via `/socket.io/?EIO=4&transport=polling`. WebRTC calls fetch ICE/TURN configuration dynamically at runtime from `GET /api/chat/webrtc-config`.
   - Note: `deme22/dms:database-1.0.0` embeds `backend/sql/database.sql`, whose `CREATE DATABASE` / `USE` targets `helpdesk_db`. If initializing a fresh empty PVC instead of restoring/attaching an existing `help_desk` database, import the schema into `help_desk` (or grant `dms_app` access on `help_desk`).
   - Note: Set `DB_TARGET=production` in `backend-env` so `backend/config/db.js` connects directly to Kubernetes service `db:3306` instead of rewriting `db` to `127.0.0.1` for local XAMPP/Docker loopback.
   - Note: `isolated-hdms-egress` NetworkPolicy permits traffic within `eitpc-hdms`, DNS (`kube-system:53`), and outbound SMTP email delivery (TCP ports `587`, `465`, `25`, `2525`) so notification emails reach users when `EMAIL_USER`/`EMAIL_PASS` (or `SMTP_USER`/`SMTP_PASS`) are configured in `backend-env`.
4. **Runner & RBAC (`eitpc-cicd` / `eitpc-hdms`)**:
   - Apply `deploy/eitpc/kubernetes/runner-storage.json`, `runner-rbac.json`, and `runner.json` (plus cluster `eitpc-cicd-ca`, `hrms-buildkit-config`, `hdms-runner-config`, and `hdms-runner-registration`).
   - Only trusted maintainers should push workflow changes because Job creation runs inside `eitpc-hdms`.
