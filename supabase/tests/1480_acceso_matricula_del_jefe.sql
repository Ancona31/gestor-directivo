-- 1480 · La matrícula del jefe: opcional, con la regla común de los guardados y sin repetirse en su hospital, entre las tres
-- tablas. Hospital a: Ana (titular), Beto (suplente vigente), Caro (médica de base). Hospital b: Vera (titular).
begin;
\ir lib/acceso_dos_hospitales.sql
\ir lib/acceso_otro_servicio.sql
create function pg_temp.pon(p text, valor text, visto text default '-', clave uuid default null) returns jsonb
language sql as $$ select app.fn_editar_persona(pg_temp.k(p), 'matricula', valor,
  case when visto is distinct from '-' then jsonb_build_object('matricula', visto) end, clave) $$;
create function pg_temp.no(p text, valor text, visto text default '-') returns jsonb
language sql as $$ select pg_temp.falla(format('select pg_temp.pon(%L, %L, %L)', p, valor, visto)) $$;
-- La que leen los formatos: nadie la llama directo.
create function pg_temp.de(p text, s text default 'sa') returns text language sql security definer as $$
  select app.matricula_de(pg_temp.k(p), pg_temp.k(s)) $$;
create function pg_temp.renglones() returns bigint language sql security definer as $$
  select count(*) from public.jefes where servicio_id in (pg_temp.k('sa'), pg_temp.k('sb')) $$;
grant execute on all functions in schema pg_temp to public;
select pg_temp.telefono_de_residente();
set local role authenticated;

do $$
declare c uuid; f jsonb; p boolean; x int := 0;
begin
  perform pg_temp.soy('ana');
  assert pg_temp.de('ana') is null and not exists (select from public.jefes), 'sin ponerla, nada cambia';
  foreach p in array array[false, true] loop
    x := x + 1;
    c := gen_random_uuid();
    perform pg_temp.proteger(p);
    perform pg_temp.soy('ana');
    -- Se guarda limpia; repetir no la guarda dos veces; vacía sí.
    assert pg_temp.pon('ana', ' 9914 780' || x, null, c) = '{"igual": false}';
    assert pg_temp.pon('ana', ' 9914 780' || x, null, c) = '{"igual": false}', 'repetida';
    assert pg_temp.de('ana') = '9914780' || x and (select matricula from public.jefes) = '9914780' || x and pg_temp.renglones() = 1 + (x - 1);
    assert pg_temp.pon('ana', '9914780' || x) = '{"igual": true}';
    assert pg_temp.no('ana', '1234') ->> 'codigo' = '23514' and pg_temp.no('ana', '12a456') ->> 'codigo' = '23514', 'de 5 a 12 números';
    f := pg_temp.no('ana', '99147899', '99147000');
    assert f ->> 'codigo' = 'PT409' and f ->> 'pista' = case when p then 'dato_cambio' else 'conflicto_version' end, 'otra persona la cambió: ' || f::text;
    -- No se repite entre jefe, médico de base y residente.
    perform pg_temp.pon('caro', '9914790' || x);
    perform pg_temp.pon('res-a1', '9914791' || x);
    assert pg_temp.no('ana', '9914790' || x) ->> 'codigo' = '23505' and pg_temp.no('ana', '9914791' || x) ->> 'codigo' = '23505';
    f := pg_temp.no('caro', '9914780' || x);
    assert f ->> 'codigo' = '23505' and f ->> 'mensaje' like '%matricula%', f::text;
    assert pg_temp.no('res-a1', '9914780' || x) ->> 'codigo' = '23505';
    -- La del suplente es la de médico de base. Él no cambia la del titular.
    perform pg_temp.soy('beto');
    perform pg_temp.pon('beto', '9914792' || x);
    assert pg_temp.de('beto') = '9914792' || x and pg_temp.de('caro') = '9914790' || x and pg_temp.de('res-a1') = '9914791' || x;
    assert pg_temp.no('ana', '99147898') ->> 'pista' = 'solo_titular';
    -- En el otro hospital: ni se ve ni se toca, y la misma matrícula sí cabe.
    perform pg_temp.soy('vera');
    assert not exists (select from public.jefes where personal_id = pg_temp.k('ana'));
    assert pg_temp.no('ana', '99147897') ->> 'codigo' = 'P0002';
    perform pg_temp.pon('vera', '9914780' || x);
    assert pg_temp.de('vera', 'sb') = '9914780' || x and pg_temp.de('vera') is null and pg_temp.de('ana', 'sb') is null;
    perform pg_temp.soy('ana');
    assert pg_temp.de('ana') = '9914780' || x, 'la suya no cambió';
    if not p then
      perform pg_temp.pon('ana', null);
      assert pg_temp.de('ana') is null, 'puede quedar vacía';
    end if;
  end loop;
end $$;
-- Un residente ve la de su servicio, como la de los demás, y nadie la escribe directo.
select pg_temp.soy('res');
do $$ begin
  assert (select count(*) from public.jefes) = 1;
  assert pg_temp.falla('update public.jefes set matricula = null') ->> 'codigo' = '42501';
  assert pg_temp.falla(format('select app.matricula_de(%L, %L)', pg_temp.k('ana'), pg_temp.k('sa'))) ->> 'codigo' = '42501';
  assert pg_temp.no('ana', '99147896') ->> 'codigo' = '42501';
end $$;
select pg_temp.soy(null);
do $$ begin assert not exists (select from public.jefes), 'sin sesión, nada'; end $$;
reset role;
-- El suplente de fuera (1446) tiene su ficha en el servicio donde suple: ahí sale la suya; en el otro hospital, no.
update public.medicos_base set de_fuera = true, orden_rol = null where personal_id = pg_temp.k('caro');
do $$ begin
  assert app.es_de_fuera(pg_temp.k('caro')) and pg_temp.de('caro') = '99147902' and pg_temp.de('caro', 'sb') is null;
end $$;
rollback;
