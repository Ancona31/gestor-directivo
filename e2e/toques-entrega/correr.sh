#!/bin/bash
# correr.sh nuevo|antes  (variables: PANT QUIEN APARATOS RITMOS SEG PERSONAS W). Un solo guion por copia a la vez.
S=/tmp/claude-0/s/031665339370/scratchpad; R=$S/racha; case $1 in nuevo) D=$S/dev259; P=3400; SHA=3533f121;; antes) D=$R/antes; P=3500; SHA=33bf3bb6;; *) exit 2;; esac
. $S/entrada/env.sh; [ "$NEXT_PUBLIC_SUPABASE_URL" = http://127.0.0.1:64331 ] && [ "$SUPABASE_BD_PUERTO" = 64332 ] && ! grep -rlq "127.0.0.1:54321" $D/.next/static $D/.env.local || { echo "ALTO: apunta a la base compartida"; exit 9; }
[ "$(git -C $D rev-parse HEAD)" = "$(git -C $D rev-parse $SHA)" ] || { echo "ALTO: sha equivocado"; exit 7; }
cp $R/racha.spec.ts $D/e2e/; cd $D; COPIA=$1 RACHA_SALIDA=$R/${ARCH:-racha}.jsonl CI=1 PW_CHROMIUM=/opt/pw-browsers/chromium_headless_shell E2E_PUERTO=$P E2E_PUERTO_SIN_TELEGRAM=$((P+1)) E2E_PUERTO_SIN_PIMIENTA=$((P+2)) npx playwright test racha.spec.ts ${GREP:+-g "$GREP"} --trace off --retries=0 --workers=${W:-2} --reporter=list --output=$R/tr-$1
rc=$?; rm -f $D/e2e/racha.spec.ts; exit $rc
