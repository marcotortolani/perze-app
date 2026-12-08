#!/usr/bin/env bash
# Carga los datos de prueba (supabase/seed/test-data.sql) en el proyecto
# linkeado, que nunca puede ser producción (guard de #094). Idempotente.
#
# La contraseña de los usuarios @perze.test sale de PERZE_TEST_PASSWORD
# (entorno o .env.local): se inyecta en una copia temporal del SQL y nunca
# queda en el repo ni en la salida.
set -euo pipefail

source "$(dirname "$0")/guard.sh"
cd "$DB_GUARD_ROOT"
db_guard_require_not_prod

password="${PERZE_TEST_PASSWORD:-$(db_guard_env_value PERZE_TEST_PASSWORD)}"
[[ -n "$password" ]] || db_guard_fail "Falta PERZE_TEST_PASSWORD en .env.local: la contraseña de los usuarios de prueba."
[[ "$password" != *"'"* ]] || db_guard_fail "PERZE_TEST_PASSWORD no puede tener comillas simples."

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
PERZE_TEST_PASSWORD="$password" python3 -I - "supabase/seed/test-data.sql" "$tmp/seed.sql" <<'PY'
import os, sys
src, dst = sys.argv[1], sys.argv[2]
with open(src, encoding="utf-8") as f:
    sql = f.read()
with open(dst, "w", encoding="utf-8") as f:
    f.write(sql.replace("__PERZE_TEST_PASSWORD__", os.environ["PERZE_TEST_PASSWORD"]))
PY

if ! supabase db query --linked -f "$tmp/seed.sql" -o table > "$tmp/out.txt" 2>&1; then
  echo "✗ El seed falló:"
  grep -v "^Initialising\|^Connecting" "$tmp/out.txt" | head -n 20
  exit 1
fi
echo "🌱 Datos de prueba cargados (contraseña: PERZE_TEST_PASSWORD de .env.local)"
grep -v "^Initialising\|^Connecting" "$tmp/out.txt" | tail -n 8
