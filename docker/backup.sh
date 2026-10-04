#!/usr/bin/env sh
# Cópia de segurança do banco (formato custom do pg_dump), mantendo os últimos 30 dias.
# Uso (na pasta do projeto):   sh docker/backup.sh
# Agendamento diário às 3h:    crontab -e  →  0 3 * * * cd /caminho/engrama && sh docker/backup.sh
set -eu
DIR="${BACKUP_DIR:-./backups}"
mkdir -p "$DIR"
FILE="$DIR/engrama-$(date +%Y-%m-%d_%H%M).dump"
docker compose exec -T db pg_dump -U engrama -d engrama -Fc > "$FILE"
find "$DIR" -name 'engrama-*.dump' -mtime +30 -delete
echo "Backup salvo em $FILE"
