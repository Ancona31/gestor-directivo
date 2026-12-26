# uso: arma3.sh <arbol> <bd>
cd $1; C="postgresql://postgres:postgres@localhost"; service postgresql status >/dev/null || { service postgresql start >/dev/null; sleep 2; }
psql $C/postgres -qc "drop database if exists $2 with (force)" -c "create database $2 template mat_base" 2>/dev/null
for f in supabase/migrations/*.sql; do n=$(basename $f | cut -c1-4); [ $((10#$n)) -gt 1306 ] && { psql $C/$2 -X -q -v ON_ERROR_STOP=1 -f $f >/dev/null 2>/tmp/arma.err || { echo "FALLO $f"; grep -A3 ERROR /tmp/arma.err; exit 1; }; }; done; echo "base $2 lista"
