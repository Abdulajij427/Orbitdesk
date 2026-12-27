#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
mkdir -p "$BACKUP_DIR"

echo "Creating PostgreSQL backup..."
docker compose -f docker-compose.prod.yml exec -T db \
  pg_dump -U "${POSTGRES_USER:-orbitdesk}" "${POSTGRES_DB:-orbitdesk}" \
  | gzip > "${BACKUP_DIR}/orbitdesk_${TIMESTAMP}.sql.gz"

# Keep last 7 days of backups
find "$BACKUP_DIR" -name "orbitdesk_*.sql.gz" -mtime +7 -delete
echo "Backup saved: ${BACKUP_DIR}/orbitdesk_${TIMESTAMP}.sql.gz"