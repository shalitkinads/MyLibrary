#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
backup_dir="backups/$(date +%Y-%m-%d_%H-%M-%S)"
mkdir -p "$backup_dir"
chmod 700 backups "$backup_dir"
# Prevent mutations while taking a consistent database + files snapshot.
docker compose stop app
trap 'docker compose start app >/dev/null' EXIT
docker compose exec -T db pg_dump -U library -d library -Fc > "$backup_dir/library.dump"
docker compose run --rm --no-deps -T --entrypoint tar app -C /app/data -czf - uploads > "$backup_dir/uploads.tar.gz"
printf '%s\n' 'format=1' 'database=library.dump' 'images=uploads.tar.gz' > "$backup_dir/manifest.txt"
chmod 600 "$backup_dir"/*
printf 'Резервная копия: %s\n' "$backup_dir"
