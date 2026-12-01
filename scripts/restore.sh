#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
backup_dir="${1:?Укажите папку резервной копии: bash scripts/restore.sh backups/дата --replace}"
if [ "${2:-}" != '--replace' ]; then
  printf '%s\n' 'Восстановление заменяет текущую библиотеку. Сначала сделайте резервную копию. Для подтверждения добавьте --replace.'
  exit 1
fi
test -s "$backup_dir/library.dump"
test -s "$backup_dir/uploads.tar.gz"
tar -tzf "$backup_dir/uploads.tar.gz" >/dev/null
docker compose stop app
trap 'docker compose start app >/dev/null' EXIT
docker compose exec -T db pg_restore -U library -d library --clean --if-exists --no-owner --exit-on-error --single-transaction < "$backup_dir/library.dump"
docker compose run --rm --no-deps -T --entrypoint tar app -C /app/data -xzf - < "$backup_dir/uploads.tar.gz"
printf '%s\n' 'Библиотека восстановлена. Используйте пароль, действовавший на момент резервного копирования.'
