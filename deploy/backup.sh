#!/bin/sh
set -eu
umask 077
mkdir -p /backups
chmod 700 /backups
chown -R "$BACKUP_UID:$BACKUP_GID" /backups
while true; do
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  if pg_dump -h db -U postgres -d postgres -Fc -f "/backups/$stamp.dump.partial"; then
    mv "/backups/$stamp.dump.partial" "/backups/$stamp.dump"
    tar czf "/backups/$stamp-storage.tar.gz.partial" -C /storage .
    mv "/backups/$stamp-storage.tar.gz.partial" "/backups/$stamp-storage.tar.gz"
    date -u +%FT%TZ > /backups/last-success
    chown "$BACKUP_UID:$BACKUP_GID" "/backups/$stamp.dump" "/backups/$stamp-storage.tar.gz" /backups/last-success
    echo "Backup de Stores completado: $stamp"
  else
    echo "Fallo el backup de Stores" >&2
  fi
  sleep 86400
done
