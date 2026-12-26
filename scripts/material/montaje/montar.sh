#!/usr/bin/env bash
# Argus con Auth y API reales, sin Docker. Uso y límites: LEEME.txt
#   montar.sh arriba  <arbol> <bd> [n]        crea <bd> desde mat_base, compila y levanta todo
#   montar.sh probar  <arbol> <bd> <args...>  corre Playwright contra lo levantado
#   montar.sh abajo   <arbol> <bd>            apaga lo suyo, borra <bd> y deja el árbol como estaba
set -euo pipefail
M="$(cd "$(dirname "$0")" && pwd)"
que="${1:?arriba|probar|abajo}" A="$(cd "${2:?árbol}" && pwd)" BD="${3:?base}"
[[ "$BD" =~ ^[a-z][a-z0-9_]*$ && ! "$BD" =~ ^(postgres|template.*|mat_base|mat_b.*|r238.*|fase1_.*)$ ]] || { echo "Base no permitida: $BD" >&2; exit 2; }
E="$M/estado/$BD"
export PGHOST=127.0.0.1 PGPORT=5432 PGUSER=postgres PGPASSWORD=postgres
sql() { /usr/bin/psql -X -q -v ON_ERROR_STOP=1 "$@"; }
lanza() { local n="$1"; shift; setsid nohup "$@" >"$E/$n.log" 2>&1 </dev/null & echo $! >"$E/$n.pid"; }
espera() { for _ in $(seq 80); do curl -s -o /dev/null -m 5 "$1" && return; sleep .5; done; echo "No respondió $1; mira $E/*.log" >&2; exit 1; }

