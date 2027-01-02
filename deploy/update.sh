#!/usr/bin/env bash
# Aktualizacja serwera gry. Uruchamiaj jako root: sudo /opt/f1game/deploy/update.sh
set -euo pipefail
APP=/opt/f1game

runuser -u f1game -- bash -c "cd $APP && git pull --ff-only && npm ci && npm run build"
systemctl restart f1game
sleep 2
systemctl --no-pager --full status f1game | head -n 12
