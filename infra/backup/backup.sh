#!/bin/sh
# Nightly database backup (M13, ADR 0031). Runs in the `backup` service of
# docker-compose.prod.yml: one custom-format pg_dump a day into the backups volume, newest 7 kept.
# `backup.sh once` takes one backup now and exits (used by `make backup` and the restore drill).
set -eu

: "${PGHOST:=db}" "${PGUSER:=app}" "${PGDATABASE:=commerce}"
DIR=/backups
KEEP="${BACKUP_KEEP:-7}"
AT="${BACKUP_AT:-02:30}"   # local time of the container (UTC unless TZ is set)

take() {
    stamp=$(date -u +%Y%m%dT%H%M%SZ)
    tmp="$DIR/.commerce-$stamp.dump.part"
    pg_dump --format=custom --no-owner --file="$tmp"
    mv "$tmp" "$DIR/commerce-$stamp.dump"   # a half-written file never looks like a backup
    echo "backup: wrote commerce-$stamp.dump ($(du -h "$DIR/commerce-$stamp.dump" | cut -f1))"
    ls -1t "$DIR"/commerce-*.dump | tail -n +"$((KEEP + 1))" | while read -r old; do
        rm -f "$old" && echo "backup: removed $(basename "$old")"
    done
}

mkdir -p "$DIR"
if [ "${1:-}" = "once" ]; then
    take
    exit 0
fi

echo "backup: daily at $AT, keeping $KEEP"
while true; do
    now=$(date +%s)
    next=$(date -d "$(date +%Y-%m-%d) $AT" +%s 2>/dev/null || date -D "%Y-%m-%d %H:%M" -d "$(date +%Y-%m-%d) $AT" +%s)
    [ "$next" -le "$now" ] && next=$((next + 86400))
    sleep $((next - now))
    take || echo "backup: FAILED (will try again tomorrow)" >&2
done
