#!/bin/bash
# Solo cuando el coordinador avise. Arranca el stack aislado y compila las dos versiones contra él (≈8 min).
set -e; S=/tmp/claude-0/s/031665339370/scratchpad; R=$S/racha; D=$S/dev259; A=$R/antes; REPO=/home/user/gestor-directivo
if docker ps --format '{{.Names}}' | grep -q '_paciente-medicion'; then echo "ALTO: otro ayudante sigue midiendo (*_paciente-medicion arriba)"; exit 8; fi
docker start $(docker ps -a --format '{{.Names}}' | grep '_entrada-medicion') >/dev/null
. $S/entrada/env.sh; [ "$NEXT_PUBLIC_SUPABASE_URL" = http://127.0.0.1:64331 ] && [ "$SUPABASE_BD_PUERTO" = 64332 ] || { echo "ALTO: base equivocada"; exit 9; }
until curl -sf -o /dev/null http://127.0.0.1:64331/auth/v1/health -H "apikey: $NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"; do sleep 1; done
echo "migraciones que faltan en el stack (debe salir vacío):"; comm -13 <(ls $S/entrada/stack/supabase/migrations | sort) <(git -C $REPO ls-tree --name-only 3533f121 supabase/migrations/ | xargs -n1 basename | sort)
[ -f $R/env-dev259.original ] || cp $D/.env.local $R/env-dev259.original
[ -z "$(git -C $D status --porcelain)" ] || { echo "ALTO: dev259 con cambios"; exit 7; }
git -C $D checkout -q --detach 3533f121
[ -d $A ] || { git -C $REPO worktree add -q --detach $A 33bf3bb6; cp -al $D/node_modules $A/node_modules; }
for d in $D $A; do cat > $d/.env.local <<X
ACCESO_PIMIENTA=$ACCESO_PIMIENTA
NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
SUPABASE_SECRET_KEY=$SUPABASE_SECRET_KEY
SUPABASE_JWT_SECRET=$SUPABASE_JWT_SECRET
X
git -C $d check-ignore -q .env.local || { echo "ALTO: .env.local no está ignorado"; exit 6; }
(cd $d && npm run build > $R/build-$(basename $d).log 2>&1) || { echo "no compiló $d"; exit 5; }; ! grep -rlq "127.0.0.1:54321" $d/.next/static || { echo "ALTO: compilado a la base compartida"; exit 9; }; echo "listo $d"; done
