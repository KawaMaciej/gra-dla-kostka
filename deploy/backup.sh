#!/usr/bin/env bash
# Kopia zapasowa bazy SQLite (bezpieczna przy działającym serwerze). Wpis w cron jako root:
#   15 3 * * * /opt/f1game/deploy/backup.sh
set -euo pipefail
DB=/var/lib/f1game/game.db
DEST=/var/backups/f1game
KEEP_DAYS=14

mkdir -p "$DEST"
STAMP=$(date +%Y-%m-%d_%H%M)
sqlite3 "$DB" ".backup '$DEST/game-$STAMP.db'"
gzip -f "$DEST/game-$STAMP.db"
find "$DEST" -name 'game-*.db.gz' -mtime +"$KEEP_DAYS" -delete
echo "Kopia: $DEST/game-$STAMP.db.gz"
