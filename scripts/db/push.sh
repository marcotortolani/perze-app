#!/usr/bin/env bash
# `pnpm db:push` (TEST) y `pnpm db:push:prod` (producción) — #094.
#
# Sin argumentos: aplica las migraciones pendientes al proyecto linkeado,
# que tiene que ser TEST (lo verifica el guard).
#
# Con --prod: aplica a producción SIN cambiar el link del repo. Linkea una
# carpeta temporal al ref de producción (`--workdir`) con las mismas
# migraciones, muestra qué se va a aplicar (--dry-run) y pide escribir el
# ref para confirmar. Correrlo es decisión de Marco.
#
# Nota: el CLI toma SUPABASE_ACCESS_TOKEN de `.env.local` solo si se corre
# desde la raíz del repo; por eso todo corre con cwd en la raíz.
source "$(dirname "${BASH_SOURCE[0]}")/guard.sh"
cd "$DB_GUARD_ROOT"

if [[ "${1:-}" != "--prod" ]]; then
  db_guard_require_not_prod
  supabase db push --linked
  echo "📝 Si se aplicó alguna migración, marcala ✅ en la columna TEST de supabase/MIGRACIONES.md."
  exit 0
fi

prod="$(db_guard_prod_ref)"
[[ -n "$prod" ]] || db_guard_fail "Falta SUPABASE_PROD_PROJECT_REF (en .env.local o en el entorno)."

workdir="$(mktemp -d)"
trap 'rm -rf "$workdir"' EXIT
mkdir -p "$workdir/supabase"
cp supabase/config.toml "$workdir/supabase/"
ln -s "$DB_GUARD_ROOT/supabase/migrations" "$workdir/supabase/migrations"

echo "⚠️  PRODUCCIÓN ($prod): datos reales."
supabase link --project-ref "$prod" --workdir "$workdir" < /dev/null > /dev/null
supabase db push --linked --workdir "$workdir" --dry-run

confirm=""
read -r -p "Para aplicar en PRODUCCIÓN, escribí el ref del proyecto ($prod): " confirm || true
[[ "$confirm" == "$prod" ]] || db_guard_fail "Cancelado."
supabase db push --linked --workdir "$workdir"
echo "📝 Si se aplicó alguna migración, marcala ✅ en la columna Producción de supabase/MIGRACIONES.md."