arriba() {
  local n="${4:-0}" f; PUERTA=$((54321 + n * 10)) REST=$((9999 - n * 10)) AUTH=$((9998 - n * 10)) APP=$((3100 + n * 10))
  [[ ! -e "$E" && ! -e "$A/.env.local" ]] || { echo "Ya hay montaje de $BD o .env.local en $A: usa «abajo» o revísalo" >&2; exit 2; }
  mkdir -p "$E"; chmod 700 "$E"; touch "$E/mio"
  sql -d postgres -c "create database $BD template mat_base"
  for f in "$A"/supabase/migrations/*.sql; do   # mat_base trae hasta 1306
    [[ "$(basename "$f" | cut -d_ -f1)" > "${MAT_BASE_HASTA:-1306}" ]] || continue
    echo "→ $(basename "$f")"; sql -d "$BD" -f "$f" 2>&1 | grep -v NOTICE || true
    [[ ${PIPESTATUS[0]} == 0 ]] || { echo "Falló $f" >&2; exit 1; }
  done
  # auth.users del sustituto → la de GoTrue, conservando las llaves foráneas.
  sql -d "$BD" 2>/dev/null <<'S'
create table public.zz_fks as select conrelid::regclass::text t, conname n, pg_get_constraintdef(oid) d from pg_constraint where confrelid = 'auth.users'::regclass;
drop table auth.users cascade;
S
  local sec; sec=$(openssl rand -hex 32)
  jwt() { node -e 'const c=require("crypto"),b=o=>Buffer.from(JSON.stringify(o)).toString("base64url"),h=b({alg:"HS256",typ:"JWT"})+"."+b({role:process.argv[1],iss:"local",exp:2200000000});console.log(h+"."+c.createHmac("sha256",process.argv[2]).update(h).digest("base64url"))' "$1" "$sec"; }
  export GOTRUE_DB_DRIVER=postgres GOTRUE_DB_NAMESPACE=auth GOTRUE_DB_DATABASE_URL="postgres://postgres:postgres@127.0.0.1:5432/$BD?search_path=auth&sslmode=disable" \
    GOTRUE_DB_MIGRATIONS_PATH="$M/migraciones-auth" GOTRUE_API_HOST=127.0.0.1 PORT=$AUTH GOTRUE_API_PORT=$AUTH API_EXTERNAL_URL="http://127.0.0.1:$PUERTA/auth/v1" \
    GOTRUE_SITE_URL="http://127.0.0.1:$APP" GOTRUE_JWT_SECRET=$sec GOTRUE_JWT_EXP=3600 GOTRUE_JWT_AUD=authenticated GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated \
    GOTRUE_JWT_ADMIN_ROLES=service_role GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED=true GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_MAILER_AUTOCONFIRM=true GOTRUE_RATE_LIMIT_ANONYMOUS_USERS=1000
  "$M/bin/gotrue" migrate >"$E/auth-migra.log" 2>&1
  sql -d "$BD" <<'S'
do $$ declare r record; begin for r in select * from public.zz_fks loop execute format('alter table %s add constraint %I %s', r.t, r.n, r.d); end loop; end $$;
drop table public.zz_fks;
create schema if not exists extensions; grant usage on schema extensions to public;
create or replace function extensions.crypt(text, text) returns text language sql as 'select public.crypt($1, $2)';
create or replace function extensions.gen_salt(text, int) returns text language sql as 'select public.gen_salt($1, $2)';
do $$ begin if not exists (select from pg_roles where rolname = 'authenticator') then create role authenticator nologin; end if; end $$;
S
  sql -d "$BD" -f "$A/supabase/local/rol_pruebas_e2e.sql"
  printf '%s\n' "db-uri = \"postgres://postgres:postgres@127.0.0.1:5432/$BD\"" 'db-schemas = "public, app"' 'db-extra-search-path = "public, extensions"' \
    'db-anon-role = "anon"' 'db-max-rows = 1000' "jwt-secret = \"$sec\"" 'server-host = "127.0.0.1"' "server-port = $REST" >"$E/rest.conf"
  printf '%s\n' "NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:$PUERTA" "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$(jwt anon)" "SUPABASE_SECRET_KEY=$(jwt service_role)" \
    "SUPABASE_JWT_SECRET=$sec" "ACCESO_PIMIENTA=$(openssl rand -base64 32)" >"$A/.env.local"
  echo "$APP" >"$E/puerto"
  # Next no acepta node_modules enlazado fuera del árbol: copia con enlaces duros, no ocupa más disco.
  if [[ -L "$A/node_modules" ]]; then readlink -f "$A/node_modules" >"$E/node_modules"; rm "$A/node_modules"; cp -al "$(cat "$E/node_modules")" "$A/node_modules"; fi
  lanza auth "$M/bin/gotrue" serve
  lanza rest "$M/bin/postgrest" "$E/rest.conf"
  PUERTA=$PUERTA REST=$REST AUTH=$AUTH lanza puerta node "$M/puerta.mjs"
  cd "$A"; echo "→ compilando (~2 min)"; env -u PORT npm run build >"$E/build.log" 2>&1 || { tail -30 "$E/build.log"; exit 1; }
  CONFIAR_X_FORWARDED_FOR=1 TELEGRAM_GATEWAY_SIMULADO=1 lanza app node node_modules/next/dist/bin/next start -p "$APP" -H 127.0.0.1
  espera "http://127.0.0.1:$APP/entrar"
  echo "→ App en http://127.0.0.1:$APP · base $BD · registros en $E"
}
probar() {
  shift 3; cd "$A"
  MONTAJE_ARBOL="$A" MONTAJE_ESTADO="$E" MONTAJE_BD="$BD" E2E_PUERTO="$(cat "$E/puerto")" PATH="$M/bin:$PATH" npx playwright test -c "$M/pw.config.ts" --workers=1 --trace off "$@"
}
abajo() {
  [[ -e "$E/mio" ]] || { echo "$BD no la creó este guion: no la toco" >&2; exit 2; }
  local p; for p in app puerta rest auth; do [[ -s "$E/$p.pid" ]] && kill "$(cat "$E/$p.pid")" 2>/dev/null || true; done
  sleep 1; sql -d postgres -c "drop database if exists $BD with (force)"
  # Los roles son de todo el servidor: solo se van si ninguna otra base los usa.
  for p in pruebas_e2e authenticator; do sql -d postgres -c "drop role if exists $p" 2>/dev/null || true; done
  [[ -s "$E/puerto" ]] && rm -f "$A/.env.local"
  if [[ -s "$E/node_modules" ]]; then rm -r "$A/node_modules"; ln -s "$(cat "$E/node_modules")" "$A/node_modules"; fi
  rm -r "$E"; echo "→ apagado; Postgres sigue"
}
"$que" "$@"
