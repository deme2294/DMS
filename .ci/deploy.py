#!/usr/bin/env python3
"""Run only on the HDMS-scoped runner. Never import database snapshots on push."""
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

ns = 'eitpc-hdms'
registry_host = os.environ.get('REGISTRY_HOST', 'gitea.sandbox.eitpc')
registry_owner = os.environ.get('REGISTRY_OWNER', 'demishu.terefe').lower()
images = json.loads(Path(sys.argv[1]).read_text())
expected = {'backend', 'frontend'}
assert set(images) == expected, f'Expected {expected}, got {set(images)}'
image_pattern = rf'^{re.escape(registry_host)}/{re.escape(registry_owner)}/hdms-[a-z-]+@sha256:[0-9a-f]{{64}}$'
assert all(
    re.fullmatch(image_pattern, v)
    for v in images.values()
), f'Unexpected image digest format: {images}'

release = os.environ['GITHUB_SHA'][:12] + '-' + str(int(time.time()))

def kub(*args, data=None):
    return subprocess.check_output(
        ['kubectl', '-n', ns, *args],
        input=json.dumps(data).encode() if data is not None else None,
    )

def job(name, container, volumes=None):
    pod = {
        'restartPolicy': 'Never',
        'automountServiceAccountToken': False,
        'imagePullSecrets': [{'name': 'gitea-registry'}],
        'containers': [container],
    }
    if volumes:
        pod['volumes'] = volumes
        pod['nodeSelector'] = {'kubernetes.io/hostname': 'worker1'}
    manifest = {
        'apiVersion': 'batch/v1',
        'kind': 'Job',
        'metadata': {'name': name},
        'spec': {
            'backoffLimit': 0,
            'activeDeadlineSeconds': 600,
            'ttlSecondsAfterFinished': 86400,
            'template': {'spec': pod},
        },
    }
    kub('create', '-f', '-', data=manifest)
    try:
        kub('wait', '--for=condition=complete', 'job/' + name, '--timeout=610s')
    except subprocess.CalledProcessError:
        print('Job failed: ' + name + '. Inspect its logs before retrying.')
        raise


# 1. Back up the MariaDB database before rolling out new application images
backup_image = 'deme22/dms:database-1.0.0@sha256:61983b508f6c6ac25cac38bbb7419964502faac4330b3ef612e536cb1990276a'
backup_cmd = (
    'set -eu; umask 077; '
    'DB_ROOT_PW="${MARIADB_ROOT_PASSWORD:-${MYSQL_ROOT_PASSWORD:?Database root password required}}"; '
    'DB_SCHEMA="${MARIADB_DATABASE:-${MYSQL_DATABASE:-help_desk}}"; '
    'mariadb-dump -h db -u root -p"$DB_ROOT_PW" --single-transaction --routines --triggers "$DB_SCHEMA" '
    '> /backup/' + release + '-db.sql; '
    'test -s /backup/' + release + '-db.sql; '
    'gzip /backup/' + release + '-db.sql'
)
job(
    'backup-db-' + release,
    {
        'name': 'backup',
        'image': backup_image,
        'command': ['sh', '-c', backup_cmd],
        'envFrom': [{'secretRef': {'name': 'hdms-db'}}],
        'volumeMounts': [{'name': 'backup', 'mountPath': '/backup'}],
    },
    [{'name': 'backup', 'persistentVolumeClaim': {'claimName': 'migration-backups'}}],
)

# 2. Roll out application Deployments (database StatefulSet is never overwritten on push;
#    backend runs runAutoMigrations() automatically on startup before /api/health passes)
deploy_services = ('backend', 'frontend')
old = {
    s: json.loads(kub('get', 'deployment', s, '-o', 'json'))['spec']['template']['spec']['containers'][0]['image']
    for s in deploy_services
}

try:
    for service in deploy_services:
        kub('set', 'image', 'deployment/' + service, 'app=' + images[service])
    for service in deploy_services:
        kub('rollout', 'status', 'deployment/' + service, '--timeout=300s')

    for url in (
        'https://hdms.sandbox.eitpc/',
        'https://hdms.sandbox.eitpc/api/health',
        'https://hdms.sandbox.eitpc/socket.io/?EIO=4&transport=polling',
    ):
        resp = subprocess.check_output(
            [
                'curl', '--fail', '--silent', '--show-error',
                '--max-time', '30', '--retry', '4', '--retry-delay', '3',
                '--resolve', 'hdms.sandbox.eitpc:443:10.20.1.20',
                url,
            ],
        )
        if url.endswith('/api/health'):
            health = json.loads(resp.decode('utf-8'))
            email_info = health.get('connections', {}).get('email', {})
            print('HDMS health email status:', json.dumps(email_info))
except Exception:
    for service, image in old.items():
        kub('set', 'image', 'deployment/' + service, 'app=' + image)
    print('Previous application images restored. Database backups are retained.')
    raise

print('HDMS deployment and HTTPS checks passed: ' + release)
