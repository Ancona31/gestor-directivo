-- 1506 · Al programar o mover la cirugía de un médico ausente se avisa, con su suplente o que falta conseguirlo, y sí se deja.
-- Con dos hospitales (lib/quirofano_dos_personas.sql): Ana, jefa en A; Dora, que modera sin ser jefa; Carla, la vecina, en B. En
-- los dos hay un médico de vacaciones los mismos días. Todo ficticio.
begin;
\ir lib/quirofano_dos_personas.sql
\ir lib/quirofano_mover.sql
\ir lib/quirofano_dora.sql
insert into public.colegiada_ciclos (id, unidad_id, servicio_id, junta_id, semana, rango, carga_desde, junta_en, limite_en)
  select pg_temp.k('ciclo-a'), pg_temp.k('ua'), pg_temp.k('sa'),
         (select j.id from public.colegiada_juntas j where j.unidad_id = pg_temp.k('ua') and j.quitada_en is null limit 1),
         l, daterange(l, l + 7), now() - interval '1 hour', now() + interval '1 day', now() + interval '1 day 3 hours'
    from app.lunes_de(pg_temp.dia('ua')) l;

insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo)
  select pg_temp.k('p-' || x.n || x.h), pg_temp.k('u' || x.h), pg_temp.k('s' || x.h), 'medico_base', initcap(x.n) || ' ' || x.h
    from (select n, h from unnest(array['vaca', 'cubre', 'libre']) n, unnest(array['a', 'b']) h) x;
insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula)
  select pg_temp.k('p-' || x.n || x.h), pg_temp.k('u' || x.h), pg_temp.k('s' || x.h), '8150600' || x.i
    from (select n, i, h from unnest(array['vaca', 'cubre', 'libre']) with ordinality a (n, i), unnest(array['a', 'b']) h) x;
-- Vaca falta del día 1 al 2, sin suplente. (La anulada no cuenta.) En B, además, el día 0.
set local session_replication_role = replica;
insert into public.ausentismos (id, unidad_id, servicio_id, personal_id, tipo, desde, hasta, anulado_en) values
  (pg_temp.k('aus-a'), pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('p-vacaa'), 'vacaciones', pg_temp.dia('ua') + 1, pg_temp.dia('ua') + 2, null),
  (pg_temp.k('aus-x'), pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('p-vacaa'), 'permiso', pg_temp.dia('ua'), pg_temp.dia('ua'), now()),
  (pg_temp.k('aus-b'), pg_temp.k('ub'), pg_temp.k('sb'), pg_temp.k('p-vacab'), 'incapacidad', pg_temp.dia('ub'), pg_temp.dia('ub') + 2, null);
set local session_replication_role = origin;

select pg_temp.guardar('cx' || h || n, pg_temp.externa(h, n + case h when 'b' then 5 else 0 end, '47.09', 'Apéndice abierta'))
  from unnest(array['a', 'b']) h, generate_series(1, 3) n;
update public.cirugias set cirujano_id = pg_temp.k('p-vacaa') where id in (pg_temp.t('cxa1'), pg_temp.t('cxa2'));
update public.cirugias set cirujano_id = pg_temp.k('p-librea') where id = pg_temp.t('cxa3');
update public.cirugias set cirujano_id = pg_temp.k('p-vacab') where id = pg_temp.t('cxb1');

create function pg_temp.avisa(r jsonb) returns text language sql as $$
  select coalesce(string_agg(x ->> 'texto', ' / '), 'nada') from jsonb_array_elements(r -> 'avisos') x where x ->> 'clave' = 'cirujano_ausente' $$;
create function pg_temp.ms(cx text, d integer, e integer default 1, h text default 'a') returns jsonb language sql as $$
  select app.fn_ms_programar('cirugia', pg_temp.t(cx), pg_temp.t('propia-' || h), pg_temp.dia('u' || h) + d, 'matutino', e::smallint) $$;
create function pg_temp.pr(cx text) returns uuid language sql security definer as $$
  select id from public.programaciones_quirofano where cirugia_id = pg_temp.t(cx) and liberada_en is null $$;
create function pg_temp.ms_mover(cx text, d integer, e integer) returns jsonb language sql as $$
  select app.fn_ms_mover(pg_temp.pr(cx), null, pg_temp.t('propia-a'), pg_temp.dia('ua') + d, 'matutino', e::smallint, false, true, pg_temp.v(pg_temp.pr(cx))) $$;
create function pg_temp.mesa_mover(cx text, d integer, e integer) returns jsonb language sql as $$
  select app.fn_mesa_mover(pg_temp.pr(cx), null, pg_temp.t('sala-a'), pg_temp.dia('ua') + d, 'matutino', e::smallint, false, false, pg_temp.v(pg_temp.pr(cx))) $$;
create function pg_temp.suplente(p uuid) returns void language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.ausentismos set suplente_id = p where id = pg_temp.k('aus-a');
  set local session_replication_role = origin;
end $$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
do $$
declare
  falta constant text := 'Vaca a está de vacaciones ese día y no tiene suplente. Considera conseguir uno para esa fecha.';
  sin_motivo constant text := 'Vaca a no está ese día y no tiene suplente. Considera conseguir uno para esa fecha.';
  r jsonb;
