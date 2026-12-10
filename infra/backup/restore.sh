#!/bin/sh
# Restore a backup into a database (M13). The drill in docs/deployment.md restores into a
# scratch database, never over the live one:
#   restore.sh /backups/commerce-20270101T023000Z.dump commerce_restore
set -eu
file="$1"
target="${2:?name the database to restore into, e.g. commerce_restore}"
: "${PGHOST:=db}" "${PGUSER:=app}"
createdb "$target"
pg_restore --no-owner --exit-on-error --dbname="$target" "$file"
echo "restore: $file -> $target"
psql --dbname="$target" -Atc "select 'users ' || count(*) from users union all select 'orders ' || count(*) from orders union all select 'ledger entries ' || count(*) from ledger_entries"
