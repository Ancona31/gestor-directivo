# hacer.sh <bd>: siembra persistente (esquema zz) a partir de la biblioteca de la prueba
set -e; L=$(dirname $0); B=$1; T=$2; C=postgresql://postgres:postgres@localhost
psql $C/postgres -qc "drop database if exists $B with (force)" -c "create database $B template $T" 2>/dev/null
{ echo "begin; create schema zz; grant usage on schema zz to public;"
  sed -e 's/pg_temp\.\([a-z_]*\)/zz.\1/g' -e 's/create temp table t (/create table zz.t (/' -e 's/insert into t values/insert into zz.t values/' -e 's/from t where t\.n/from zz.t where t.n/' -e 's/on t to auth/on zz.t to auth/' -e 's/in schema pg_temp/in schema zz/' $L/comb/supabase/tests/lib/quirofano_dos_personas.sql | grep -v "proteger_guardados"
  cat $L/mas.sql; echo "commit;"; } > $L/siembra.sql
psql $C/$B -X -q -v ON_ERROR_STOP=1 -f $L/siembra.sql >/dev/null