begin
  -- 1. «Mi servicio», como jefa: programar, mover de día y mover dentro del día.
  perform pg_temp.soy('ana');
  r := pg_temp.ms('cxa1', 1);
  assert pg_temp.avisa(r) = falta, r::text;
  assert pg_temp.esta(pg_temp.pr('cxa1')) = '+1 matutino 1', 'y sí se programa';
  assert pg_temp.avisa(pg_temp.ms_mover('cxa1', 1, 2)) = 'nada', 'el mismo día no lo repite';
  r := pg_temp.ms_mover('cxa1', 2, 1);
  assert pg_temp.avisa(r) = falta and pg_temp.esta(pg_temp.pr('cxa1')) = '+2 matutino 1', r::text;
  assert pg_temp.avisa(pg_temp.ms_mover('cxa1', 0, 1)) = 'nada', 'ese día sí está (la ausencia anulada no cuenta)';
  assert pg_temp.avisa(pg_temp.ms('cxa3', 1)) = 'nada', 'quien sí está no avisa';
  -- 2. Cambiar de cirujano en la ficha.
  r := app.fn_ms_datos(pg_temp.pr('cxa3'), null, pg_temp.k('p-vacaa'));
  assert pg_temp.avisa(r) = falta, r::text;
  assert pg_temp.avisa(app.fn_ms_datos(pg_temp.pr('cxa3'), null, pg_temp.k('p-librea'))) = 'nada';

  -- 3. En la colegiada: apartar y mover. La jefa de su servicio lee el motivo; quien modera sin ser jefa, no.
  r := app.fn_mesa_apartar('cirugia', pg_temp.t('cxa2'), pg_temp.t('sala-a'), pg_temp.dia('ua') + 1, 'matutino', 1::smallint);
  assert pg_temp.avisa(r) = falta and pg_temp.esta(pg_temp.pr('cxa2')) = '+1 matutino 1', r::text;
  perform pg_temp.soy('dora');
  assert pg_temp.avisa(pg_temp.mesa_mover('cxa2', 1, 2)) = 'nada', 'el mismo día no lo repite';
  r := pg_temp.mesa_mover('cxa2', 2, 1);
  assert pg_temp.avisa(r) = sin_motivo and pg_temp.esta(pg_temp.pr('cxa2')) = '+2 matutino 1', r::text;

  -- 4. Con suplente se dice quién; el cirujano no cambia solo.
  perform pg_temp.suplente(pg_temp.k('p-cubrea'));
  assert pg_temp.avisa(pg_temp.mesa_mover('cxa2', 1, 1)) = 'Vaca a no está ese día. Su suplente es Cubre a.';
  perform pg_temp.soy('ana');
  r := pg_temp.ms_mover('cxa1', 2, 1);
  assert pg_temp.avisa(r) = 'Vaca a está de vacaciones ese día. Su suplente es Cubre a.', r::text;

  -- 5. La vecina: solo la ausencia de los suyos.
  perform pg_temp.soy('carla');
  assert pg_temp.avisa(pg_temp.ms('cxb1', 0, 1, 'b')) = 'Vaca b tiene incapacidad ese día y no tiene suplente. Considera conseguir uno para esa fecha.';
  assert pg_temp.no_la_ve(format('select app.fn_ms_mover(%L, null, %L, %L, ''matutino'', 1::smallint)', pg_temp.pr('cxa1'), pg_temp.t('propia-b'), pg_temp.dia('ub') + 1)),
    'la vecina no mueve lo de A';
end $$;
reset role;

do $$
begin
  assert (select x.cirujano_id from public.cirugias x where x.id = pg_temp.t('cxa1')) = pg_temp.k('p-vacaa'), 'sigue con su cirujano';
  -- Con el servicio de otro hospital no se encuentra a nadie.
  assert app.quirofano_aviso_cirujano(pg_temp.k('sb'), pg_temp.k('p-vacaa'), pg_temp.dia('ua') + 1) = '[]', 'ni la ausencia ni el nombre';
  -- El propio médico lee su motivo; un compañero que no es jefe, no.
  perform set_config('request.jwt.claim.sub', '', true);
  assert app.quirofano_aviso_cirujano(pg_temp.k('sa'), pg_temp.k('p-vacaa'), pg_temp.dia('ua') + 1) #>> '{0,texto}' like 'Vaca a no está ese día.%',
    'sin sesión de jefa, sin motivo';
  -- Un suplente que tampoco está ese día no cuenta; el día que sí está, sí.
  set local session_replication_role = replica;
  insert into public.ausentismos (unidad_id, servicio_id, personal_id, tipo, desde, hasta)
  values (pg_temp.k('ua'), pg_temp.k('sa'), pg_temp.k('p-cubrea'), 'permiso', pg_temp.dia('ua') + 2, pg_temp.dia('ua') + 2);
  set local session_replication_role = origin;
  assert app.quirofano_aviso_cirujano(pg_temp.k('sa'), pg_temp.k('p-vacaa'), pg_temp.dia('ua') + 2) #>> '{0,texto}' like '%y no tiene suplente%';
  assert app.quirofano_aviso_cirujano(pg_temp.k('sa'), pg_temp.k('p-vacaa'), pg_temp.dia('ua') + 1) #>> '{0,texto}' like '%Su suplente es Cubre a.';
  assert not has_function_privilege('authenticated', 'app.programacion_aviso_ausente(public.programaciones_quirofano)', 'execute'), 'es pieza interna';
end $$;
rollback;
