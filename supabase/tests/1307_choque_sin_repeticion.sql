-- 1307 · Ninguna función propia avisa un choque con 40001 (PostgREST anterior a la 16 lo repite sin fin) y todo
-- PT409 lleva su pista. Lo que dice cada choque lo comprueban las pruebas de cada función.
begin;
do $$
declare v text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into v from pg_proc p
   where p.pronamespace in ('app'::regnamespace, 'public'::regnamespace, 'privado'::regnamespace, 'auditoria'::regnamespace)
     and p.prosrc ~ '40001';
  assert v is null, 'Usan 40001; el choque se avisa con PT409: ' || v;

  assert (select count(*) from pg_proc p where p.pronamespace = 'app'::regnamespace and p.prosrc ~ 'PT409') >= 52,
    'faltan funciones con PT409';

  select string_agg(p.oid::regprocedure::text, ', ') into v from pg_proc p
   where p.pronamespace = 'app'::regnamespace
     and (select count(*) from regexp_matches(p.prosrc, 'errcode = ''PT409''', 'g'))
       > (select count(*) from regexp_matches(p.prosrc, 'errcode = ''PT409'',\s*hint = (''[a-z_]+''|p_pista)', 'g'));
  assert v is null, 'PT409 sin pista: ' || v;
end $$;
rollback;
