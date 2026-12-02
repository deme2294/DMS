# HDMS deployment status

Gitea CI/CD workflow (`.gitea/workflows/hdms.yaml`), `.ci/build.sh`, `.ci/deploy.py`, and `deploy/eitpc/` Compose, Nginx, and Kubernetes manifests are configured strictly under `hdms` (`eitpc-hdms`, `hdms.sandbox.eitpc`, `gitea.sandbox.eitpc/demishu.terefe/hdms-{backend,frontend}`, with pinned baseline images `deme22/dms:database-1.0.0@sha256:61983b508f6c6ac25cac38bbb7419964502faac4330b3ef612e536cb1990276a`, `deme22/dms:backend-1.0.0@sha256:d30b564632ffd51d5091a5bcfd594238c7468948b0245b1c33d6e9b9c5bcd7f0`, and `deme22/dms:frontend-1.0.0@sha256:61983b508f6c6ac25cac38bbb7419964502faac4330b3ef612e536cb1990276a`), isolated from the Docker Hub / Docker Compose `dms` files (`docker-compose.yml`, `docker-compose.deploy.yml`, `.env.example`, `deployment.yaml`).

Not yet verified in the live cluster:
- Runner provisioning (`eitpc-hdms`), Gitea secrets/variables (`REGISTRY_USERNAME`, `REGISTRY_PASSWORD`, `DEPLOY_ENABLED`), and cluster secrets (`hdms-db`, `backend-env`, `gitea-registry`).
- BuildKit image builds and push to `gitea.sandbox.eitpc/demishu.terefe/hdms-{backend,frontend}` from `https://gitea.sandbox.eitpc/demishu.terefe/HDMS`.
- Kubernetes rollout (`eitpc-hdms`) and HTTPS verification (`https://hdms.sandbox.eitpc`).
